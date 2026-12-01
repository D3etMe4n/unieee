package vn.edu.unieee.common.security;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

@Getter
@Setter
@ConfigurationProperties(prefix = "unieee.cors")
public class CorsProperties {

    private boolean enabled = true;
    private List<String> allowedOrigins = new ArrayList<>(List.of(
        "https://localhost:8443",
        "http://localhost:8080",
        "http://localhost:5173"
    ));
    private List<String> allowedMethods = new ArrayList<>(List.of(
        "GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"
    ));
    private List<String> allowedHeaders = new ArrayList<>(List.of(
        "Authorization",
        "Content-Type",
        "Accept",
        "Idempotency-Key",
        "Last-Event-ID",
        "Cache-Control",
        "X-Turnstile-Token",
        "X-PoW-Solution",
        "X-Requested-With"
    ));
    private List<String> exposedHeaders = new ArrayList<>(List.of(
        "X-RateLimit-Limit",
        "X-RateLimit-Remaining",
        "Retry-After",
        "X-Cache-Status",
        "Location"
    ));
    private boolean allowCredentials = false;
    private Duration maxAge = Duration.ofHours(1);
}
