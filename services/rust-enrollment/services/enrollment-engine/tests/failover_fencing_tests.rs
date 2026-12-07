mod common;

use chrono::{Duration as ChronoDuration, Utc};
use common::{
    make_dataset, make_section, make_student, MockCommandPublisher, MockGateControlPublisher,
    MockPromoteCatchUpSource, MockRevertDedupStore,
};
use enrollment_engine::adapters::kafka::{
    compute_catchup_partition_ranges, KafkaOffsetTracker, RdkafkaPromoteCatchUpAdapter,
};
use enrollment_engine::adapters::redis_io::{connect_redis_backend, RedisGateControlPublisher};
use enrollment_engine::config::EngineConfig;
use enrollment_engine::core::{
    CommandPublisher, DeltaOutcome, EngineError, EngineReadiness, EngineRuntimeOptions,
    EnrollmentEngine, GateControlPublisher, KafkaPartitionOffset, NodeRole, PromoteCatchUpSource,
    PromoteReport, RevertDedupStore, SeatTentativeCoalescerHandle,
};
use std::collections::HashMap;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use unieee_domain::{
    CourseId, EnrollmentAction, EventId, GateState, HotPathEnrollmentState, RuleErrorCode,
    SectionId, StudentId, TermId,
};
use unieee_events::{
    decode_json, EnrollmentCommandEvent, EnrollmentDeltaEvent, EnrollmentOutcomeEvent,
    GateControlEvent, REDIS_CHANNEL_GATE_CONTROL,
};

#[tokio::test]
async fn standby_promote_catches_up_three_lagging_commands_before_active_and_publishes_fencing_event(
) {
    let now = Utc::now();
    let term_id = TermId::new_v4();
    let c1 = CourseId::new_v4();
    let s1 = StudentId::new_v4();
    let s2 = StudentId::new_v4();
    let s3 = StudentId::new_v4();

    let sec = make_section(term_id, 101, c1, "CS101", 3, 5, 0, 1, 1, 2);
    let dataset = make_dataset(
        term_id,
        vec![sec],
        Vec::new(),
        vec![
            make_student(s1, "SV01", Some("sub-1"), "K24", "CSE"),
            make_student(s2, "SV02", Some("sub-2"), "K24", "CSE"),
            make_student(s3, "SV03", Some("sub-3"), "K24", "CSE"),
        ],
        now,
    );
    let win_id = dataset.active_window_id;

    let catchup = Arc::new(MockPromoteCatchUpSource::default());
    let gate_pub = Arc::new(MockGateControlPublisher::default());

    let engine = Arc::new(
        EnrollmentEngine::new_awaiting_preload(
            NodeRole::Standby,
            Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
            SeatTentativeCoalescerHandle::disconnected(),
            Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
        )
        .with_promote_hooks(
            Some(Arc::clone(&catchup) as Arc<dyn PromoteCatchUpSource>),
            Some(Arc::clone(&gate_pub) as Arc<dyn GateControlPublisher>),
        ),
    );
    engine
        .hydrate_from_dataset(dataset, NodeRole::Standby)
        .unwrap();
    engine.set_readiness(EngineReadiness::Ready);

    *catchup.engine_to_inspect.lock().await = Some(Arc::clone(&engine));
    {
        let mut batch = catchup.batch.lock().await;
        for (idx, sid) in [s1, s2, s3].into_iter().enumerate() {
            batch.commands.push(EnrollmentCommandEvent::new(
                EventId::new_v7(),
                term_id,
                sid,
                SectionId::new(101),
                c1,
                EnrollmentAction::Register,
                1,
                now - ChronoDuration::milliseconds((30 - idx * 5) as i64),
            ));
        }
    }

    let report = engine.promote_with_catchup(now).await.unwrap();
    assert_eq!(
        report,
        PromoteReport {
            role: NodeRole::Active,
            epoch: 2,
            caught_up_events: 3,
            catchup_timed_out: false,
            fencing_event_published: true,
        }
    );

    // Phase 1 MUST execute while still STANDBY
    assert_eq!(
        *catchup.observed_roles.lock().await,
        vec![NodeRole::Standby]
    );

    // All 3 commands applied in RAM before ACTIVE promotion
    let snap = engine.seat_snapshot(SectionId::new(101)).unwrap();
    assert_eq!(snap.enrolled_count, 3);
    assert_eq!(snap.available_seats, 2);
    assert_eq!(snap.epoch, 2);
    for sid in [s1, s2, s3] {
        let st = engine.student_snapshot(sid).unwrap();
        assert_eq!(st.active_enrollments.len(), 1);
        assert_eq!(
            st.active_enrollments[0].state,
            HotPathEnrollmentState::Reserved
        );
        assert_eq!(st.current_credits, 3);
        assert!(!st.schedule_bitmask.is_empty());
    }

    // Phase 2 broadcast fencing GateControlEvent with epoch = 2
    let published = gate_pub.published.lock().await;
    assert_eq!(published.len(), 1);
    assert_eq!(published[0].term_id, term_id);
    assert_eq!(published[0].gate_state, GateState::Open);
    assert_eq!(published[0].active_window_id, win_id);
    assert_eq!(published[0].epoch, 2);
}

