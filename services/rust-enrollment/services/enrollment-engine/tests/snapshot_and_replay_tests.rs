mod common;

use chrono::{Duration as ChronoDuration, Utc};
use common::{
    make_dataset, make_section, make_student, MockCommandPublisher, MockFallbackEventLogSource,
    MockKafkaReplaySource, MockPreloadSource, MockRevertDedupStore,
};
use enrollment_engine::core::{
    BootstrapOptions, BootstrapSourceKind, CommandPublisher, EngineError, EngineReadiness,
    EnrollmentEngine, NodeRole, PreloadDataset, PreloadSource, ReplayEventRecord, RevertDedupStore,
    SeatTentativeCoalescerHandle, SnapshotError, SnapshotStore,
};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tempfile::tempdir;
use unieee_domain::{
    CourseId, EnrollmentAction, EnrollmentEventStatus, EnrollmentEventType, EventId, GateState,
    HotPathEnrollmentState, SectionId, StudentId, TermId,
};
use unieee_events::{
    EnrollmentCommandEvent, EnrollmentDeltaEvent, GateControlEvent, SectionCapacityUpdatedEvent,
};

#[tokio::test]
async fn atomic_disk_snapshot_writes_verifies_checksum_and_detects_tampering() {
    let dir = tempdir().unwrap();
    let store = SnapshotStore::new(dir.path());
    let now = Utc::now();
    let term_id = TermId::new_v4();
    let c1 = CourseId::new_v4();
    let sid = StudentId::new_v4();

    let dataset = make_dataset(
        term_id,
        vec![make_section(term_id, 1, c1, "CS101", 3, 20, 4, 1, 1, 2)],
        Vec::new(),
        vec![make_student(sid, "S1", Some("sub-1"), "K24", "CSE")],
        now,
    );

    assert!(matches!(
        store.load_verified(term_id),
        Err(SnapshotError::NotFound(_))
    ));
    assert!(store.find_latest_verified().unwrap().is_none());

    let meta = store
        .write_atomic(&dataset, now.timestamp_millis())
        .unwrap();
    assert!(meta.path.exists());

    let loaded = store.load_verified(term_id).unwrap();
    assert_eq!(loaded.checksum_sha256, meta.checksum_sha256);
    assert_eq!(loaded.dataset.term_id, term_id);
    assert!(store.find_latest_verified().unwrap().is_some());

    // Tamper 1 string inside snapshot file -> checksum mismatch MUST reject it
    let mut raw = std::fs::read_to_string(&meta.path).unwrap();
    let tampered = raw.replacen("CS101", "CS999", 1);
    assert_ne!(tampered, raw);
    raw = tampered;
    std::fs::write(&meta.path, raw).unwrap();
    assert!(matches!(
        store.load_verified(term_id),
        Err(SnapshotError::ChecksumMismatch { .. })
    ));

    // Version mismatch and term mismatch detection
    let mut ver_bad: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&meta.path).unwrap()).unwrap();
    ver_bad["formatVersion"] = serde_json::json!(99);
    std::fs::write(&meta.path, serde_json::to_vec(&ver_bad).unwrap()).unwrap();
    assert!(matches!(
        store.load_verified(term_id),
        Err(SnapshotError::UnsupportedVersion(99))
    ));

    ver_bad["formatVersion"] = serde_json::json!(1);
    ver_bad["termId"] = serde_json::json!(TermId::new_v4());
    std::fs::write(&meta.path, serde_json::to_vec(&ver_bad).unwrap()).unwrap();
    assert!(matches!(
        store.load_verified(term_id),
        Err(SnapshotError::TermMismatch { .. })
    ));

    // Corrupted disk snapshot during bootstrap falls back cleanly to PG preload!
    let pg_preload = Arc::new(MockPreloadSource::new(dataset));
    let kafka_replay = Arc::new(MockKafkaReplaySource::default());
    let pg_fallback = Arc::new(MockFallbackEventLogSource::default());
    let eng = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Active,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
    );
    let recovered = eng
        .bootstrap_or_recover(
            &store,
            pg_preload.as_ref(),
            kafka_replay.as_ref(),
            pg_fallback.as_ref(),
            BootstrapOptions {
                term_id: Some(term_id),
                term_code: None,
                configured_role: NodeRole::Active,
                rejoin_as_standby_on_recovery: true,
                replay_batch_size: 5000,
                replay_throttle: Duration::from_millis(1),
            },
        )
        .await
        .unwrap();
    assert_eq!(recovered.source, BootstrapSourceKind::FreshPostgresPreload);
    assert_eq!(pg_preload.calls.load(Ordering::Acquire), 1);
}

