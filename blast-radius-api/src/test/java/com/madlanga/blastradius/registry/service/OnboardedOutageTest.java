package com.madlanga.blastradius.registry.service;

import static com.madlanga.blastradius.registry.Manifests.shop;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.madlanga.blastradius.incident.model.ComponentImpact;
import com.madlanga.blastradius.incident.model.EvidenceSignal;
import com.madlanga.blastradius.incident.model.IncidentAnalysis;
import com.madlanga.blastradius.incident.service.IncidentAnalysisService;
import com.madlanga.blastradius.registry.model.ApplicationManifest;
import com.madlanga.blastradius.registry.model.ServiceCheck;
import com.madlanga.blastradius.telemetry.model.*;
import com.madlanga.blastradius.telemetry.provider.LocalTelemetryProvider;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** From a health answer to an incident analysis, with only the network call replaced. */
class OnboardedOutageTest {
    private final ApplicationRegistry registry = mock(ApplicationRegistry.class);
    private final HealthAddressProbe probe = mock(HealthAddressProbe.class);
    private final LocalTelemetryProvider configured = mock(LocalTelemetryProvider.class);
    private final HealthCheckService checks = new HealthCheckService(registry, probe, Duration.ofSeconds(1));
    private final IncidentAnalysisService engine = new IncidentAnalysisService(
            new RegistryTelemetryProvider(registry, checks, configured), (id, env) -> ApplicationRegistry.topologyOf(shop()));
    private final Map<String, HealthState> answers = new HashMap<>(Map.of("web", HealthState.UP, "api", HealthState.UP, "db", HealthState.UP));

    @BeforeEach void setUp() {
        when(registry.list()).thenReturn(List.of(shop()));
        when(registry.find("shop", "development")).thenReturn(Optional.of(shop()));
        when(probe.check(any())).thenAnswer(call -> {
            String id = ((ApplicationManifest.Service) call.getArgument(0)).id();
            return new ServiceCheck(id, answers.get(id), Instant.now(), 5L, 200, "Answer.");
        });
    }
    private IncidentAnalysis analyze(String hint) {
        Instant now = Instant.now();
        return engine.analyze("shop", "development", now.minusSeconds(20), now, hint);
    }
    private Map<String, ComponentImpact.State> states(IncidentAnalysis analysis) {
        return analysis.impacts().stream().collect(Collectors.toMap(ComponentImpact::component, ComponentImpact::state));
    }
    private void nothingWrong() {
        assertThatThrownBy(() -> analyze(null)).isInstanceOf(IllegalStateException.class).hasMessageStartingWith("No failure evidence found");
    }

    @Test void aHealthyAppHasNoFailureEvidence() {
        checks.checkAll(); checks.checkAll();
        nothingWrong();
        assertThat(checks.latest(shop())).extracting(ServiceCheck::serviceId).containsExactly("web", "api", "db");
        verify(configured, never()).getTelemetry(any());
    }
    @Test void oneFailedCheckIsNotAnOutageButTwoInARowAre() {
        answers.put("api", HealthState.DOWN);
        checks.checkAll();
        nothingWrong();
        assertThat(checks.latest(shop()).get(1).state()).isEqualTo(HealthState.UNKNOWN);
        assertThat(checks.latest(shop()).get(1).message()).contains("Checking again");
        checks.checkAll();
        var analysis = analyze(null);
        assertThat(analysis.origin().component()).isEqualTo("api");
        assertThat(analysis.origin().evidence()).anyMatch(EvidenceSignal::confirmsUnavailable);
        assertThat(states(analysis)).containsOnly(entry("api", ComponentImpact.State.ORIGIN), entry("web", ComponentImpact.State.THEORETICAL_ONLY));
    }
    @Test void aGoodAnswerInBetweenStartsTheCountAgain() {
        answers.put("api", HealthState.DOWN); checks.checkAll();
        answers.put("api", HealthState.UP); checks.checkAll();
        answers.put("api", HealthState.DOWN); checks.checkAll();
        nothingWrong();
    }
    @Test void aDatabaseOutageIsTheOriginAndTheApiIsAffected() {
        answers.put("db", HealthState.DOWN); answers.put("api", HealthState.DOWN);
        checks.checkAll(); checks.checkAll();
        var analysis = analyze(null);
        assertThat(analysis.origin().component()).isEqualTo("db");
        assertThat(states(analysis)).containsOnly(entry("db", ComponentImpact.State.ORIGIN),
                entry("api", ComponentImpact.State.OBSERVED), entry("web", ComponentImpact.State.THEORETICAL_ONLY));
    }
    @Test void anApiOutageIsNotBlamedOnTheDatabaseItHides() {
        answers.put("api", HealthState.DOWN); answers.put("db", HealthState.UNKNOWN);
        checks.checkAll(); checks.checkAll();
        var analysis = analyze(null);
        assertThat(analysis.origin().component()).isEqualTo("api");
        assertThat(states(analysis)).doesNotContainKey("db");
        assertThat(analysis.warnings()).anyMatch(w -> w.contains("db could not be checked"));
    }
    @Test void aRecoveredServiceGivesTheDirectProofThatClosesAnIncident() {
        checks.checkAll();
        assertThat(analyze("api").timeline()).anyMatch(e -> e.component().equals("api") && e.kind() == EvidenceSignal.Kind.AVAILABILITY_AVAILABLE);
    }
    @Test void otherAppsStillUseTheConfiguredProvider() {
        var query = TelemetryQuery.builder().applicationId("other").environment("local").from(Instant.now().minusSeconds(5)).to(Instant.now()).build();
        new RegistryTelemetryProvider(registry, checks, configured).getTelemetry(query);
        verify(configured).getTelemetry(query);
    }
    @Test void aHungCheckDoesNotHoldUpTheRound() {
        doAnswer(call -> { Thread.sleep(30_000); return null; }).when(probe).check(any());
        when(probe.noAnswer(any(), any(), any())).thenAnswer(call ->
                new ServiceCheck(((ApplicationManifest.Service) call.getArgument(0)).id(), HealthState.DOWN, Instant.now(), 1L, null, "Late."));
        assertTimeoutPreemptively(Duration.ofSeconds(6), checks::checkAll);
        assertThat(checks.latest(shop())).hasSize(3);
    }
    private static void assertTimeoutPreemptively(Duration limit, org.junit.jupiter.api.function.Executable work) {
        org.junit.jupiter.api.Assertions.assertTimeoutPreemptively(limit, work);
    }
}