#[tokio::test]
async fn standby_promote_respects_catchup_timeout_and_error_without_hanging_or_panicking() {
    let now = Utc::now();
    let term_id = TermId::new_v4();
    let c1 = CourseId::new_v4();
    let s1 = StudentId::new_v4();
    let sec = make_section(term_id, 102, c1, "CS102", 3, 5, 0, 1, 1, 2);
    let dataset = make_dataset(
        term_id,
        vec![sec],
        Vec::new(),
        vec![make_student(s1, "SV01", None, "K24", "CSE")],
        now,
    );

    let catchup = Arc::new(MockPromoteCatchUpSource::default());
    let gate_pub = Arc::new(MockGateControlPublisher::default());
    *catchup.delay.lock().await = Duration::from_millis(400);

    let engine = EnrollmentEngine::with_options(
        NodeRole::Standby,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
        EngineRuntimeOptions {
            promote_catchup_timeout: Duration::from_millis(30),
            ..Default::default()
        },
    )
    .with_promote_hooks(
        Some(Arc::clone(&catchup) as Arc<dyn PromoteCatchUpSource>),
        Some(Arc::clone(&gate_pub) as Arc<dyn GateControlPublisher>),
    );

    // NotReady rejects promote cleanly
    assert!(matches!(
        engine.promote_with_catchup(now).await,
        Err(EngineError::NotReady(EngineReadiness::AwaitingPreload))
    ));

    engine
        .hydrate_from_dataset(dataset.clone(), NodeRole::Standby)
        .unwrap();
    engine.set_readiness(EngineReadiness::Ready);

    let started = std::time::Instant::now();
    let timed_out_rep = engine.promote_with_catchup(now).await.unwrap();
    assert!(started.elapsed() < Duration::from_millis(250));
    assert_eq!(
        timed_out_rep,
        PromoteReport {
            role: NodeRole::Active,
            epoch: 2,
            caught_up_events: 0,
            catchup_timed_out: true,
            fencing_event_published: true,
        }
    );

    // Calling promote_with_catchup when already ACTIVE skips Phase 1 catch-up
    let calls_before = catchup.calls.load(Ordering::Acquire);
    let second_rep = engine.promote_with_catchup(now).await.unwrap();
    assert_eq!(catchup.calls.load(Ordering::Acquire), calls_before);
    assert_eq!(second_rep.epoch, 3);
    assert!(!second_rep.catchup_timed_out);

    // Catch-up error + GateControl publish error still promote cleanly without panic/rollback
    let engine_err = EnrollmentEngine::new_awaiting_preload(
        NodeRole::Standby,
        Arc::new(MockCommandPublisher::default()) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
    )
    .with_promote_hooks(
        Some(Arc::clone(&catchup) as Arc<dyn PromoteCatchUpSource>),
        Some(Arc::clone(&gate_pub) as Arc<dyn GateControlPublisher>),
    );
    engine_err
        .hydrate_from_dataset(dataset, NodeRole::Standby)
        .unwrap();
    engine_err.set_readiness(EngineReadiness::Ready);
    *catchup.delay.lock().await = Duration::ZERO;
    catchup.fail.store(true, Ordering::Release);
    gate_pub.fail.store(true, Ordering::Release);

    let err_rep = engine_err.promote_with_catchup(now).await.unwrap();
    assert_eq!(
        err_rep,
        PromoteReport {
            role: NodeRole::Active,
            epoch: 2,
            caught_up_events: 0,
            catchup_timed_out: false,
            fencing_event_published: false,
        }
    );
}

