use async_trait::async_trait;
use chrono::{Duration as ChronoDuration, Utc};
use enrollment_engine::core::{
    ActiveEnrollment, CommandPublisher, CoursePrerequisiteEdge, EngineError, EngineReadiness,
    EnrollmentEngine, GateControlPublisher, KafkaReplayBatch, NodeRole, PreloadDataset,
    PromoteCatchUpSource, PublishError, RevertDedupStore, SeatTentativeCoalescerHandle,
    SectionMeta, StudentCourseAttempt, StudentState,
};
use enrollment_writer::adapters::postgres::{build_pg_connect_options, PgWriterRepository};
use enrollment_writer::core::{
    DlqPublisher, OutcomePublisher, RedisBatchUpdate, RedisWriterSink, WriterProcessor,
    WriterProcessorConfig,
};
use rust_decimal::Decimal;
use sqlx::postgres::PgPoolOptions;
use sqlx::Row;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Mutex;
use unieee_domain::{
    CourseId, CreditLimitPolicy, EnrollmentAction, EventId, GateState, GradeRank,
    HotPathEnrollmentState, PolicyId, PolicySnapshotPayload, PrerequisitePolicy,
    RegistrationWindowSnapshot, RetakeImprovePolicy, RuleErrorCode, ScheduleBitmask,
    ScheduleConflictPolicy, SectionId, SectionStatus, StudentId, TermId, TuitionHoldPolicy,
    WindowId, WindowStatus,
};
use unieee_events::{
    DeadLetterEvent, EnrollmentCommandEvent, EnrollmentOutcomeEvent, EnrollmentOutcomeStatus,
    GateControlEvent, RevertEvent,
};
use uuid::Uuid;

#[derive(Default)]
struct SimulatedKafkaBus {
    commands: Mutex<Vec<EnrollmentCommandEvent>>,
}

#[async_trait]
impl CommandPublisher for SimulatedKafkaBus {
    async fn publish_command(&self, event: &EnrollmentCommandEvent) -> Result<(), PublishError> {
        self.commands.lock().await.push(event.clone());
        Ok(())
    }
}

#[async_trait]
impl PromoteCatchUpSource for SimulatedKafkaBus {
    async fn catch_up_to_high_watermark(
        &self,
        term_id: TermId,
        _timeout: Duration,
    ) -> Result<KafkaReplayBatch, String> {
        let cmds: Vec<EnrollmentCommandEvent> = self
            .commands
            .lock()
            .await
            .iter()
            .filter(|c| c.term_id == term_id)
            .cloned()
            .collect();
        Ok(KafkaReplayBatch {
            commands: cmds,
            deltas: Vec::new(),
            outcomes: Vec::new(),
            high_watermarks: Vec::new(),
        })
    }
}

#[derive(Default)]
struct MockGateControlPublisher {
    events: Mutex<Vec<GateControlEvent>>,
}

#[async_trait]
impl GateControlPublisher for MockGateControlPublisher {
    async fn publish_gate_control(&self, event: &GateControlEvent) -> Result<(), String> {
        self.events.lock().await.push(event.clone());
        Ok(())
    }
}

#[derive(Default)]
struct NoopDedup;

#[async_trait]
impl RevertDedupStore for NoopDedup {
    async fn mark_reverted(&self, _event_id: EventId, _ttl_secs: u64) -> Result<(), String> {
        Ok(())
    }
}

#[derive(Default)]
struct RecordingRedisSink {
    reverts: Mutex<Vec<RevertEvent>>,
    confirmed_batches: Mutex<Vec<RedisBatchUpdate>>,
}

#[async_trait]
impl RedisWriterSink for RecordingRedisSink {
    async fn apply_confirmed_batch(&self, update: &RedisBatchUpdate) -> Result<(), String> {
        self.confirmed_batches.lock().await.push(update.clone());
        Ok(())
    }

    async fn publish_revert_events(&self, events: &[RevertEvent]) -> Result<(), String> {
        self.reverts.lock().await.extend_from_slice(events);
        Ok(())
    }
}

#[derive(Default)]
struct RecordingDlq;

