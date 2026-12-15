package com.madlanga.blastradius.registry.controller;

import static com.madlanga.blastradius.registry.Manifests.shop;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.madlanga.blastradius.incident.model.*;
import com.madlanga.blastradius.incident.repository.IncidentRepository;
import com.madlanga.blastradius.lifecycle.service.IncidentLifecycleService;
import com.madlanga.blastradius.registry.model.ServiceCheck;
import com.madlanga.blastradius.registry.repository.ApplicationRepository;
import com.madlanga.blastradius.registry.service.*;
import com.madlanga.blastradius.telemetry.model.HealthState;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.json.JsonMapper;

class ApplicationControllerTest {
    private final ApplicationRepository repository = mock(ApplicationRepository.class);
    private final HealthCheckService checks = mock(HealthCheckService.class);
    private final IncidentRepository incidents = mock(IncidentRepository.class);
    private final IncidentLifecycleService lifecycle = mock(IncidentLifecycleService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new ApplicationController(
            new ApplicationRegistry(repository, "engine-app"), checks, incidents, lifecycle)).build();
    private final String json = JsonMapper.builder().build().writeValueAsString(shop());

    @Test void listsAppsWithTheirLatestChecks() throws Exception {
        when(repository.findAll()).thenReturn(List.of(shop()));
        when(checks.latest(any())).thenReturn(List.of(new ServiceCheck("api", HealthState.UP, Instant.parse("2026-12-15T10:00:00Z"), 12L, 200, "It is answering.")));
        mvc.perform(get("/api/v1/applications")).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].metadata.id").value("shop"))
                .andExpect(jsonPath("$[0].services[1].dependsOn[0]").value("db"))
                .andExpect(jsonPath("$[0].services[3].healthUrl").doesNotExist())
                .andExpect(jsonPath("$[0].checks[0].state").value("UP"))
                .andExpect(jsonPath("$[0].checks[0].checkedAt").value("2026-12-15T10:00:00Z"));
    }
    @Test void onboardsAnApp() throws Exception {
        when(repository.insert(shop())).thenReturn(true);
        mvc.perform(post("/api/v1/applications").contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.metadata.id").value("shop"));
    }
    @Test void explainsRefusals() throws Exception {
        mvc.perform(post("/api/v1/applications").contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("APPLICATION_EXISTS"));
        mvc.perform(post("/api/v1/applications").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_APPLICATION"));
    }
    @Test void removingAnAppClosesItsOpenProblems() throws Exception {
        UUID id = UUID.randomUUID(); Instant at = Instant.now();
        when(repository.delete("shop")).thenReturn(true);
        when(incidents.find("shop", null, "ACTIVE", null, null)).thenReturn(List.of(new PersistedIncident(id, "shop", "development",
                PersistedIncident.Status.ACTIVE, at, null, "api", OriginAssessment.Confidence.HIGH, IncidentSeverity.Level.HIGH, 40, at, at, "{}", at, at)));
        mvc.perform(delete("/api/v1/applications/shop")).andExpect(status().isNoContent());
        verify(lifecycle).resolve(id, null);
        mvc.perform(delete("/api/v1/applications/ghost")).andExpect(status().isNotFound());
    }
}