#[tokio::test]
async fn recovery_prefers_disk_snapshot_plus_kafka_replay_with_zero_pg_queries_and_rejoins_as_standby(
) {
    let dir = tempdir().unwrap();
    let store = SnapshotStore::new(dir.path());
    let now = Utc::now();
    let term_id = TermId::new_v4();
    let c1 = CourseId::new_v4();
    let sid1 = StudentId::new_v4();
    let sid2 = StudentId::new_v4();

    let base_dataset = make_dataset(
        term_id,
        vec![make_section(term_id, 10, c1, "CS101", 3, 1, 0, 1, 1, 2)],
        Vec::new(),
        vec![
            make_student(sid1, "S1", Some("sub-1"), "K24", "CSE"),
            make_student(sid2, "S2", Some("sub-2"), "K24", "CSE"),
        ],
        now - ChronoDuration::minutes(5),
    );
    store
        .write_atomic(
            &base_dataset,
            (now - ChronoDuration::minutes(5)).timestamp_millis(),
        )
        .unwrap();

    // Prepare Kafka replay containing BOTH a capacity bump (t-1m) and two student reservations (t-30s, t-20s)
    let ev_cap = EventId::new_v7();
    let ev_s1 = EventId::new_v7();
    let ev_s2 = EventId::new_v7();

    let pg_preload = Arc::new(MockPreloadSource::new(base_dataset));
    let pg_fallback = Arc::new(MockFallbackEventLogSource::default());
    let kafka_replay = Arc::new(MockKafkaReplaySource::default());
    {
        let mut batch = kafka_replay.batch.lock().await;
        batch
            .deltas
            .push(EnrollmentDeltaEvent::SectionCapacityUpdated(
                SectionCapacityUpdatedEvent::new(
                    ev_cap,
                    term_id,
                    SectionId::new(10),
                    5,
                    None,
                    now - ChronoDuration::minutes(1),
                ),
            ));
        batch.commands.push(EnrollmentCommandEvent::new(
            ev_s1,
            term_id,
            sid1,
            SectionId::new(10),
            c1,
            EnrollmentAction::Register,
            2,
            now - ChronoDuration::seconds(30),
        ));
        batch.commands.push(EnrollmentCommandEvent::new(
            ev_s2,
            term_id,
            sid2,
            SectionId::new(10),
            c1,
            EnrollmentAction::Register,
            2,
            now - ChronoDuration::seconds(20),
        ));
    }

    // Crashed ACTIVE node restarting with configured_role = Active & rejoin_as_standby_on_recovery = true
    let engine = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Active,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
    );
    assert_eq!(engine.readiness(), EngineReadiness::AwaitingPreload);

    let report = engine
        .bootstrap_or_recover(
            &store,
            pg_preload.as_ref(),
            kafka_replay.as_ref(),
            pg_fallback.as_ref(),
            BootstrapOptions {
                term_id: Some(term_id),
                term_code: None,
                configured_role: NodeRole::Active,
                rejoin_as_standby_on_recovery: true,
                replay_batch_size: 5000,
                replay_throttle: Duration::from_millis(10),
            },
        )
        .await
        .unwrap();

    // ZERO queries executed on PostgreSQL preload or fallback!
    assert_eq!(pg_preload.calls.load(Ordering::Acquire), 0);
    assert_eq!(pg_fallback.calls.load(Ordering::Acquire), 0);
    assert_eq!(kafka_replay.calls.load(Ordering::Acquire), 1);
    assert_eq!(report.source, BootstrapSourceKind::DiskSnapshotKafkaReplay);
    assert_eq!(report.replayed_events, 3);
    // Recovered node stays STANDBY to prevent premature auto-failback!
    assert_eq!(report.final_role, NodeRole::Standby);
    assert_eq!(engine.role(), NodeRole::Standby);
    assert_eq!(engine.readiness(), EngineReadiness::Ready);

    let snap = engine.seat_snapshot(SectionId::new(10)).unwrap();
    assert_eq!(snap.max_capacity, 5);
    assert_eq!(snap.enrolled_count, 2);
    assert_eq!(snap.available_seats, 3);
    assert_eq!(engine.student_snapshot(sid1).unwrap().current_credits, 3);
    assert_eq!(engine.student_snapshot(sid2).unwrap().current_credits, 3);
    assert_eq!(
        engine.get_event_status(ev_s1).unwrap().state,
        HotPathEnrollmentState::Reserved
    );
}

