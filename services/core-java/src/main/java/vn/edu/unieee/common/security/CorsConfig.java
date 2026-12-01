package vn.edu.unieee.common.security;

import java.util.List;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@EnableConfigurationProperties(CorsProperties.class)
public class CorsConfig {

    @Bean("corsConfigurationSource")
    public CorsConfigurationSource corsConfigurationSource(CorsProperties properties) {
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        if (!properties.isEnabled()) {
            return source;
        }

        List<String> origins = sanitize(properties.getAllowedOrigins());
        List<String> methods = sanitize(properties.getAllowedMethods());
        List<String> headers = sanitize(properties.getAllowedHeaders());
        List<String> exposed = sanitize(properties.getExposedHeaders());

        if (properties.isAllowCredentials() && origins.contains("*")) {
            throw new IllegalArgumentException(
                "CORS allow-credentials=true cannot be combined with wildcard '*' in allowed-origins"
            );
        }
        if (properties.getMaxAge() != null && properties.getMaxAge().isNegative()) {
            throw new IllegalArgumentException("CORS max-age must not be negative");
        }

        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(origins);
        config.setAllowedMethods(methods);
        config.setAllowedHeaders(headers);
        config.setExposedHeaders(exposed);
        config.setAllowCredentials(properties.isAllowCredentials());
        if (properties.getMaxAge() != null) {
            config.setMaxAge(properties.getMaxAge());
        }

        source.registerCorsConfiguration("/api/**", config);
        return source;
    }

    private static List<String> sanitize(List<String> raw) {
        if (raw == null) {
            return List.of();
        }
        return raw.stream()
            .filter(entry -> entry != null && !entry.isBlank())
            .map(String::trim)
            .toList();
    }
}