#[async_trait]
impl DlqPublisher for RecordingDlq {
    async fn publish_dead_letter(&self, _event: &DeadLetterEvent) -> Result<(), String> {
        Ok(())
    }
}

#[derive(Default)]
struct RecordingOutcomes {
    events: Mutex<Vec<EnrollmentOutcomeEvent>>,
}

#[async_trait]
impl OutcomePublisher for RecordingOutcomes {
    async fn publish_outcomes(&self, events: &[EnrollmentOutcomeEvent]) -> Result<(), String> {
        self.events.lock().await.extend_from_slice(events);
        Ok(())
    }
}

fn build_test_dataset(
    term_id: TermId,
    term_code: &str,
    section_id: SectionId,
    course_id: CourseId,
    student_ids: &[StudentId],
    now: chrono::DateTime<Utc>,
) -> PreloadDataset {
    let win_id = WindowId::new_v4();
    let policy = PolicySnapshotPayload {
        schema_version: 1,
        term_id,
        term_code: term_code.to_owned(),
        policy_id: Some(PolicyId::new_v4()),
        policy_code: "FAILOVER_TEST".to_owned(),
        snapshot_version: 1,
        exported_at: now,
        credit_limit: CreditLimitPolicy {
            enforce_credit_limit: true,
            min_credits: 0,
            max_credits: 20,
            gpa_bonus_threshold: None,
            max_credits_with_bonus: None,
            count_retake_in_credit_limit: true,
        },
        tuition_hold: TuitionHoldPolicy {
            block_on_tuition_debt: true,
            max_allowed_debt: Decimal::new(1000, 2),
            exempt_cohorts: Vec::new(),
            exempt_faculties: Vec::new(),
        },
        prerequisite: PrerequisitePolicy {
            enforce_prerequisite: false,
            min_passing_grade: GradeRank::D,
            allow_concurrent_for_retake: false,
            exempt_cohorts: Vec::new(),
        },
        retake_improve: RetakeImprovePolicy {
            allow_improve_passed_course: true,
            max_grade_to_improve: GradeRank::B,
            max_improve_attempts: 2,
        },
        schedule_conflict: ScheduleConflictPolicy {
            strict_no_overlap: true,
            allow_buffer_gap_periods: 0,
        },
        extended_rules: BTreeMap::new(),
        windows: vec![RegistrationWindowSnapshot {
            id: Some(win_id),
            name: "Main".to_owned(),
            status: WindowStatus::Active,
            allowed_cohorts: Vec::new(),
            allowed_faculties: Vec::new(),
            allowed_actions: vec![
                EnrollmentAction::Register,
                EnrollmentAction::Drop,
                EnrollmentAction::Retake,
                EnrollmentAction::Improve,
            ],
            start_at: now - ChronoDuration::hours(1),
            end_at: now + ChronoDuration::hours(2),
        }],
    };

    PreloadDataset {
        term_id,
        term_code: term_code.to_owned(),
        checkpoint_seq: 0,
        engine_epoch: 1,
        gate_state: GateState::Open,
        active_window_id: Some(win_id),
        policy,
        sections: vec![SectionMeta {
            section_id,
            term_id,
            course_id,
            course_code: "CS999".to_owned(),
            section_code: "CS999-01".to_owned(),
            credits: 3,
            max_capacity: 2,
            enrolled_count: 0,
            status: SectionStatus::Open,
            bitmask: ScheduleBitmask::from_slot_parts(1, 1, 2, "11111111111111111111").unwrap(),
        }],
        prerequisites: Vec::<CoursePrerequisiteEdge>::new(),
        students: student_ids
            .iter()
            .enumerate()
            .map(|(i, sid)| StudentState {
                student_id: *sid,
                student_code: format!("SV{i}"),
                keycloak_sub: Some(format!("sub-{i}")),
                cohort_code: "K24".to_owned(),
                faculty_code: "CSE".to_owned(),
                academic_status: "ACTIVE".to_owned(),
                tuition_debt: Decimal::ZERO,
                tuition_exempt: false,
                enrollment_blocked: false,
                cumulative_gpa: Decimal::new(350, 2),
                current_credits: 0,
                schedule_bitmask: ScheduleBitmask::empty(),
                active_enrollments: Vec::<ActiveEnrollment>::new(),
                course_results: Vec::<StudentCourseAttempt>::new(),
                processed_event_ids: HashSet::new(),
                reverted_event_ids: HashSet::new(),
            })
            .collect(),
        created_at: now,
    }
}