#[tokio::test]
async fn fallback_keyset_paginated_replay_and_fresh_preload_when_snapshot_absent() {
    let dir = tempdir().unwrap();
    let store = SnapshotStore::new(dir.path());
    let now = Utc::now();
    let term_id = TermId::new_v4();
    let c1 = CourseId::new_v4();
    let s1 = StudentId::new_v4();
    let s2 = StudentId::new_v4();
    let s3 = StudentId::new_v4();

    let dataset = make_dataset(
        term_id,
        vec![make_section(term_id, 50, c1, "CS501", 3, 20, 0, 2, 1, 2)],
        Vec::new(),
        vec![
            make_student(s1, "S1", None, "K24", "CSE"),
            make_student(s2, "S2", None, "K24", "CSE"),
            make_student(s3, "S3", None, "K24", "CSE"),
        ],
        now,
    );

    // 1. Fresh preload when no snapshot exists -> calls PG preload ONCE and writes atomic disk snapshot
    let pg_preload = Arc::new(MockPreloadSource::new(dataset));
    let kafka_replay = Arc::new(MockKafkaReplaySource::default());
    let pg_fallback = Arc::new(MockFallbackEventLogSource::default());

    let engine = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Active,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
    );
    let fresh = engine
        .bootstrap_or_recover(
            &store,
            pg_preload.as_ref(),
            kafka_replay.as_ref(),
            pg_fallback.as_ref(),
            BootstrapOptions {
                term_id: None,
                term_code: Some("2026-1".to_owned()),
                configured_role: NodeRole::Active,
                rejoin_as_standby_on_recovery: true,
                replay_batch_size: 2,
                replay_throttle: Duration::from_millis(5),
            },
        )
        .await
        .unwrap();
    assert_eq!(fresh.source, BootstrapSourceKind::FreshPostgresPreload);
    assert_eq!(fresh.final_role, NodeRole::Active);
    assert_eq!(pg_preload.calls.load(Ordering::Acquire), 1);
    assert!(store.snapshot_path(term_id).exists());

    // 2. Restart with Kafka replay failing -> uses throttled multi-page keyset-paginated fallback!
    kafka_replay.fail.store(true, Ordering::Release);
    {
        let mut events = pg_fallback.events.lock().await;
        events.push(ReplayEventRecord {
            seq: 101,
            event_id: EventId::new_v7(),
            term_id,
            student_id: s1,
            section_id: SectionId::new(50),
            event_type: EnrollmentEventType::Register,
            status: EnrollmentEventStatus::Confirmed,
            reason_code: None,
            engine_epoch: 1,
            created_at: now,
        });
        events.push(ReplayEventRecord {
            seq: 102,
            event_id: EventId::new_v7(),
            term_id,
            student_id: s2,
            section_id: SectionId::new(50),
            event_type: EnrollmentEventType::Register,
            status: EnrollmentEventStatus::Confirmed,
            reason_code: None,
            engine_epoch: 1,
            created_at: now,
        });
        events.push(ReplayEventRecord {
            seq: 103,
            event_id: EventId::new_v7(),
            term_id,
            student_id: s2,
            section_id: SectionId::new(50),
            event_type: EnrollmentEventType::Drop,
            status: EnrollmentEventStatus::Confirmed,
            reason_code: None,
            engine_epoch: 1,
            created_at: now,
        });
        events.push(ReplayEventRecord {
            seq: 104,
            event_id: EventId::new_v7(),
            term_id,
            student_id: s3,
            section_id: SectionId::new(50),
            event_type: EnrollmentEventType::Register,
            status: EnrollmentEventStatus::Rejected,
            reason_code: Some("DATABASE_CONSTRAINT_VIOLATION".to_owned()),
            engine_epoch: 1,
            created_at: now,
        });
    }

    let engine2 = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Active,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
    );
    let fallback_rep = engine2
        .bootstrap_or_recover(
            &store,
            pg_preload.as_ref(),
            kafka_replay.as_ref(),
            pg_fallback.as_ref(),
            BootstrapOptions {
                term_id: Some(term_id),
                term_code: None,
                configured_role: NodeRole::Active,
                rejoin_as_standby_on_recovery: true,
                replay_batch_size: 2,
                replay_throttle: Duration::from_millis(5),
            },
        )
        .await
        .unwrap();

    assert_eq!(
        fallback_rep.source,
        BootstrapSourceKind::DiskSnapshotFallbackPgReplay
    );
    assert_eq!(fallback_rep.replayed_events, 4);
    assert_eq!(fallback_rep.checkpoint_seq, 104);
    assert_eq!(fallback_rep.final_role, NodeRole::Standby);
    // 4 records with batch_size=2 triggers 2 pages + final empty check (or 3 calls)
    assert!(pg_fallback.calls.load(Ordering::Acquire) >= 2);
    // Only s1 remains enrolled (s2 dropped, s3 rejected) -> 1 enrolled / 19 available!
    let snap = engine2.seat_snapshot(SectionId::new(50)).unwrap();
    assert_eq!(snap.enrolled_count, 1);
    assert_eq!(snap.available_seats, 19);
    assert_eq!(engine2.student_snapshot(s1).unwrap().current_credits, 3);
    assert_eq!(engine2.student_snapshot(s2).unwrap().current_credits, 0);
    // Guarded snapshot refuses export while GateState::Open, succeeds once Paused.
    assert!(matches!(
        engine2.try_export_preload_dataset(now),
        Err(EngineError::SnapshotBlocked {
            gate_state: GateState::Open,
            in_flight: 0,
        })
    ));
    engine2
        .apply_gate_control(&GateControlEvent::new(
            term_id,
            GateState::Paused,
            None,
            engine2.epoch(),
            now,
        ))
        .unwrap();
    assert_eq!(
        engine2
            .try_export_preload_dataset(now)
            .unwrap()
            .students
            .len(),
        3
    );

    // SnapshotStore::dir(), non-existent directory, and find_latest_verified recovery with term_id=None & rejoin_as_standby=false
    assert_eq!(store.dir(), dir.path());
    let missing_store = SnapshotStore::new(dir.path().join("does-not-exist"));
    assert!(missing_store.find_latest_verified().unwrap().is_none());
    std::fs::write(dir.path().join("unrelated.txt"), b"ignore").unwrap();

    kafka_replay.fail.store(false, Ordering::Release);
    let eng3 = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Active,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
    );
    let rep3 = eng3
        .bootstrap_or_recover(
            &store,
            pg_preload.as_ref(),
            kafka_replay.as_ref(),
            pg_fallback.as_ref(),
            BootstrapOptions {
                term_id: None,
                term_code: None,
                configured_role: NodeRole::Active,
                rejoin_as_standby_on_recovery: false,
                replay_batch_size: 5000,
                replay_throttle: Duration::ZERO,
            },
        )
        .await
        .unwrap();
    assert_eq!(rep3.source, BootstrapSourceKind::DiskSnapshotKafkaReplay);
    assert_eq!(rep3.final_role, NodeRole::Active);
}