#[tokio::test]
async fn active_node_self_demotes_immediately_on_higher_epoch_gate_control_or_kafka_outcome() {
    let now = Utc::now();
    let term_id = TermId::new_v4();
    let c1 = CourseId::new_v4();
    let s1 = StudentId::new_v4();
    let s2 = StudentId::new_v4();
    let s3 = StudentId::new_v4();

    let sec = make_section(term_id, 201, c1, "CS201", 3, 10, 0, 1, 1, 2);
    let dataset = make_dataset(
        term_id,
        vec![sec],
        Vec::new(),
        vec![
            make_student(s1, "SV01", None, "K24", "CSE"),
            make_student(s2, "SV02", None, "K24", "CSE"),
            make_student(s3, "SV03", None, "K24", "CSE"),
        ],
        now,
    );
    let win_id = dataset.active_window_id;

    let cmd_pub = Arc::new(MockCommandPublisher::default());
    let engine = Arc::new(EnrollmentEngine::with_options(
        NodeRole::Active,
        Arc::clone(&cmd_pub) as Arc<dyn CommandPublisher>,
        SeatTentativeCoalescerHandle::disconnected(),
        Arc::new(MockRevertDedupStore::default()) as Arc<dyn RevertDedupStore>,
        EngineRuntimeOptions {
            drain_timeout: Duration::from_secs(2),
            ..Default::default()
        },
    ));
    engine
        .hydrate_from_dataset(dataset.clone(), NodeRole::Active)
        .unwrap();
    engine.set_readiness(EngineReadiness::Ready);

    // Pause an in-flight register(s1) while GateControlEvent(epoch=2) arrives -> must self-demote & drain!
    cmd_pub.pause_next.store(true, Ordering::Release);
    let entered = cmd_pub.pause_entered.notified();
    let eng_reg = Arc::clone(&engine);
    let reg_task = tokio::spawn(async move {
        eng_reg
            .register(s1, SectionId::new(201), EnrollmentAction::Register, now)
            .await
    });
    entered.await;

    let gate_task = tokio::spawn({
        let eng = Arc::clone(&engine);
        async move {
            eng.apply_gate_control_and_drain(
                &GateControlEvent::new(term_id, GateState::Open, win_id, 2, now),
                Duration::from_secs(2),
            )
            .await
        }
    });
    tokio::time::sleep(Duration::from_millis(20)).await;
    assert_eq!(engine.role(), NodeRole::Standby);
    assert_eq!(engine.epoch(), 2);

    // Post-self-demotion register & drop are immediately rejected with NodeStandby
    assert!(matches!(
        engine
            .register(s2, SectionId::new(201), EnrollmentAction::Register, now)
            .await,
        Err(EngineError::NodeStandby)
    ));
    assert!(matches!(
        engine.drop_section(s1, SectionId::new(201), now).await,
        Err(EngineError::NodeStandby)
    ));

    cmd_pub.pause_release.notify_waiters();
    let reg_res = reg_task.await.unwrap().unwrap();
    assert_eq!(reg_res.engine_epoch, 1);
    assert_eq!(gate_task.await.unwrap(), Ok(true));
    assert_eq!(engine.in_flight_count(), 0);

    // Equal epoch (epoch=2) on ACTIVE node does NOT self-demote
    let _ = engine.promote_to_active(); // epoch = 3, role = ACTIVE
    assert_eq!(engine.epoch(), 3);
    engine
        .apply_gate_control(&GateControlEvent::new(
            term_id,
            GateState::Open,
            win_id,
            3,
            now,
        ))
        .unwrap();
    assert_eq!(engine.role(), NodeRole::Active);

    // Kafka Delta GateControl(epoch=4) triggers self-demotion on ACTIVE node
    assert_eq!(
        engine
            .apply_delta_event_async(&EnrollmentDeltaEvent::GateControl(GateControlEvent::new(
                term_id,
                GateState::Open,
                win_id,
                4,
                now,
            )))
            .await,
        DeltaOutcome::Applied
    );
    assert_eq!(engine.role(), NodeRole::Standby);
    assert_eq!(engine.epoch(), 4);

    // Kafka OutcomeEvent(Confirmed, epoch=5) triggers self-demotion on ACTIVE node
    let _ = engine.promote_to_active(); // epoch = 5? Actually 4+1 = 5; use epoch 6 in outcome
    assert_eq!(engine.epoch(), 5);
    assert_eq!(engine.role(), NodeRole::Active);
    engine
        .apply_outcome_event(&EnrollmentOutcomeEvent::confirmed(
            EventId::new_v7(),
            term_id,
            s2,
            SectionId::new(201),
            c1,
            EnrollmentAction::Register,
            6,
            now,
        ))
        .await;
    assert_eq!(engine.role(), NodeRole::Standby);
    assert_eq!(engine.epoch(), 6);

    // Kafka OutcomeEvent(Reverted, epoch=8) triggers self-demotion on ACTIVE node
    let _ = engine.promote_to_active(); // epoch = 7
    assert_eq!(engine.epoch(), 7);
    assert_eq!(engine.role(), NodeRole::Active);
    engine
        .apply_outcome_event(&EnrollmentOutcomeEvent::reverted(
            EventId::new_v7(),
            term_id,
            s3,
            SectionId::new(201),
            c1,
            EnrollmentAction::Register,
            RuleErrorCode::StaleEpoch,
            "fenced",
            8,
            now,
        ))
        .await;
    assert_eq!(engine.role(), NodeRole::Standby);
    assert_eq!(engine.epoch(), 8);

    // STANDBY receiving higher epoch stays STANDBY cleanly
    engine
        .apply_gate_control(&GateControlEvent::new(
            term_id,
            GateState::Open,
            win_id,
            9,
            now,
        ))
        .unwrap();
    assert_eq!(engine.role(), NodeRole::Standby);
    assert_eq!(engine.epoch(), 9);
}

