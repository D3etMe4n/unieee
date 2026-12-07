use crate::core::{
    BootstrapOptions, EngineRateLimitConfig, EngineRuntimeOptions, NodeRole, OidcVerifierConfig,
};
use crate::http::cors::CorsConfig;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::str::FromStr;
use std::time::Duration;
use thiserror::Error;
use unieee_domain::TermId;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum ConfigError {
    #[error("missing required environment variable: {0}")]
    MissingEnv(&'static str),
    #[error("invalid value for {key}: {reason}")]
    InvalidValue { key: &'static str, reason: String },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EngineConfig {
    pub bind_addr: SocketAddr,
    pub node_role: NodeRole,
    pub rejoin_as_standby_on_recovery: bool,
    pub term_id: Option<TermId>,
    pub term_code: Option<String>,
    pub database_url: String,
    pub kafka_brokers: String,
    pub kafka_group_id: String,
    pub redis_url: Option<String>,
    pub redis_sentinel_master: Option<String>,
    pub redis_sentinel_nodes: Vec<String>,
    pub redis_password: Option<String>,
    pub oidc_jwks_uri: String,
    pub oidc_issuers: Vec<String>,
    pub oidc_audience: Option<String>,
    pub jwt_cache_ttl_secs: u64,
    pub jwks_refresh_interval_secs: u64,
    pub coalesce_window_ms: u64,
    pub snapshot_dir: PathBuf,
    pub replay_batch_size: i64,
    pub replay_throttle_ms: u64,
    pub internal_ops_token: Option<String>,
    pub max_in_flight_kafka_publishes: usize,
    pub idempotency_cache_ttl_secs: u64,
    pub idempotency_cache_max_entries: usize,
    pub event_index_ttl_secs: u64,
    pub event_index_sweep_interval_secs: u64,
    pub status_pg_lookup_concurrency: usize,
    pub status_negative_cache_ttl_secs: u64,
    pub drain_timeout_ms: u64,
    pub promote_catchup_timeout_ms: u64,
    pub rate_limit_enabled: bool,
    pub rate_limit_write_capacity: u32,
    pub rate_limit_write_refill_milli_per_sec: u64,
    pub rate_limit_read_capacity: u32,
    pub rate_limit_read_refill_milli_per_sec: u64,
    pub rate_limit_idle_ttl_secs: u64,
    pub rate_limit_max_entries: usize,
    pub rate_limit_sweep_interval_secs: u64,
    pub cors_enabled: bool,
    pub cors_allowed_origins: Vec<String>,
    pub cors_allowed_methods: Vec<String>,
    pub cors_allowed_headers: Vec<String>,
    pub cors_exposed_headers: Vec<String>,
    pub cors_allow_credentials: bool,
    pub cors_max_age_secs: u64,
}

impl EngineConfig {
    pub fn from_env() -> Result<Self, ConfigError> {
        Self::from_lookup(|key| std::env::var(key).ok())
    }

    pub fn from_lookup<F>(lookup: F) -> Result<Self, ConfigError>
    where
        F: Fn(&str) -> Option<String>,
    {
        let non_empty = |key: &'static str| -> Option<String> {
            lookup(key).and_then(|v| {
                let trimmed = v.trim();
                if trimmed.is_empty() {
                    None
                } else {
                    Some(trimmed.to_owned())
                }
            })
        };

        let bind_raw = non_empty("BIND_ADDR").unwrap_or_else(|| "0.0.0.0:8081".to_owned());
        let bind_addr = bind_raw
            .parse::<SocketAddr>()
            .map_err(|e| ConfigError::InvalidValue {
                key: "BIND_ADDR",
                reason: e.to_string(),
            })?;

        let node_role = match non_empty("NODE_ROLE") {
            Some(raw) => NodeRole::from_str(&raw).map_err(|e| ConfigError::InvalidValue {
                key: "NODE_ROLE",
                reason: e,
            })?,
            None => NodeRole::Active,
        };

        let rejoin_as_standby_on_recovery = parse_bool_or(
            non_empty("REJOIN_AS_STANDBY_ON_RECOVERY"),
            "REJOIN_AS_STANDBY_ON_RECOVERY",
            true,
        )?;

        let term_id = match non_empty("TERM_ID") {
            Some(raw) => Some(
                TermId::from_str(&raw).map_err(|e| ConfigError::InvalidValue {
                    key: "TERM_ID",
                    reason: e.to_string(),
                })?,
            ),
            None => None,
        };
        let term_code = non_empty("TERM_CODE");

        let database_url =
            non_empty("DATABASE_URL").ok_or(ConfigError::MissingEnv("DATABASE_URL"))?;
        let kafka_brokers = non_empty("KAFKA_BROKERS").unwrap_or_else(|| "kafka:9092".to_owned());
        let kafka_group_id =
            non_empty("KAFKA_GROUP_ID").unwrap_or_else(|| "unieee-enrollment-engine".to_owned());

        let redis_url = non_empty("REDIS_URL");
        let redis_sentinel_master = non_empty("REDIS_SENTINEL_MASTER");
        let redis_sentinel_nodes = non_empty("REDIS_SENTINEL_NODES")
            .map(|raw| {
                raw.split(',')
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(ToOwned::to_owned)
                    .collect()
            })
            .unwrap_or_default();
        let redis_password = non_empty("REDIS_PASSWORD");

        let oidc_jwks_uri =
            non_empty("OIDC_JWKS_URI").ok_or(ConfigError::MissingEnv("OIDC_JWKS_URI"))?;
        let oidc_issuers = non_empty("OIDC_ISSUER")
            .map(|raw| {
                raw.split(',')
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(ToOwned::to_owned)
                    .collect()
            })
            .unwrap_or_default();
        let oidc_audience = non_empty("OIDC_AUDIENCE");

        let jwt_cache_ttl_secs =
            parse_u64_or(non_empty("JWT_CACHE_TTL_SECS"), "JWT_CACHE_TTL_SECS", 30)?;
        let jwks_refresh_interval_secs = parse_u64_or(
            non_empty("JWKS_REFRESH_INTERVAL_SECS"),
            "JWKS_REFRESH_INTERVAL_SECS",
            300,
        )?;
        let coalesce_window_ms =
            parse_u64_or(non_empty("COALESCE_WINDOW_MS"), "COALESCE_WINDOW_MS", 50)?;

        let snapshot_dir = PathBuf::from(
            non_empty("SNAPSHOT_DIR").unwrap_or_else(|| "/var/lib/unieee/snapshots".to_owned()),
        );

        let replay_batch_size =
            parse_i64_or(non_empty("REPLAY_BATCH_SIZE"), "REPLAY_BATCH_SIZE", 5000)?;
        if replay_batch_size <= 0 {
            return Err(ConfigError::InvalidValue {
                key: "REPLAY_BATCH_SIZE",
                reason: "must be positive".to_owned(),
            });
        }
        let replay_throttle_ms =
            parse_u64_or(non_empty("REPLAY_THROTTLE_MS"), "REPLAY_THROTTLE_MS", 30)?;
        let internal_ops_token = non_empty("INTERNAL_OPS_TOKEN");
        let max_in_flight_kafka_publishes = parse_usize_min(
            non_empty("MAX_IN_FLIGHT_KAFKA_PUBLISHES"),
            "MAX_IN_FLIGHT_KAFKA_PUBLISHES",
            2048,
            1,
        )?;
        let idempotency_cache_ttl_secs = parse_u64_min(
            non_empty("IDEMPOTENCY_CACHE_TTL_SECS"),
            "IDEMPOTENCY_CACHE_TTL_SECS",
            60,
            1,
        )?;
        let idempotency_cache_max_entries = parse_usize_min(
            non_empty("IDEMPOTENCY_CACHE_MAX_ENTRIES"),
            "IDEMPOTENCY_CACHE_MAX_ENTRIES",
            65_536,
            1,
        )?;
        let event_index_ttl_secs = parse_u64_min(
            non_empty("EVENT_INDEX_TTL_SECS"),
            "EVENT_INDEX_TTL_SECS",
            1800,
            1,
        )?;
        let event_index_sweep_interval_secs = parse_u64_min(
            non_empty("EVENT_INDEX_SWEEP_INTERVAL_SECS"),
            "EVENT_INDEX_SWEEP_INTERVAL_SECS",
            60,
            1,
        )?;
        let status_pg_lookup_concurrency = parse_usize_min(
            non_empty("STATUS_PG_LOOKUP_CONCURRENCY"),
            "STATUS_PG_LOOKUP_CONCURRENCY",
            16,
            1,
        )?;
        let status_negative_cache_ttl_secs = parse_u64_min(
            non_empty("STATUS_NEGATIVE_CACHE_TTL_SECS"),
            "STATUS_NEGATIVE_CACHE_TTL_SECS",
            10,
            1,
        )?;
        let drain_timeout_ms =
            parse_u64_min(non_empty("DRAIN_TIMEOUT_MS"), "DRAIN_TIMEOUT_MS", 5000, 100)?;
        let promote_catchup_timeout_ms = parse_u64_min(
            non_empty("PROMOTE_CATCHUP_TIMEOUT_MS"),
            "PROMOTE_CATCHUP_TIMEOUT_MS",
            1000,
            10,
        )?;
        let rate_limit_enabled =
            parse_bool_or(non_empty("RATE_LIMIT_ENABLED"), "RATE_LIMIT_ENABLED", true)?;
        let rate_limit_write_capacity = parse_u32_min(
            non_empty("RATE_LIMIT_WRITE_CAPACITY"),
            "RATE_LIMIT_WRITE_CAPACITY",
            10,
            1,
        )?;
        let rate_limit_write_refill_milli_per_sec = parse_rate_milli_or(
            non_empty("RATE_LIMIT_WRITE_REFILL_PER_SEC"),
            "RATE_LIMIT_WRITE_REFILL_PER_SEC",
            2_000,
        )?;
        let rate_limit_read_capacity = parse_u32_min(
            non_empty("RATE_LIMIT_READ_CAPACITY"),
            "RATE_LIMIT_READ_CAPACITY",
            40,
            1,
        )?;
        let rate_limit_read_refill_milli_per_sec = parse_rate_milli_or(
            non_empty("RATE_LIMIT_READ_REFILL_PER_SEC"),
            "RATE_LIMIT_READ_REFILL_PER_SEC",
            15_000,
        )?;
        let rate_limit_idle_ttl_secs = parse_u64_min(
            non_empty("RATE_LIMIT_IDLE_TTL_SECS"),
            "RATE_LIMIT_IDLE_TTL_SECS",
            600,
            1,
        )?;
        let rate_limit_max_entries = parse_usize_min(
            non_empty("RATE_LIMIT_MAX_ENTRIES"),
            "RATE_LIMIT_MAX_ENTRIES",
            131_072,
            256,
        )?;
        let rate_limit_sweep_interval_secs = parse_u64_min(
            non_empty("RATE_LIMIT_SWEEP_INTERVAL_SECS"),
            "RATE_LIMIT_SWEEP_INTERVAL_SECS",
            60,
            1,
        )?;

        let cors_defaults = CorsConfig::default();
        let cors_enabled = parse_bool_or(
            non_empty("CORS_ENABLED"),
            "CORS_ENABLED",
            cors_defaults.enabled,
        )?;
        let cors_allowed_origins = parse_csv_or(
            non_empty("CORS_ALLOWED_ORIGINS"),
            cors_defaults.allowed_origins,
        );
        let cors_allowed_methods = parse_csv_or(
            non_empty("CORS_ALLOWED_METHODS"),
            cors_defaults.allowed_methods,
        );
        let cors_allowed_headers = parse_csv_or(
            non_empty("CORS_ALLOWED_HEADERS"),
            cors_defaults.allowed_headers,
        );
        let cors_exposed_headers = parse_csv_or(
            non_empty("CORS_EXPOSED_HEADERS"),
            cors_defaults.exposed_headers,
        );
        let cors_allow_credentials = parse_bool_or(
            non_empty("CORS_ALLOW_CREDENTIALS"),
            "CORS_ALLOW_CREDENTIALS",
            cors_defaults.allow_credentials,
        )?;
        let cors_max_age_secs = parse_u64_range(
            non_empty("CORS_MAX_AGE_SECS"),
            "CORS_MAX_AGE_SECS",
            cors_defaults.max_age_secs,
            0,
            86_400,
        )?;

        let cfg = Self {
            bind_addr,
            node_role,
            rejoin_as_standby_on_recovery,
            term_id,
            term_code,
            database_url,
            kafka_brokers,
            kafka_group_id,
            redis_url,
            redis_sentinel_master,
            redis_sentinel_nodes,
            redis_password,
            oidc_jwks_uri,
            oidc_issuers,
            oidc_audience,
            jwt_cache_ttl_secs,
            jwks_refresh_interval_secs,
            coalesce_window_ms,
            snapshot_dir,
            replay_batch_size,
            replay_throttle_ms,
            internal_ops_token,
            max_in_flight_kafka_publishes,
            idempotency_cache_ttl_secs,
            idempotency_cache_max_entries,
            event_index_ttl_secs,
            event_index_sweep_interval_secs,
            status_pg_lookup_concurrency,
            status_negative_cache_ttl_secs,
            drain_timeout_ms,
            promote_catchup_timeout_ms,
            rate_limit_enabled,
            rate_limit_write_capacity,
            rate_limit_write_refill_milli_per_sec,
            rate_limit_read_capacity,
            rate_limit_read_refill_milli_per_sec,
            rate_limit_idle_ttl_secs,
            rate_limit_max_entries,
            rate_limit_sweep_interval_secs,
            cors_enabled,
            cors_allowed_origins,
            cors_allowed_methods,
            cors_allowed_headers,
            cors_exposed_headers,
            cors_allow_credentials,
            cors_max_age_secs,
        };
        if let Err(err) = cfg.to_cors_config().build_layer() {
            return Err(ConfigError::InvalidValue {
                key: err.key,
                reason: err.reason,
            });
        }
        Ok(cfg)
    }

    #[must_use]
    pub fn to_verifier_config(&self) -> OidcVerifierConfig {
        OidcVerifierConfig {
            issuers: self.oidc_issuers.clone(),
            audience: self.oidc_audience.clone(),
            cache_ttl_secs: self.jwt_cache_ttl_secs,
            max_cached_tokens_per_shard: 256,
        }
    }

    #[must_use]
    pub fn to_bootstrap_options(&self) -> BootstrapOptions {
        BootstrapOptions {
            term_id: self.term_id,
            term_code: self.term_code.clone(),
            configured_role: self.node_role,
            rejoin_as_standby_on_recovery: self.rejoin_as_standby_on_recovery,
            replay_batch_size: self.replay_batch_size,
            replay_throttle: Duration::from_millis(self.replay_throttle_ms),
        }
    }

    #[must_use]
    pub fn to_runtime_options(&self) -> EngineRuntimeOptions {
        EngineRuntimeOptions {
            max_in_flight_kafka_publishes: self.max_in_flight_kafka_publishes,
            idempotency_ttl: Duration::from_secs(self.idempotency_cache_ttl_secs),
            idempotency_max_entries: self.idempotency_cache_max_entries,
            idempotency_max_per_student: 16,
            event_index_ttl: Duration::from_secs(self.event_index_ttl_secs),
            dedup_retention: Duration::from_secs(86_400),
            status_pg_lookup_concurrency: self.status_pg_lookup_concurrency,
            status_negative_cache_ttl: Duration::from_secs(self.status_negative_cache_ttl_secs),
            status_negative_cache_max_entries: 65_536,
            drain_timeout: Duration::from_millis(self.drain_timeout_ms),
            promote_catchup_timeout: Duration::from_millis(self.promote_catchup_timeout_ms),
        }
    }

    #[must_use]
    pub fn to_rate_limit_config(&self) -> EngineRateLimitConfig {
        EngineRateLimitConfig {
            enabled: self.rate_limit_enabled,
            write_capacity: self.rate_limit_write_capacity,
            write_refill_milli_per_sec: self.rate_limit_write_refill_milli_per_sec,
            read_capacity: self.rate_limit_read_capacity,
            read_refill_milli_per_sec: self.rate_limit_read_refill_milli_per_sec,
            idle_ttl: Duration::from_secs(self.rate_limit_idle_ttl_secs),
            max_entries: self.rate_limit_max_entries,
        }
    }

    #[must_use]
    pub fn to_cors_config(&self) -> CorsConfig {
        CorsConfig {
            enabled: self.cors_enabled,
            allowed_origins: self.cors_allowed_origins.clone(),
            allowed_methods: self.cors_allowed_methods.clone(),
            allowed_headers: self.cors_allowed_headers.clone(),
            exposed_headers: self.cors_exposed_headers.clone(),
            allow_credentials: self.cors_allow_credentials,
            max_age_secs: self.cors_max_age_secs,
        }
    }
}

fn parse_csv_or(raw: Option<String>, default: Vec<String>) -> Vec<String> {
    match raw {
        None => default,
        Some(v) => v
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
            .collect(),
    }
}

fn parse_u64_range(
    raw: Option<String>,
    key: &'static str,
    default: u64,
    min: u64,
    max: u64,
) -> Result<u64, ConfigError> {
    let val = parse_u64_or(raw, key, default)?;
    if val < min || val > max {
        return Err(ConfigError::InvalidValue {
            key,
            reason: format!("must be in {min}..={max}"),
        });
    }
    Ok(val)
}

fn parse_bool_or(
    raw: Option<String>,
    key: &'static str,
    default: bool,
) -> Result<bool, ConfigError> {
    match raw {
        None => Ok(default),
        Some(v) => match v.to_ascii_lowercase().as_str() {
            "true" | "1" | "yes" => Ok(true),
            "false" | "0" | "no" => Ok(false),
            _ => Err(ConfigError::InvalidValue {
                key,
                reason: format!("expected boolean, got {v}"),
            }),
        },
    }
}

fn parse_u64_or(raw: Option<String>, key: &'static str, default: u64) -> Result<u64, ConfigError> {
    match raw {
        None => Ok(default),
        Some(v) => v.parse::<u64>().map_err(|e| ConfigError::InvalidValue {
            key,
            reason: e.to_string(),
        }),
    }
}

fn parse_i64_or(raw: Option<String>, key: &'static str, default: i64) -> Result<i64, ConfigError> {
    match raw {
        None => Ok(default),
        Some(v) => v.parse::<i64>().map_err(|e| ConfigError::InvalidValue {
            key,
            reason: e.to_string(),
        }),
    }
}

fn parse_u64_min(
    raw: Option<String>,
    key: &'static str,
    default: u64,
    min: u64,
) -> Result<u64, ConfigError> {
    let val = parse_u64_or(raw, key, default)?;
    if val < min {
        return Err(ConfigError::InvalidValue {
            key,
            reason: format!("must be >= {min}"),
        });
    }
    Ok(val)
}

fn parse_u32_min(
    raw: Option<String>,
    key: &'static str,
    default: u32,
    min: u32,
) -> Result<u32, ConfigError> {
    let val = match raw {
        None => default,
        Some(v) => v.parse::<u32>().map_err(|e| ConfigError::InvalidValue {
            key,
            reason: e.to_string(),
        })?,
    };
    if val < min {
        return Err(ConfigError::InvalidValue {
            key,
            reason: format!("must be >= {min}"),
        });
    }
    Ok(val)
}

fn parse_rate_milli_or(
    raw: Option<String>,
    key: &'static str,
    default_milli: u64,
) -> Result<u64, ConfigError> {
    match raw {
        None => Ok(default_milli),
        Some(v) => {
            let parsed = v.parse::<f64>().map_err(|e| ConfigError::InvalidValue {
                key,
                reason: e.to_string(),
            })?;
            if !parsed.is_finite() || parsed <= 0.0 {
                return Err(ConfigError::InvalidValue {
                    key,
                    reason: "must be finite and > 0".to_owned(),
                });
            }
            let scaled = (parsed * 1000.0).round();
            if !scaled.is_finite() || scaled > (u64::MAX as f64) {
                return Err(ConfigError::InvalidValue {
                    key,
                    reason: "refill rate overflow".to_owned(),
                });
            }
            Ok((scaled as u64).max(1))
        }
    }
}

fn parse_usize_min(
    raw: Option<String>,
    key: &'static str,
    default: usize,
    min: usize,
) -> Result<usize, ConfigError> {
    let val = match raw {
        None => default,
        Some(v) => v.parse::<usize>().map_err(|e| ConfigError::InvalidValue {
            key,
            reason: e.to_string(),
        })?,
    };
    if val < min {
        return Err(ConfigError::InvalidValue {
            key,
            reason: format!("must be >= {min}"),
        });
    }
    Ok(val)
}