#[tokio::test]
async fn kafka_replay_handles_revert_gate_control_and_zero_gap_resume_offsets() {
    let dir = tempdir().unwrap();
    let store = SnapshotStore::new(dir.path());
    let now = Utc::now();
    let term_id = TermId::new_v4();
    let c1 = CourseId::new_v4();
    let sid = StudentId::new_v4();

    let dataset = make_dataset(
        term_id,
        vec![make_section(term_id, 55, c1, "CS55", 3, 5, 0, 2, 1, 2)],
        Vec::new(),
        vec![make_student(sid, "S55", Some("sub-55"), "K24", "CSE")],
        now - ChronoDuration::minutes(2),
    );
    let win_id = dataset.active_window_id;
    store
        .write_atomic(
            &dataset,
            (now - ChronoDuration::minutes(2)).timestamp_millis(),
        )
        .unwrap();

    let ev_reg = EventId::new_v7();
    let pg_preload = Arc::new(MockPreloadSource::new(dataset));
    let pg_fallback = Arc::new(MockFallbackEventLogSource::default());
    let kafka_replay = Arc::new(MockKafkaReplaySource::default());
    {
        let mut batch = kafka_replay.batch.lock().await;
        // Same timestamp `now`: GateControl (tie=0) -> Command(Register) (tie=1) -> Revert (tie=2)
        batch
            .deltas
            .push(EnrollmentDeltaEvent::GateControl(GateControlEvent::new(
                term_id,
                GateState::Paused,
                win_id,
                4,
                now,
            )));
        batch
            .outcomes
            .push(unieee_events::EnrollmentOutcomeEvent::reverted(
                ev_reg,
                term_id,
                sid,
                SectionId::new(55),
                c1,
                EnrollmentAction::Register,
                unieee_domain::RuleErrorCode::DatabaseConstraintViolation,
                "rejected in PG",
                4,
                now,
            ));
        batch.commands.push(EnrollmentCommandEvent::new(
            ev_reg,
            term_id,
            sid,
            SectionId::new(55),
            c1,
            EnrollmentAction::Register,
            4,
            now,
        ));
        batch
            .high_watermarks
            .push(enrollment_engine::core::KafkaPartitionOffset {
                topic: unieee_events::KAFKA_TOPIC_ENROLLMENT_COMMANDS.to_owned(),
                partition: 0,
                offset: 42,
            });
    }

    let engine = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Active,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
    );
    let report = engine
        .bootstrap_or_recover(
            &store,
            pg_preload.as_ref(),
            kafka_replay.as_ref(),
            pg_fallback.as_ref(),
            BootstrapOptions {
                term_id: Some(term_id),
                term_code: None,
                configured_role: NodeRole::Active,
                rejoin_as_standby_on_recovery: true,
                replay_batch_size: 5000,
                replay_throttle: Duration::ZERO,
            },
        )
        .await
        .unwrap();

    assert_eq!(report.source, BootstrapSourceKind::DiskSnapshotKafkaReplay);
    assert_eq!(report.replayed_events, 3);
    assert_eq!(report.kafka_resume_offsets.len(), 1);
    assert_eq!(report.kafka_resume_offsets[0].offset, 42);
    assert_eq!(engine.epoch(), 4);
    assert_eq!(engine.seat_snapshot(SectionId::new(55)).unwrap().epoch, 4);
    assert_eq!(
        engine
            .seat_snapshot(SectionId::new(55))
            .unwrap()
            .available_seats,
        5
    );
    assert!(engine
        .student_snapshot(sid)
        .unwrap()
        .active_enrollments
        .is_empty());
    assert_eq!(
        engine.get_event_status(ev_reg).unwrap().state,
        HotPathEnrollmentState::Reverted
    );
    assert_eq!(engine.gate_state(), GateState::Paused);
    assert!(engine.try_export_preload_dataset(now).is_ok());
}

