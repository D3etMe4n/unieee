use axum::http::{header::HeaderName, HeaderValue, Method};
use std::time::Duration;
use tower_http::cors::{AllowHeaders, AllowMethods, AllowOrigin, CorsLayer, ExposeHeaders};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CorsConfig {
    pub enabled: bool,
    pub allowed_origins: Vec<String>,
    pub allowed_methods: Vec<String>,
    pub allowed_headers: Vec<String>,
    pub exposed_headers: Vec<String>,
    pub allow_credentials: bool,
    pub max_age_secs: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CorsConfigError {
    pub key: &'static str,
    pub reason: String,
}

impl std::fmt::Display for CorsConfigError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "invalid {}: {}", self.key, self.reason)
    }
}

impl std::error::Error for CorsConfigError {}

impl Default for CorsConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            allowed_origins: vec![
                "https://localhost:8443".to_owned(),
                "http://localhost:8080".to_owned(),
                "http://localhost:5173".to_owned(),
            ],
            allowed_methods: vec!["GET".to_owned(), "POST".to_owned(), "OPTIONS".to_owned()],
            allowed_headers: vec![
                "Authorization".to_owned(),
                "Content-Type".to_owned(),
                "Accept".to_owned(),
                "Idempotency-Key".to_owned(),
                "Cache-Control".to_owned(),
                "X-Turnstile-Token".to_owned(),
                "X-PoW-Solution".to_owned(),
                "X-Requested-With".to_owned(),
            ],
            exposed_headers: vec![
                "X-RateLimit-Limit".to_owned(),
                "X-RateLimit-Remaining".to_owned(),
                "Retry-After".to_owned(),
                "X-Cache-Status".to_owned(),
            ],
            allow_credentials: false,
            max_age_secs: 3600,
        }
    }
}

impl CorsConfig {
    pub fn build_layer(&self) -> Result<Option<CorsLayer>, CorsConfigError> {
        if !self.enabled {
            return Ok(None);
        }
        if self.max_age_secs > 86_400 {
            return Err(CorsConfigError {
                key: "CORS_MAX_AGE_SECS",
                reason: "must be in 0..=86400".to_owned(),
            });
        }

        let origins = sanitize(&self.allowed_origins);
        let methods = sanitize(&self.allowed_methods);
        let headers = sanitize(&self.allowed_headers);
        let exposed = sanitize(&self.exposed_headers);

        if self.allow_credentials {
            reject_wildcard_with_credentials(&origins, "CORS_ALLOWED_ORIGINS")?;
            reject_wildcard_with_credentials(&methods, "CORS_ALLOWED_METHODS")?;
            reject_wildcard_with_credentials(&headers, "CORS_ALLOWED_HEADERS")?;
            reject_wildcard_with_credentials(&exposed, "CORS_EXPOSED_HEADERS")?;
        }

        let allow_origin = build_allow_origin(&origins)?;
        let allow_methods = build_allow_methods(&methods)?;
        let allow_headers = build_allow_headers(&headers)?;
        let expose_headers = build_expose_headers(&exposed)?;

        let layer = CorsLayer::new()
            .allow_origin(allow_origin)
            .allow_methods(allow_methods)
            .allow_headers(allow_headers)
            .expose_headers(expose_headers)
            .allow_credentials(self.allow_credentials)
            .max_age(Duration::from_secs(self.max_age_secs));

        Ok(Some(layer))
    }
}

fn sanitize(values: &[String]) -> Vec<String> {
    values
        .iter()
        .map(|v| v.trim())
        .filter(|v| !v.is_empty())
        .map(ToOwned::to_owned)
        .collect()
}

fn reject_wildcard_with_credentials(
    values: &[String],
    key: &'static str,
) -> Result<(), CorsConfigError> {
    if values.iter().any(|v| v == "*") {
        return Err(CorsConfigError {
            key,
            reason: "allow-credentials=true cannot be combined with wildcard '*'".to_owned(),
        });
    }
    Ok(())
}

fn build_allow_origin(origins: &[String]) -> Result<AllowOrigin, CorsConfigError> {
    if origins.iter().any(|v| v == "*") {
        if origins.len() > 1 {
            return Err(CorsConfigError {
                key: "CORS_ALLOWED_ORIGINS",
                reason: "wildcard '*' cannot be combined with explicit origins".to_owned(),
            });
        }
        return Ok(AllowOrigin::any());
    }

    let mut parsed = Vec::with_capacity(origins.len());
    for origin in origins {
        let host = origin
            .strip_prefix("https://")
            .or_else(|| origin.strip_prefix("http://"));
        if host.is_none_or(str::is_empty)
            || origin.ends_with('/')
            || origin.chars().any(char::is_whitespace)
        {
            return Err(CorsConfigError {
                key: "CORS_ALLOWED_ORIGINS",
                reason: format!(
                    "origin '{origin}' must start with http:// or https:// without trailing slash"
                ),
            });
        }
        let header_value = HeaderValue::from_str(origin).map_err(|e| CorsConfigError {
            key: "CORS_ALLOWED_ORIGINS",
            reason: format!("invalid origin '{origin}': {e}"),
        })?;
        parsed.push(header_value);
    }
    Ok(AllowOrigin::list(parsed))
}