#[tokio::test]
#[ignore = "requires live PostgreSQL (set TEST_DATABASE_URL and run locally with --ignored)"]
async fn real_postgres_end_to_end_failover_catchup_and_zombie_primary_fencing() {
    let db_url = std::env::var("TEST_DATABASE_URL")
        .expect("TEST_DATABASE_URL must be set when running ignored PG integration test");
    let pool = PgPoolOptions::new()
        .max_connections(4)
        .connect_with(build_pg_connect_options(&db_url).unwrap())
        .await
        .unwrap();
    let repo = Arc::new(PgWriterRepository::from_pool(pool.clone()));

    let term_uuid = Uuid::now_v7();
    let course_uuid = Uuid::now_v7();
    let term_id = TermId::from_uuid(term_uuid);
    let course_id = CourseId::from_uuid(course_uuid);
    let term_code = format!("FAIL-{}", &term_uuid.to_string()[..8]);
    let s1 = StudentId::new_v4();
    let s2 = StudentId::new_v4();
    let s3 = StudentId::new_v4();
    let now = Utc::now();

    sqlx::query(
        "INSERT INTO catalog.academic_terms (id, code, name, start_date, end_date, status) \
         VALUES ($1, $2, 'Failover Test Term', '2026-09-01', '2027-01-15', 'REGISTRATION_OPEN')",
    )
    .bind(term_uuid)
    .bind(&term_code)
    .execute(&pool)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO catalog.courses (id, code, name, credits, department_code) \
         VALUES ($1, $2, 'Failover Test Course', 3, 'CSE')",
    )
    .bind(course_uuid)
    .bind(format!("CS-{}", &course_uuid.to_string()[..8]))
    .execute(&pool)
    .await
    .unwrap();

    let sec_pg_id: i64 = sqlx::query_scalar(
        "INSERT INTO catalog.course_sections \
         (term_id, course_id, section_code, min_capacity, max_capacity, enrolled_count, schedule_bitmask_hex, status) \
         VALUES ($1, $2, $3, 0, 2, 0, $4, 'OPEN') RETURNING id",
    )
    .bind(term_uuid)
    .bind(course_uuid)
    .bind(format!("SEC-{}", &term_uuid.to_string()[..8]))
    .bind("0".repeat(640))
    .fetch_one(&pool)
    .await
    .unwrap();
    let section_id = SectionId::try_from_pg(sec_pg_id).unwrap();

    let dataset = build_test_dataset(
        term_id,
        &term_code,
        section_id,
        course_id,
        &[s1, s2, s3],
        now,
    );
    let bus = Arc::new(SimulatedKafkaBus::default());
    let gate_pub = Arc::new(MockGateControlPublisher::default());

    let node_a = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Active,
        Arc::clone(&bus) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(NoopDedup) as Arc<dyn RevertDedupStore>,
    );
    node_a
        .hydrate_from_dataset(dataset.clone(), NodeRole::Active)
        .unwrap();
    node_a.set_readiness(EngineReadiness::Ready);

    let node_b = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Standby,
        Arc::clone(&bus) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(NoopDedup) as Arc<dyn RevertDedupStore>,
    )
    .with_promote_hooks(
        Some(Arc::clone(&bus) as Arc<dyn PromoteCatchUpSource>),
        Some(Arc::clone(&gate_pub) as Arc<dyn GateControlPublisher>),
    );
    node_b
        .hydrate_from_dataset(dataset, NodeRole::Standby)
        .unwrap();
    node_b.set_readiness(EngineReadiness::Ready);

    // 1. Node A (ACTIVE, epoch=1) accepts R1(s1) -> RAM left = 1; Node B still lags at 2 seats.
    let r1_acc = node_a
        .register(s1, section_id, EnrollmentAction::Register, now)
        .await
        .unwrap();
    assert_eq!(r1_acc.engine_epoch, 1);
    assert_eq!(r1_acc.available_seats, 1);
    assert_eq!(node_b.seat_snapshot(section_id).unwrap().available_seats, 2);

    // 2. Node B (STANDBY) promotes: catches up R1 into RAM (1 seat left), bumps epoch=2, emits GateControlEvent(epoch=2).
    let prom_rep = node_b.promote_with_catchup(now).await.unwrap();
    assert_eq!(prom_rep.role, NodeRole::Active);
    assert_eq!(prom_rep.epoch, 2);
    assert_eq!(prom_rep.caught_up_events, 1);
    assert!(prom_rep.fencing_event_published);
    assert_eq!(node_b.seat_snapshot(section_id).unwrap().available_seats, 1);
    let fencing_ev = gate_pub.events.lock().await[0].clone();
    assert_eq!(fencing_ev.epoch, 2);

    // 3. Node B accepts R2(s2, epoch=2) -> RAM left = 0.
    let r2_acc = node_b
        .register(s2, section_id, EnrollmentAction::Register, now)
        .await
        .unwrap();
    assert_eq!(r2_acc.engine_epoch, 2);
    assert_eq!(r2_acc.available_seats, 0);

    // 4. Zombie Node A (before receiving GateControl epoch=2) accepts R3(s3, epoch=1) AFTER R2 in Kafka.
    let r3_acc = node_a
        .register(s3, section_id, EnrollmentAction::Register, now)
        .await
        .unwrap();
    assert_eq!(r3_acc.engine_epoch, 1);

    // 5. Real WriterProcessor + PgWriterRepository processes [R1, R2, R3] against real PostgreSQL.
    let redis_sink = Arc::new(RecordingRedisSink::default());
    let outcome_pub = Arc::new(RecordingOutcomes::default());
    let writer = WriterProcessor::new(
        repo,
        Arc::clone(&redis_sink) as Arc<dyn RedisWriterSink>,
        Arc::new(RecordingDlq) as Arc<dyn DlqPublisher>,
        Arc::clone(&outcome_pub) as Arc<dyn OutcomePublisher>,
        WriterProcessorConfig::default(),
    );
    writer.bootstrap_epochs().await.unwrap();

    let commands = bus.commands.lock().await.clone();
    assert_eq!(commands.len(), 3);
    assert_eq!(commands[0].event_id, r1_acc.event_id);
    assert_eq!(commands[1].event_id, r2_acc.event_id);
    assert_eq!(commands[2].event_id, r3_acc.event_id);

    let batch_report = writer
        .process_commands(&commands, Utc::now())
        .await
        .unwrap();
    assert_eq!(batch_report.confirmed_count, 2);
    assert_eq!(batch_report.rejected_count, 1);
    assert_eq!(batch_report.reverted_events[0].event_id, r3_acc.event_id);
    assert_eq!(
        batch_report.reverted_events[0].reason_code,
        RuleErrorCode::StaleEpoch
    );
    assert_eq!(redis_sink.reverts.lock().await.len(), 1);
    assert_eq!(
        redis_sink.reverts.lock().await[0].reason_code,
        RuleErrorCode::StaleEpoch
    );

    // Verify PostgreSQL authoritative tables: 0% overbooking, exact event statuses & epochs.
    let sec_row = sqlx::query(
        "SELECT enrolled_count, max_capacity FROM catalog.course_sections WHERE id = $1",
    )
    .bind(sec_pg_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    let pg_enrolled: i32 = sec_row.get("enrolled_count");
    let pg_max: i32 = sec_row.get("max_capacity");
    assert_eq!(pg_enrolled, 2);
    assert_eq!(pg_max, 2);

    let enrolled_students: Vec<Uuid> = sqlx::query_scalar(
        "SELECT student_id FROM registration.enrollments \
         WHERE term_id = $1 AND section_id = $2 AND status = 'CONFIRMED'",
    )
    .bind(term_uuid)
    .bind(sec_pg_id)
    .fetch_all(&pool)
    .await
    .unwrap();
    let enrolled_set: HashSet<Uuid> = enrolled_students.into_iter().collect();
    assert_eq!(enrolled_set.len(), 2);
    assert!(enrolled_set.contains(&s1.as_uuid()));
    assert!(enrolled_set.contains(&s2.as_uuid()));
    assert!(!enrolled_set.contains(&s3.as_uuid()));

    let ev_rows = sqlx::query(
        "SELECT event_id, status, reason_code, engine_epoch \
         FROM registration.enrollment_events WHERE term_id = $1",
    )
    .bind(term_uuid)
    .fetch_all(&pool)
    .await
    .unwrap();
    let mut ev_map: HashMap<Uuid, (String, Option<String>, i64)> = HashMap::new();
    for row in ev_rows {
        ev_map.insert(
            row.get("event_id"),
            (
                row.get("status"),
                row.get("reason_code"),
                row.get("engine_epoch"),
            ),
        );
    }
    assert_eq!(
        ev_map[&r1_acc.event_id.as_uuid()],
        ("CONFIRMED".to_owned(), None, 1)
    );
    assert_eq!(
        ev_map[&r2_acc.event_id.as_uuid()],
        ("CONFIRMED".to_owned(), None, 2)
    );
    assert_eq!(
        ev_map[&r3_acc.event_id.as_uuid()],
        ("REJECTED".to_owned(), Some("STALE_EPOCH".to_owned()), 1)
    );

    // 6. Node A receives GateControlEvent(epoch=2) -> instant self-demotion to STANDBY.
    assert!(node_a
        .apply_gate_control_and_drain(&fencing_ev, Duration::from_secs(2))
        .await
        .unwrap());
    assert_eq!(node_a.role(), NodeRole::Standby);
    assert_eq!(node_a.epoch(), 2);
    assert!(matches!(
        node_a
            .register(
                StudentId::new_v4(),
                section_id,
                EnrollmentAction::Register,
                now
            )
            .await,
        Err(EngineError::NodeStandby)
    ));

    // 7. Deliver all 3 Kafka EnrollmentOutcomeEvents to BOTH Node B and Node A -> 100% RAM == PG parity!
    let outcomes = outcome_pub.events.lock().await.clone();
    assert_eq!(outcomes.len(), 3);
    assert_eq!(
        outcomes
            .iter()
            .filter(|o| o.status == EnrollmentOutcomeStatus::Confirmed)
            .count(),
        2
    );
    assert_eq!(
        outcomes
            .iter()
            .filter(|o| o.status == EnrollmentOutcomeStatus::Reverted)
            .count(),
        1
    );
    for ev in &outcomes {
        node_b.apply_outcome_event(ev).await;
        node_a.apply_outcome_event(ev).await;
    }

    for node in [&node_a, &node_b] {
        let snap = node.seat_snapshot(section_id).unwrap();
        assert_eq!(snap.enrolled_count, 2);
        assert_eq!(snap.available_seats, 0);
        assert_eq!(
            node.student_snapshot(s1).unwrap().active_enrollments[0].state,
            HotPathEnrollmentState::Confirmed
        );
        assert_eq!(
            node.student_snapshot(s2).unwrap().active_enrollments[0].state,
            HotPathEnrollmentState::Confirmed
        );
        assert!(node
            .student_snapshot(s3)
            .unwrap()
            .active_enrollments
            .is_empty());
        assert_eq!(node.student_snapshot(s3).unwrap().current_credits, 0);
    }

    // 8. Clean up test rows from PostgreSQL
    sqlx::query("DELETE FROM registration.enrollment_events WHERE term_id = $1")
        .bind(term_uuid)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("DELETE FROM registration.enrollments WHERE term_id = $1")
        .bind(term_uuid)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("DELETE FROM catalog.course_sections WHERE id = $1")
        .bind(sec_pg_id)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("DELETE FROM catalog.courses WHERE id = $1")
        .bind(course_uuid)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("DELETE FROM catalog.academic_terms WHERE id = $1")
        .bind(term_uuid)
        .execute(&pool)
        .await
        .unwrap();
}