#[tokio::test]
async fn fresh_postgres_preload_without_disk_snapshot_forces_standby_when_term_active_or_failed_over(
) {
    let now = Utc::now();
    let term_id = TermId::new_v4();
    let c1 = CourseId::new_v4();
    let sid = StudentId::new_v4();

    // Case A: Snapshot absent AND dataset.engine_epoch > 1 (failover already occurred)
    let dir_a = tempdir().unwrap();
    let store_a = SnapshotStore::new(dir_a.path());
    let mut ds_a = make_dataset(
        term_id,
        vec![make_section(term_id, 61, c1, "CS61", 3, 10, 0, 1, 1, 2)],
        Vec::new(),
        vec![make_student(sid, "S61", Some("sub-61"), "K24", "CSE")],
        now,
    );
    ds_a.engine_epoch = 2;

    let eng_a = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Active,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
    );
    let rep_a = eng_a
        .bootstrap_or_recover(
            &store_a,
            &MockPreloadSource::new(ds_a),
            &MockKafkaReplaySource::default(),
            &MockFallbackEventLogSource::default(),
            BootstrapOptions {
                term_id: Some(term_id),
                term_code: None,
                configured_role: NodeRole::Active,
                rejoin_as_standby_on_recovery: true,
                replay_batch_size: 5000,
                replay_throttle: Duration::ZERO,
            },
        )
        .await
        .unwrap();
    assert_eq!(rep_a.source, BootstrapSourceKind::FreshPostgresPreload);
    assert_eq!(rep_a.final_role, NodeRole::Standby);
    assert_eq!(eng_a.role(), NodeRole::Standby);
    assert_eq!(eng_a.epoch(), 2);

    // Case B: Snapshot absent, dataset.engine_epoch == 1, but Kafka tail has replayed events > 0
    let dir_b = tempdir().unwrap();
    let store_b = SnapshotStore::new(dir_b.path());
    let ds_b = make_dataset(
        term_id,
        vec![make_section(term_id, 62, c1, "CS62", 3, 10, 0, 1, 1, 2)],
        Vec::new(),
        vec![make_student(sid, "S62", Some("sub-62"), "K24", "CSE")],
        now - ChronoDuration::minutes(1),
    );
    let kafka_b = MockKafkaReplaySource::default();
    kafka_b
        .batch
        .lock()
        .await
        .commands
        .push(EnrollmentCommandEvent::new(
            EventId::new_v7(),
            term_id,
            sid,
            SectionId::new(62),
            c1,
            EnrollmentAction::Register,
            1,
            now,
        ));

    let eng_b = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Active,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
    );
    let rep_b = eng_b
        .bootstrap_or_recover(
            &store_b,
            &MockPreloadSource::new(ds_b),
            &kafka_b,
            &MockFallbackEventLogSource::default(),
            BootstrapOptions {
                term_id: Some(term_id),
                term_code: None,
                configured_role: NodeRole::Active,
                rejoin_as_standby_on_recovery: true,
                replay_batch_size: 5000,
                replay_throttle: Duration::ZERO,
            },
        )
        .await
        .unwrap();
    assert_eq!(rep_b.source, BootstrapSourceKind::FreshPostgresPreload);
    assert_eq!(rep_b.replayed_events, 1);
    assert_eq!(rep_b.final_role, NodeRole::Standby);
    assert_eq!(eng_b.role(), NodeRole::Standby);
}

