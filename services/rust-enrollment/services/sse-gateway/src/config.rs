use crate::core::{JitterPolicy, OidcVerifierConfig, SseHubConfig, SseRateLimitConfig};
use crate::http::cors::CorsConfig;
use std::net::SocketAddr;
use std::time::Duration;
use thiserror::Error;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum ConfigError {
    #[error("missing required environment variable: {0}")]
    MissingEnv(&'static str),
    #[error("invalid value for {key}: {reason}")]
    InvalidValue { key: &'static str, reason: String },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SseConfig {
    pub bind_addr: SocketAddr,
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
    pub heartbeat_interval_secs: u64,
    pub retry_min_ms: u64,
    pub retry_max_ms: u64,
    pub max_conn_age_min_secs: u64,
    pub max_conn_age_max_secs: u64,
    pub term_channel_capacity: usize,
    pub student_channel_capacity: usize,
    pub control_channel_capacity: usize,
    pub max_connections: usize,
    pub redis_reconnect_backoff_ms: u64,
    pub rate_limit_enabled: bool,
    pub rate_limit_connect_capacity: u32,
    pub rate_limit_connect_refill_milli_per_sec: u64,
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

impl SseConfig {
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

        let bind_raw = non_empty("BIND_ADDR").unwrap_or_else(|| "0.0.0.0:8083".to_owned());
        let bind_addr = bind_raw
            .parse::<SocketAddr>()
            .map_err(|e| ConfigError::InvalidValue {
                key: "BIND_ADDR",
                reason: e.to_string(),
            })?;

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

        let jwt_cache_ttl_secs = parse_u64_range(
            non_empty("JWT_CACHE_TTL_SECS"),
            "JWT_CACHE_TTL_SECS",
            30,
            0,
            3600,
        )?;
        let jwks_refresh_interval_secs = parse_u64_range(
            non_empty("JWKS_REFRESH_INTERVAL_SECS"),
            "JWKS_REFRESH_INTERVAL_SECS",
            300,
            1,
            86_400,
        )?;
        let coalesce_window_ms = parse_u64_range(
            non_empty("SSE_COALESCE_WINDOW_MS"),
            "SSE_COALESCE_WINDOW_MS",
            150,
            0,
            5000,
        )?;
        let heartbeat_interval_secs = parse_u64_range(
            non_empty("SSE_HEARTBEAT_INTERVAL_SECS"),
            "SSE_HEARTBEAT_INTERVAL_SECS",
            15,
            1,
            300,
        )?;
        let retry_min_ms = parse_u64_range(
            non_empty("SSE_RETRY_MIN_MS"),
            "SSE_RETRY_MIN_MS",
            2000,
            100,
            120_000,
        )?;
        let retry_max_ms = parse_u64_range(
            non_empty("SSE_RETRY_MAX_MS"),
            "SSE_RETRY_MAX_MS",
            12_000,
            100,
            120_000,
        )?;
        if retry_max_ms < retry_min_ms {
            return Err(ConfigError::InvalidValue {
                key: "SSE_RETRY_MAX_MS",
                reason: format!("must be >= SSE_RETRY_MIN_MS ({retry_min_ms})"),
            });
        }

        let max_conn_age_min_secs = parse_u64_range(
            non_empty("SSE_MAX_CONN_AGE_MIN_SECS"),
            "SSE_MAX_CONN_AGE_MIN_SECS",
            2700,
            1,
            86_400,
        )?;
        let max_conn_age_max_secs = parse_u64_range(
            non_empty("SSE_MAX_CONN_AGE_MAX_SECS"),
            "SSE_MAX_CONN_AGE_MAX_SECS",
            3300,
            1,
            86_400,
        )?;
        if max_conn_age_max_secs < max_conn_age_min_secs {
            return Err(ConfigError::InvalidValue {
                key: "SSE_MAX_CONN_AGE_MAX_SECS",
                reason: format!("must be >= SSE_MAX_CONN_AGE_MIN_SECS ({max_conn_age_min_secs})"),
            });
        }

        let term_channel_capacity = parse_usize_min(
            non_empty("SSE_TERM_CHANNEL_CAPACITY"),
            "SSE_TERM_CHANNEL_CAPACITY",
            1024,
            16,
        )?;
        let student_channel_capacity = parse_usize_min(
            non_empty("SSE_STUDENT_CHANNEL_CAPACITY"),
            "SSE_STUDENT_CHANNEL_CAPACITY",
            64,
            8,
        )?;
        let control_channel_capacity = parse_usize_min(
            non_empty("SSE_CONTROL_CHANNEL_CAPACITY"),
            "SSE_CONTROL_CHANNEL_CAPACITY",
            64,
            8,
        )?;
        let max_connections = parse_usize_min(
            non_empty("SSE_MAX_CONNECTIONS"),
            "SSE_MAX_CONNECTIONS",
            50_000,
            1,
        )?;
        let redis_reconnect_backoff_ms = parse_u64_range(
            non_empty("REDIS_RECONNECT_BACKOFF_MS"),
            "REDIS_RECONNECT_BACKOFF_MS",
            1000,
            50,
            60_000,
        )?;
        let rate_limit_enabled =
            parse_bool_or(non_empty("RATE_LIMIT_ENABLED"), "RATE_LIMIT_ENABLED", true)?;
        let rate_limit_connect_capacity = parse_u32_min(
            non_empty("RATE_LIMIT_CONNECT_CAPACITY"),
            "RATE_LIMIT_CONNECT_CAPACITY",
            10,
            1,
        )?;
        let rate_limit_connect_refill_milli_per_sec = parse_rate_milli_or(
            non_empty("RATE_LIMIT_CONNECT_REFILL_PER_SEC"),
            "RATE_LIMIT_CONNECT_REFILL_PER_SEC",
            2_000,
        )?;
        let rate_limit_idle_ttl_secs = parse_u64_range(
            non_empty("RATE_LIMIT_IDLE_TTL_SECS"),
            "RATE_LIMIT_IDLE_TTL_SECS",
            600,
            1,
            86_400,
        )?;
        let rate_limit_max_entries = parse_usize_min(
            non_empty("RATE_LIMIT_MAX_ENTRIES"),
            "RATE_LIMIT_MAX_ENTRIES",
            65_536,
            256,
        )?;
        let rate_limit_sweep_interval_secs = parse_u64_range(
            non_empty("RATE_LIMIT_SWEEP_INTERVAL_SECS"),
            "RATE_LIMIT_SWEEP_INTERVAL_SECS",
            60,
            1,
            86_400,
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
            heartbeat_interval_secs,
            retry_min_ms,
            retry_max_ms,
            max_conn_age_min_secs,
            max_conn_age_max_secs,
            term_channel_capacity,
            student_channel_capacity,
            control_channel_capacity,
            max_connections,
            redis_reconnect_backoff_ms,
            rate_limit_enabled,
            rate_limit_connect_capacity,
            rate_limit_connect_refill_milli_per_sec,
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
    pub fn to_hub_config(&self) -> SseHubConfig {
        SseHubConfig {
            coalesce_window: Duration::from_millis(self.coalesce_window_ms),
            coalescer_channel_capacity: 4096,
            heartbeat_interval: Duration::from_secs(self.heartbeat_interval_secs),
            jitter: JitterPolicy {
                retry_min_ms: self.retry_min_ms,
                retry_max_ms: self.retry_max_ms,
                max_age_min_secs: self.max_conn_age_min_secs,
                max_age_max_secs: self.max_conn_age_max_secs,
            },
            term_channel_capacity: self.term_channel_capacity,
            student_channel_capacity: self.student_channel_capacity,
            control_channel_capacity: self.control_channel_capacity,
            max_connections: self.max_connections,
        }
    }

    #[must_use]
    pub fn to_rate_limit_config(&self) -> SseRateLimitConfig {
        SseRateLimitConfig {
            enabled: self.rate_limit_enabled,
            connect_capacity: self.rate_limit_connect_capacity,
            connect_refill_milli_per_sec: self.rate_limit_connect_refill_milli_per_sec,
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
    let val = match raw {
        None => default,
        Some(v) => v.parse::<u64>().map_err(|e| ConfigError::InvalidValue {
            key,
            reason: e.to_string(),
        })?,
    };
    if val < min || val > max {
        return Err(ConfigError::InvalidValue {
            key,
            reason: format!("must be in {min}..={max}"),
        });
    }
    Ok(val)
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
