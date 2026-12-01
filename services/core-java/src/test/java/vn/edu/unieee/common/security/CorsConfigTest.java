package vn.edu.unieee.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;

class CorsConfigTest {

    private final CorsConfig corsConfig = new CorsConfig();

    @Test
    void disabledCorsReturnsEmptyConfigurationSource() {
        CorsProperties properties = new CorsProperties();
        properties.setEnabled(false);

        CorsConfigurationSource source = corsConfig.corsConfigurationSource(properties);

        assertThat(source.getCorsConfiguration(new MockHttpServletRequest("GET", "/api/v1/public/courses"))).isNull();
    }

    @Test
    void allowCredentialsWithWildcardOriginThrowsIllegalArgumentException() {
        CorsProperties properties = new CorsProperties();
        properties.setAllowCredentials(true);
        properties.setAllowedOrigins(List.of("*"));

        assertThatThrownBy(() -> corsConfig.corsConfigurationSource(properties))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("allow-credentials=true");
    }

    @Test
    void negativeMaxAgeThrowsIllegalArgumentException() {
        CorsProperties properties = new CorsProperties();
        properties.setMaxAge(Duration.ofSeconds(-1));

        assertThatThrownBy(() -> corsConfig.corsConfigurationSource(properties))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("max-age");
    }

    @Test
    void validConfigTrimsAndRegistersOnlyOnApiPaths() {
        CorsProperties properties = new CorsProperties();
        properties.setAllowedOrigins(Arrays.asList("  https://portal.example.edu.vn  ", "", "   ", null));
        properties.setAllowedMethods(List.of(" GET ", "POST"));
        properties.setAllowedHeaders(List.of(" Authorization ", " "));
        properties.setExposedHeaders(null);
        properties.setAllowCredentials(false);
        properties.setMaxAge(Duration.ofMinutes(30));

        CorsConfigurationSource source = corsConfig.corsConfigurationSource(properties);

        CorsConfiguration apiConfig = source.getCorsConfiguration(new MockHttpServletRequest("GET", "/api/v1/sections"));
        assertThat(apiConfig).isNotNull();
        assertThat(apiConfig.getAllowedOrigins()).containsExactly("https://portal.example.edu.vn");
        assertThat(apiConfig.getAllowedMethods()).containsExactly("GET", "POST");
        assertThat(apiConfig.getAllowedHeaders()).containsExactly("Authorization");
        assertThat(apiConfig.getExposedHeaders()).isEmpty();
        assertThat(apiConfig.getAllowCredentials()).isFalse();
        assertThat(apiConfig.getMaxAge()).isEqualTo(1800L);

        assertThat(source.getCorsConfiguration(new MockHttpServletRequest("GET", "/actuator/health"))).isNull();
    }

    @Test
    void wildcardOriginWithoutCredentialsIsAllowedAndNullMaxAgeLeavesDefaultUnset() {
        CorsProperties properties = new CorsProperties();
        properties.setAllowedOrigins(List.of("*"));
        properties.setAllowCredentials(false);
        properties.setMaxAge(null);

        CorsConfigurationSource source = corsConfig.corsConfigurationSource(properties);
        CorsConfiguration apiConfig = source.getCorsConfiguration(new MockHttpServletRequest("GET", "/api/v1/public/courses"));

        assertThat(apiConfig).isNotNull();
        assertThat(apiConfig.getAllowedOrigins()).containsExactly("*");
        assertThat(apiConfig.getAllowCredentials()).isFalse();
        assertThat(apiConfig.getMaxAge()).isNull();
    }
}