struct FlakyPreloadSource {
    fail_attempts: usize,
    calls: Arc<AtomicUsize>,
    dataset: PreloadDataset,
}

#[async_trait::async_trait]
impl PreloadSource for FlakyPreloadSource {
    async fn load_term_dataset(
        &self,
        _term_id: Option<TermId>,
        _term_code: Option<&str>,
    ) -> Result<PreloadDataset, String> {
        let attempt = self.calls.fetch_add(1, Ordering::SeqCst);
        if attempt < self.fail_attempts {
            return Err(format!("transient preload failure #{attempt}"));
        }
        Ok(self.dataset.clone())
    }
}

#[tokio::test]
async fn bootstrap_retry_recovers_after_transient_preload_errors() {
    let dir = tempdir().unwrap();
    let store = SnapshotStore::new(dir.path());
    let now = Utc::now();
    let term_id = TermId::new_v4();
    let c1 = CourseId::new_v4();
    let sid = StudentId::new_v4();

    let dataset = make_dataset(
        term_id,
        vec![make_section(term_id, 71, c1, "CS71", 3, 10, 0, 1, 1, 2)],
        Vec::new(),
        vec![make_student(sid, "S71", Some("sub-71"), "K24", "CSE")],
        now,
    );

    let calls = Arc::new(AtomicUsize::new(0));
    let preload = FlakyPreloadSource {
        fail_attempts: 2,
        calls: Arc::clone(&calls),
        dataset,
    };
    let engine = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Active,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
    );
    let (_shutdown_tx, mut shutdown_rx) = tokio::sync::watch::channel(false);

    let report = engine
        .bootstrap_or_recover_with_retry(
            &store,
            &preload,
            &MockKafkaReplaySource::default(),
            &MockFallbackEventLogSource::default(),
            BootstrapOptions {
                term_id: Some(term_id),
                term_code: None,
                configured_role: NodeRole::Active,
                rejoin_as_standby_on_recovery: true,
                replay_batch_size: 5000,
                replay_throttle: Duration::ZERO,
            },
            Duration::from_millis(50),
            Duration::from_millis(100),
            &mut shutdown_rx,
        )
        .await
        .expect("retry loop should recover after transient errors");

    assert_eq!(calls.load(Ordering::SeqCst), 3);
    assert_eq!(report.source, BootstrapSourceKind::FreshPostgresPreload);
    assert_eq!(report.final_role, NodeRole::Active);
    assert_eq!(engine.readiness(), EngineReadiness::Ready);
}