fn build_allow_methods(methods: &[String]) -> Result<AllowMethods, CorsConfigError> {
    if methods.iter().any(|v| v == "*") {
        if methods.len() > 1 {
            return Err(CorsConfigError {
                key: "CORS_ALLOWED_METHODS",
                reason: "wildcard '*' cannot be combined with explicit methods".to_owned(),
            });
        }
        return Ok(AllowMethods::any());
    }

    let mut parsed = Vec::with_capacity(methods.len());
    for method in methods {
        let m = Method::from_bytes(method.to_ascii_uppercase().as_bytes()).map_err(|e| {
            CorsConfigError {
                key: "CORS_ALLOWED_METHODS",
                reason: format!("invalid HTTP method '{method}': {e}"),
            }
        })?;
        parsed.push(m);
    }
    Ok(AllowMethods::list(parsed))
}

fn build_allow_headers(headers: &[String]) -> Result<AllowHeaders, CorsConfigError> {
    if headers.iter().any(|v| v == "*") {
        if headers.len() > 1 {
            return Err(CorsConfigError {
                key: "CORS_ALLOWED_HEADERS",
                reason: "wildcard '*' cannot be combined with explicit headers".to_owned(),
            });
        }
        return Ok(AllowHeaders::any());
    }

    let parsed = parse_header_list(headers, "CORS_ALLOWED_HEADERS")?;
    Ok(AllowHeaders::list(parsed))
}

fn build_expose_headers(headers: &[String]) -> Result<ExposeHeaders, CorsConfigError> {
    if headers.iter().any(|v| v == "*") {
        if headers.len() > 1 {
            return Err(CorsConfigError {
                key: "CORS_EXPOSED_HEADERS",
                reason: "wildcard '*' cannot be combined with explicit headers".to_owned(),
            });
        }
        return Ok(ExposeHeaders::any());
    }

    let parsed = parse_header_list(headers, "CORS_EXPOSED_HEADERS")?;
    Ok(ExposeHeaders::list(parsed))
}

fn parse_header_list(
    headers: &[String],
    key: &'static str,
) -> Result<Vec<HeaderName>, CorsConfigError> {
    let mut parsed = Vec::with_capacity(headers.len());
    for header in headers {
        let name = header.parse::<HeaderName>().map_err(|e| CorsConfigError {
            key,
            reason: format!("invalid header name '{header}': {e}"),
        })?;
        parsed.push(name);
    }
    Ok(parsed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_config_builds_layer() {
        let cfg = CorsConfig::default();
        assert!(cfg.build_layer().unwrap().is_some());
    }

    #[test]
    fn disabled_config_returns_none() {
        let cfg = CorsConfig {
            enabled: false,
            ..CorsConfig::default()
        };
        assert!(cfg.build_layer().unwrap().is_none());
    }

    #[test]
    fn wildcard_without_credentials_builds_layer() {
        let cfg = CorsConfig {
            allowed_origins: vec!["*".to_owned()],
            allowed_methods: vec!["*".to_owned()],
            allowed_headers: vec!["*".to_owned()],
            exposed_headers: vec!["*".to_owned()],
            allow_credentials: false,
            ..CorsConfig::default()
        };
        assert!(cfg.build_layer().unwrap().is_some());
    }

    #[test]
    fn rejects_invalid_configurations() {
        let bad_creds_origin = CorsConfig {
            allow_credentials: true,
            allowed_origins: vec!["*".to_owned()],
            ..CorsConfig::default()
        };
        assert_eq!(
            bad_creds_origin.build_layer().unwrap_err().key,
            "CORS_ALLOWED_ORIGINS"
        );

        let bad_creds_headers = CorsConfig {
            allow_credentials: true,
            allowed_headers: vec!["*".to_owned()],
            ..CorsConfig::default()
        };
        assert_eq!(
            bad_creds_headers.build_layer().unwrap_err().key,
            "CORS_ALLOWED_HEADERS"
        );

        let bad_origin = CorsConfig {
            allowed_origins: vec!["https://localhost:8443/".to_owned()],
            ..CorsConfig::default()
        };
        assert_eq!(
            bad_origin.build_layer().unwrap_err().key,
            "CORS_ALLOWED_ORIGINS"
        );

        let mixed_wildcard = CorsConfig {
            allowed_origins: vec!["*".to_owned(), "https://localhost:8443".to_owned()],
            ..CorsConfig::default()
        };
        assert_eq!(
            mixed_wildcard.build_layer().unwrap_err().key,
            "CORS_ALLOWED_ORIGINS"
        );

        let bad_method = CorsConfig {
            allowed_methods: vec!["BAD METHOD".to_owned()],
            ..CorsConfig::default()
        };
        assert_eq!(
            bad_method.build_layer().unwrap_err().key,
            "CORS_ALLOWED_METHODS"
        );

        let bad_header = CorsConfig {
            allowed_headers: vec!["bad header".to_owned()],
            ..CorsConfig::default()
        };
        assert_eq!(
            bad_header.build_layer().unwrap_err().key,
            "CORS_ALLOWED_HEADERS"
        );

        let bad_max_age = CorsConfig {
            max_age_secs: 90_000,
            ..CorsConfig::default()
        };
        assert_eq!(
            bad_max_age.build_layer().unwrap_err().key,
            "CORS_MAX_AGE_SECS"
        );
    }
}
