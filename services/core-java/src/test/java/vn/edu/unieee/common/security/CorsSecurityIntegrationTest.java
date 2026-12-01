package vn.edu.unieee.common.security;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import vn.edu.unieee.catalog.CatalogFacade;
import vn.edu.unieee.catalog.internal.controller.PublicCatalogController;
import vn.edu.unieee.common.exception.GlobalExceptionHandler;

@WebMvcTest(controllers = {AuthMeController.class, PublicCatalogController.class})
@Import({
    SecurityConfig.class,
    CorsConfig.class,
    KeycloakJwtAuthenticationConverter.class,
    GlobalExceptionHandler.class,
})
@ActiveProfiles("test")
class CorsSecurityIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private CatalogFacade catalogFacade;

    @Test
    void preflightFromAllowedOriginSucceedsWithoutJwt() throws Exception {
        mockMvc.perform(options("/api/v1/courses")
                .header(HttpHeaders.ORIGIN, "http://localhost:5173")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "Authorization, Content-Type"))
            .andExpect(status().isOk())
            .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:5173"))
            .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS, containsString("POST")))
            .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_HEADERS, containsString("Authorization")))
            .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_MAX_AGE, "3600"));
    }

    @Test
    void preflightFromDisallowedOriginIsRejectedWithoutAllowOriginHeader() throws Exception {
        mockMvc.perform(options("/api/v1/courses")
                .header(HttpHeaders.ORIGIN, "https://evil.example")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST"))
            .andExpect(status().isForbidden())
            .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
    }

    @Test
    void actualPublicRequestFromAllowedOriginIncludesCorsHeaders() throws Exception {
        mockMvc.perform(get("/api/v1/public/courses")
                .header(HttpHeaders.ORIGIN, "https://localhost:8443"))
            .andExpect(status().isOk())
            .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "https://localhost:8443"))
            .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_EXPOSE_HEADERS, containsString("X-RateLimit-Limit")))
            .andExpect(header().string(HttpHeaders.VARY, containsString("Origin")));
    }

    @Test
    void unauthenticatedApiRequestFromAllowedOriginStillIncludesCorsHeadersOn401() throws Exception {
        mockMvc.perform(get("/api/v1/auth/me")
                .header(HttpHeaders.ORIGIN, "http://localhost:8080"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.errorCode").value("UNAUTHORIZED"))
            .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:8080"));
    }
}