#[tokio::test]
async fn bootstrap_retry_stops_cleanly_when_shutdown_signaled() {
    let dir = tempdir().unwrap();
    let store = SnapshotStore::new(dir.path());
    let now = Utc::now();
    let term_id = TermId::new_v4();
    let c1 = CourseId::new_v4();
    let sid = StudentId::new_v4();

    let dataset = make_dataset(
        term_id,
        vec![make_section(term_id, 72, c1, "CS72", 3, 10, 0, 1, 1, 2)],
        Vec::new(),
        vec![make_student(sid, "S72", Some("sub-72"), "K24", "CSE")],
        now,
    );

    let calls = Arc::new(AtomicUsize::new(0));
    let preload = Arc::new(FlakyPreloadSource {
        fail_attempts: usize::MAX,
        calls: Arc::clone(&calls),
        dataset,
    });
    let engine = Arc::new(EnrollmentEngine::new_awaiting_preload(
        NodeRole::Active,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
    ));
    let (shutdown_tx, mut shutdown_rx) = tokio::sync::watch::channel(false);

    let eng_task = Arc::clone(&engine);
    let preload_task = Arc::clone(&preload);
    let handle = tokio::spawn(async move {
        eng_task
            .bootstrap_or_recover_with_retry(
                &store,
                preload_task.as_ref(),
                &MockKafkaReplaySource::default(),
                &MockFallbackEventLogSource::default(),
                BootstrapOptions {
                    term_id: Some(term_id),
                    term_code: None,
                    configured_role: NodeRole::Active,
                    rejoin_as_standby_on_recovery: true,
                    replay_batch_size: 5000,
                    replay_throttle: Duration::ZERO,
                },
                Duration::from_secs(5),
                Duration::from_secs(10),
                &mut shutdown_rx,
            )
            .await
    });

    while calls.load(Ordering::SeqCst) < 1 {
        tokio::task::yield_now().await;
    }
    shutdown_tx.send(true).unwrap();

    let result = tokio::time::timeout(Duration::from_secs(2), handle)
        .await
        .expect("bootstrap retry should abort promptly on shutdown")
        .unwrap();
    assert!(result.is_none());
    assert_eq!(engine.readiness(), EngineReadiness::Syncing);
}