#[tokio::test]
async fn kafka_offset_tracker_catchup_ranges_and_redis_gate_publisher_helpers() {
    let tracker = Arc::new(KafkaOffsetTracker::new());
    tracker.seed(&[
        KafkaPartitionOffset {
            topic: "unieee.enrollment.commands".to_owned(),
            partition: 0,
            offset: 10,
        },
        KafkaPartitionOffset {
            topic: "unieee.enrollment.outcomes".to_owned(),
            partition: 0,
            offset: 5,
        },
    ]);
    tracker.advance("unieee.enrollment.commands", 0, 8); // lower than 10 -> monotonic max keeps 10
    tracker.advance("unieee.enrollment.commands", 0, 14);
    let snap = tracker.snapshot();
    assert_eq!(snap[&("unieee.enrollment.commands".to_owned(), 0)], 14);
    assert_eq!(snap[&("unieee.enrollment.outcomes".to_owned(), 0)], 5);

    let watermarks = vec![
        ("unieee.enrollment.commands".to_owned(), 0, 0, 14), // caught up (14 == high)
        ("unieee.enrollment.commands".to_owned(), 1, 2, 7),  // untracked -> start at low=2
        ("unieee.enrollment.outcomes".to_owned(), 0, 0, 9),  // lagging 5..9
        ("unieee.enrollment.deltas".to_owned(), 0, 5, 5),    // empty (high <= low)
        ("unieee.enrollment.deltas".to_owned(), 1, 10, 12),  // untracked -> start at low=10
    ];
    tracker.advance("unieee.enrollment.deltas", 1, 4); // below low=10 -> clamped to low=10
    let ranges = compute_catchup_partition_ranges(&watermarks, &tracker.snapshot());
    assert_eq!(
        ranges,
        vec![
            ("unieee.enrollment.commands".to_owned(), 1, 2, 7),
            ("unieee.enrollment.outcomes".to_owned(), 0, 5, 9),
            ("unieee.enrollment.deltas".to_owned(), 1, 10, 12),
        ]
    );

    // Unreachable Kafka broker fails fast within timeout
    let bad_catchup = RdkafkaPromoteCatchUpAdapter::new("127.0.0.1:1", "grp", tracker);
    assert!(bad_catchup
        .catch_up_to_high_watermark(TermId::new_v4(), Duration::from_millis(80))
        .await
        .is_err());

    // RedisGateControlPublisher publishes GateControlEvent JSON onto REDIS_CHANNEL_GATE_CONTROL
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let published_msgs: Arc<tokio::sync::Mutex<Vec<(String, String)>>> =
        Arc::new(tokio::sync::Mutex::new(Vec::new()));
    let captured = Arc::clone(&published_msgs);

    tokio::spawn(async move {
        fn parse_resp(buf: &mut Vec<u8>) -> Vec<Vec<String>> {
            let mut cmds = Vec::new();
            loop {
                let s = String::from_utf8_lossy(buf);
                let Some(pos) = s.find('*') else {
                    break;
                };
                if pos > 0 {
                    buf.drain(..pos);
                }
                let text = String::from_utf8_lossy(buf).into_owned();
                let Some(line_end) = text.find("\r\n") else {
                    break;
                };
                let Ok(argc) = text[1..line_end].parse::<usize>() else {
                    break;
                };
                let mut offset = line_end + 2;
                let mut args = Vec::with_capacity(argc);
                let mut complete = true;
                for _ in 0..argc {
                    if !text[offset..].starts_with('$') {
                        complete = false;
                        break;
                    }
                    let Some(len_end) = text[offset..].find("\r\n") else {
                        complete = false;
                        break;
                    };
                    let Ok(arg_len) = text[offset + 1..offset + len_end].parse::<usize>() else {
                        complete = false;
                        break;
                    };
                    offset += len_end + 2;
                    if text.len() < offset + arg_len + 2 {
                        complete = false;
                        break;
                    }
                    args.push(text[offset..offset + arg_len].to_owned());
                    offset += arg_len + 2;
                }
                if !complete {
                    break;
                }
                buf.drain(..offset);
                cmds.push(args);
            }
            cmds
        }

        while let Ok((mut sock, _)) = listener.accept().await {
            let cap = Arc::clone(&captured);
            tokio::spawn(async move {
                let mut tmp = [0u8; 4096];
                let mut acc = Vec::new();
                while let Ok(n) = sock.read(&mut tmp).await {
                    if n == 0 {
                        break;
                    }
                    acc.extend_from_slice(&tmp[..n]);
                    for args in parse_resp(&mut acc) {
                        let cmd = args
                            .first()
                            .map(|s| s.to_ascii_uppercase())
                            .unwrap_or_default();
                        match cmd.as_str() {
                            "PING" => {
                                let _ = sock.write_all(b"+PONG\r\n").await;
                            }
                            "PUBLISH" => {
                                if args.len() >= 3 {
                                    cap.lock().await.push((args[1].clone(), args[2].clone()));
                                }
                                let _ = sock.write_all(b":1\r\n").await;
                            }
                            _ => {
                                let _ = sock.write_all(b"+OK\r\n").await;
                            }
                        }
                    }
                }
            });
        }
    });

    let mut env = HashMap::new();
    env.insert(
        "DATABASE_URL",
        "postgres://u:p@pgbouncer:6432/unieee".to_owned(),
    );
    env.insert("OIDC_JWKS_URI", "http://keycloak:8080/certs".to_owned());
    env.insert("REDIS_URL", format!("redis://{addr}"));
    let cfg = EngineConfig::from_lookup(|k| env.get(k).cloned()).unwrap();
    let backend = connect_redis_backend(&cfg).unwrap();
    let publisher = RedisGateControlPublisher::new(backend);

    let term_id = TermId::new_v4();
    let gate = GateControlEvent::new(term_id, GateState::Open, None, 7, Utc::now());
    publisher.publish_gate_control(&gate).await.unwrap();

    let msgs = published_msgs.lock().await;
    assert_eq!(msgs.len(), 1);
    assert_eq!(msgs[0].0, REDIS_CHANNEL_GATE_CONTROL);
    let decoded: GateControlEvent = decode_json(&msgs[0].1).unwrap();
    assert_eq!(decoded.term_id, term_id);
    assert_eq!(decoded.epoch, 7);
}
