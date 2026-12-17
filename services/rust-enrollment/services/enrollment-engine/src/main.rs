#![cfg_attr(
    not(test),
    deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)
)]

use anyhow::Context;
use enrollment_engine::adapters::jwks_http::ReqwestJwksFetcher;
use enrollment_engine::adapters::kafka::{
    spawn_delta_and_standby_consumer_with_tracker, KafkaOffsetTracker, RdkafkaCommandPublisher,
    RdkafkaPromoteCatchUpAdapter, RdkafkaReplayAdapter,
};
use enrollment_engine::adapters::postgres::PgPreloadAndReplayAdapter;
use enrollment_engine::adapters::redis_io::{
    connect_redis_backend, spawn_pubsub_listener, RedisEventStatusReader,
    RedisGateControlPublisher, RedisRevertDedupStore, RedisTentativeSink,
};
use enrollment_engine::config::EngineConfig;
use enrollment_engine::core::{
    spawn_coalescer, spawn_rate_limit_sweeper, spawn_state_sweeper, EngineRateLimiter,
    EnrollmentEngine, EventStatusCacheReader, EventStatusFallbackStore, GateControlPublisher,
    OidcJwtVerifier, PromoteCatchUpSource, SnapshotStore,
};
use enrollment_engine::http::build_router_with_cors;
use enrollment_engine::http::handlers::AppState;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::watch;
use tracing::{info, warn};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .json()
        .init();

    let cfg = EngineConfig::from_env().context("failed to load EngineConfig")?;
    let _ = enrollment_engine::metrics::init_prometheus_recorder();
    let rate_limiter = Arc::new(EngineRateLimiter::new(cfg.to_rate_limit_config()));
    if !cfg.rate_limit_enabled {
        warn!("SECURITY WARNING: enrollment-engine rate limiting is DISABLED (RATE_LIMIT_ENABLED=false). Use only for isolated benchmark runs.");
    }
    enrollment_engine::metrics::refresh_rate_limit_gauges(&rate_limiter);
    let redis_backend = connect_redis_backend(&cfg).map_err(anyhow::Error::msg)?;
    let pg_adapter = PgPreloadAndReplayAdapter::connect(&cfg.database_url, 16)
        .await
        .map_err(anyhow::Error::msg)?;
    let kafka_pub =
        Arc::new(RdkafkaCommandPublisher::new(&cfg.kafka_brokers).map_err(anyhow::Error::msg)?);
    let kafka_replay =
        RdkafkaReplayAdapter::new(cfg.kafka_brokers.clone(), cfg.kafka_group_id.clone());

    let tentative_sink = Arc::new(RedisTentativeSink::new(redis_backend.clone()));
    let revert_dedup = Arc::new(RedisRevertDedupStore::new(redis_backend.clone()));
    let event_status_cache = Arc::new(RedisEventStatusReader::new(redis_backend.clone()))
        as Arc<dyn EventStatusCacheReader>;
    let event_status_pg = Arc::new(pg_adapter.clone()) as Arc<dyn EventStatusFallbackStore>;
    let (coalescer, coalescer_handle) = spawn_coalescer(
        tentative_sink,
        Duration::from_millis(cfg.coalesce_window_ms),
        4096,
    );

    let offset_tracker = Arc::new(KafkaOffsetTracker::new());
    let promote_catchup = Arc::new(RdkafkaPromoteCatchUpAdapter::new(
        cfg.kafka_brokers.clone(),
        cfg.kafka_group_id.clone(),
        Arc::clone(&offset_tracker),
    )) as Arc<dyn PromoteCatchUpSource>;
    let gate_control_publisher = Arc::new(RedisGateControlPublisher::new(redis_backend.clone()))
        as Arc<dyn GateControlPublisher>;

    let engine = Arc::new(
        EnrollmentEngine::with_options(
            cfg.node_role,
            kafka_pub,
            coalescer,
            revert_dedup,
            cfg.to_runtime_options(),
        )
        .with_status_fallbacks(Some(event_status_cache), Some(event_status_pg))
        .with_promote_hooks(Some(promote_catchup), Some(gate_control_publisher)),
    );

    let jwks_fetcher = Arc::new(
        ReqwestJwksFetcher::new(cfg.oidc_jwks_uri.clone(), Duration::from_secs(5))
            .map_err(anyhow::Error::msg)?,
    );
    let verifier = Arc::new(OidcJwtVerifier::new(jwks_fetcher, cfg.to_verifier_config()));

    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    let jwks_handle = Arc::clone(&verifier).spawn_background_refresher(
        Duration::from_secs(cfg.jwks_refresh_interval_secs),
        shutdown_rx.clone(),
    );
    let sweeper_handle = spawn_state_sweeper(
        Arc::clone(&engine),
        Duration::from_secs(cfg.event_index_sweep_interval_secs),
        shutdown_rx.clone(),
    );
    let rate_limit_sweeper_handle = spawn_rate_limit_sweeper(
        Arc::clone(&rate_limiter),
        Duration::from_secs(cfg.rate_limit_sweep_interval_secs),
        shutdown_rx.clone(),
    );

    let snapshot_store = SnapshotStore::new(cfg.snapshot_dir.clone());
    let engine_bootstrap = Arc::clone(&engine);
    let bootstrap_opts = cfg.to_bootstrap_options();
    let kafka_brokers = cfg.kafka_brokers.clone();
    let kafka_group_id = cfg.kafka_group_id.clone();
    let mut supervisor_shutdown = shutdown_rx.clone();
    let supervisor_handle = tokio::spawn(async move {
        match engine_bootstrap
            .bootstrap_or_recover_with_retry(
                &snapshot_store,
                &pg_adapter,
                &kafka_replay,
                &pg_adapter,
                bootstrap_opts,
                Duration::from_secs(1),
                Duration::from_secs(5),
                &mut supervisor_shutdown,
            )
            .await
        {
            Some(report) => {
                info!(
                    ?report,
                    "enrollment-engine bootstrap completed; launching live Redis/Kafka listeners; /readyz=200"
                );
                offset_tracker.seed(&report.kafka_resume_offsets);
                let pubsub_handle = spawn_pubsub_listener(
                    redis_backend,
                    Arc::clone(&engine_bootstrap),
                    supervisor_shutdown.clone(),
                );
                let kafka_handle = spawn_delta_and_standby_consumer_with_tracker(
                    kafka_brokers,
                    kafka_group_id,
                    report.kafka_resume_offsets.clone(),
                    Arc::clone(&engine_bootstrap),
                    Some(Arc::clone(&offset_tracker)),
                    supervisor_shutdown.clone(),
                );
                let _ = supervisor_shutdown.changed().await;
                let _ = pubsub_handle.await;
                let _ = kafka_handle.await;
            }
            None => {
                info!("enrollment-engine bootstrap cancelled by shutdown before readiness");
            }
        }
    });

    let shutdown_engine = Arc::clone(&engine);
    let drain_timeout = cfg.to_runtime_options().drain_timeout;
    let cors_config = cfg.to_cors_config();
    cors_config.build_layer().map_err(anyhow::Error::msg)?;
    let router = build_router_with_cors(
        AppState {
            engine,
            verifier,
            rate_limiter,
            internal_ops_token: cfg.internal_ops_token.clone(),
        },
        &cors_config,
    );
    let listener = tokio::net::TcpListener::bind(cfg.bind_addr)
        .await
        .context("failed binding HTTP listener")?;
    info!(bind_addr = %cfg.bind_addr, "enrollment-engine HTTP server listening");

    axum::serve(listener, router)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .context("HTTP server error")?;

    let _ = shutdown_engine
        .demote_to_standby_and_drain(drain_timeout)
        .await;
    let _ = shutdown_tx.send(true);
    let _ = supervisor_handle.await;
    let _ = sweeper_handle.await;
    let _ = rate_limit_sweeper_handle.await;
    drop(coalescer_handle);
    drop(jwks_handle);
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            sig.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {}
        _ = terminate => {}
    }
}
