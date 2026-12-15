package com.madlanga.blastradius.registry.service;

import com.madlanga.blastradius.registry.model.ApplicationManifest;
import com.madlanga.blastradius.registry.model.ServiceCheck;
import com.madlanga.blastradius.telemetry.model.CoverageStatus;
import com.madlanga.blastradius.telemetry.model.EvidenceFamily;
import com.madlanga.blastradius.telemetry.model.EvidenceProvenance;
import com.madlanga.blastradius.telemetry.model.HealthEvidence;
import com.madlanga.blastradius.telemetry.model.HealthState;
import com.madlanga.blastradius.telemetry.model.TelemetryBundle;
import com.madlanga.blastradius.telemetry.model.TelemetryCoverage;
import com.madlanga.blastradius.telemetry.model.TelemetryQuery;
import com.madlanga.blastradius.telemetry.provider.LocalTelemetryProvider;
import com.madlanga.blastradius.telemetry.provider.TelemetryProvider;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

/** Answers for onboarded applications from their health checks; everything else goes to the configured provider. */
@Component
@Primary
public class RegistryTelemetryProvider implements TelemetryProvider {
    private final ApplicationRegistry registry;
    private final HealthCheckService checks;
    private final LocalTelemetryProvider configured;

    public RegistryTelemetryProvider(ApplicationRegistry registry, HealthCheckService checks, LocalTelemetryProvider configured) {
        this.registry = registry;
        this.checks = checks;
        this.configured = configured;
    }

    @Override
    public TelemetryBundle getTelemetry(TelemetryQuery query) {
        return registry.find(query.getApplicationId(), query.getEnvironment())
                .map(this::fromChecks).orElseGet(() -> configured.getTelemetry(query));
    }

    private TelemetryBundle fromChecks(ApplicationManifest app) {
        List<HealthEvidence> evidence = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        for (ServiceCheck check : checks.latest(app)) {
            // An inconclusive check is a gap in coverage, not a symptom.
            if (check.state() == HealthState.UNKNOWN) {
                warnings.add("Health: " + check.serviceId() + " could not be checked. " + check.message());
                continue;
            }
            evidence.add(HealthEvidence.builder().id("health-" + UUID.randomUUID()).timestamp(check.checkedAt())
                    .service(check.serviceId()).environment(app.environment())
                    .endpoint(HealthEvidence.SERVICE_AVAILABILITY).state(check.state())
                    .httpStatus(check.httpStatus()).latencyMs(check.latencyMs())
                    .provenance(EvidenceProvenance.of(EvidenceFamily.HEALTH, "onboarded-health-check",
                            check.checkedAt(), HealthEvidence.SERVICE_AVAILABILITY))
                    .build());
        }
        CoverageStatus health = evidence.isEmpty() ? CoverageStatus.UNAVAILABLE
                : evidence.size() < app.services().size() ? CoverageStatus.PARTIAL : CoverageStatus.AVAILABLE;
        return TelemetryBundle.builder().health(evidence).warnings(warnings)
                .coverage(TelemetryCoverage.builder().health(health).logs(CoverageStatus.NOT_SUPPORTED)
                        .metrics(CoverageStatus.NOT_SUPPORTED).traces(CoverageStatus.NOT_SUPPORTED).build())
                .build();
    }
}
