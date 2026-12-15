package com.madlanga.blastradius.lifecycle.scheduler;

import com.madlanga.blastradius.incident.service.IncidentAnalysisService;
import com.madlanga.blastradius.lifecycle.service.IncidentLifecycleService;
import com.madlanga.blastradius.incident.model.IncidentAnalysis;
import com.madlanga.blastradius.incident.model.EvidenceSignal;
import com.madlanga.blastradius.incident.model.PersistedIncident;
import com.madlanga.blastradius.incident.repository.IncidentRepository;
import com.madlanga.blastradius.registry.service.ApplicationRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Scheduled failure detection and guarded recovery checks.
 *
 * Continuously evaluates a recent telemetry window without waiting for a user
 * request. New failure evidence creates or updates an ACTIVE incident. Existing
 * incidents are resolved only after multiple consecutive fully-covered windows
 * show that the incident origin no longer has failure evidence.
 *
 * AI is deliberately absent from this path. Detection, blast-radius calculation,
 * persistence and recovery confirmation remain deterministic.
 */
@Component
@ConditionalOnProperty(name = "blast-radius.lifecycle.auto-recovery-enabled", havingValue = "true", matchIfMissing = true)
public class IncidentLifecycleScheduler {
    private static final Logger log = LoggerFactory.getLogger(IncidentLifecycleScheduler.class);

    private final IncidentAnalysisService analysisService;
    private final IncidentLifecycleService lifecycleService;
    private final IncidentRepository repository;
    /** The application in the server settings, always evaluated, followed by every onboarded one. */
    private final Scope configured;
    private final Supplier<List<Scope>> onboarded;
    private final Duration lookback;
    private final int healthyWindowsRequired;
    private final Map<UUID, Integer> healthyWindows = new ConcurrentHashMap<>();
    private final Map<UUID, Instant> lastHealthyProbeAt = new ConcurrentHashMap<>();

    private record Scope(String applicationId, String environment) {}

    @Autowired
    public IncidentLifecycleScheduler(
            IncidentAnalysisService analysisService,
            IncidentLifecycleService lifecycleService,
            IncidentRepository repository,
            @Value("${blast-radius.lifecycle.application-id}") String applicationId,
            @Value("${blast-radius.lifecycle.environment:local}") String environment,
            @Value("${blast-radius.lifecycle.recovery-lookback:20s}") Duration lookback,
            @Value("${blast-radius.lifecycle.healthy-windows-required:3}") int healthyWindowsRequired,
            ApplicationRegistry registry) {
        this(analysisService, lifecycleService, repository, new Scope(applicationId, environment), lookback,
                healthyWindowsRequired, () -> registry.list().stream().map(a -> new Scope(a.id(), a.environment())).toList());
    }

    IncidentLifecycleScheduler(IncidentAnalysisService analysisService, IncidentLifecycleService lifecycleService,
            IncidentRepository repository, String applicationId, String environment, Duration lookback,
            int healthyWindowsRequired) {
        this(analysisService, lifecycleService, repository, new Scope(applicationId, environment), lookback,
                healthyWindowsRequired, List::of);
    }

    private IncidentLifecycleScheduler(IncidentAnalysisService analysisService, IncidentLifecycleService lifecycleService,
            IncidentRepository repository, Scope configured, Duration lookback, int healthyWindowsRequired,
            Supplier<List<Scope>> onboarded) {
        this.analysisService = analysisService;
        this.lifecycleService = lifecycleService;
        this.repository = repository;
        this.configured = configured;
        this.onboarded = onboarded;
        this.lookback = lookback;
        this.healthyWindowsRequired = Math.max(2, healthyWindowsRequired);
    }

    @Scheduled(
            fixedDelayString = "${blast-radius.lifecycle.evaluation-interval:10s}",
            initialDelayString = "${blast-radius.lifecycle.initial-delay:10s}")
    public void evaluateLifecycle() {
        evaluate(configured);
        List<Scope> scopes;
        try { scopes = onboarded.get(); }
        catch (RuntimeException e) {
            log.warn("Onboarded applications could not be loaded ({})", e.getClass().getSimpleName());
            return;
        }
        for (Scope scope : scopes) {
            // One application's failure must not stop the others from being evaluated.
            try { evaluate(scope); }
            catch (RuntimeException e) {
                log.warn("Evaluation of {} failed ({})", scope.applicationId(), e.getClass().getSimpleName());
            }
        }
    }

    private void evaluate(Scope scope) {
        Instant to = Instant.now();
        Instant from = to.minus(lookback);

        String detectedOrigin = detectAndPersist(scope, from, to);

        List<PersistedIncident> activeIncidents = repository.findActive(scope.applicationId(), scope.environment());
        for (PersistedIncident incident : activeIncidents) {
            if (incident.originComponent().equals(detectedOrigin)) {
                resetHealthyWindows(incident.id());
                continue;
            }
            evaluateRecovery(scope, incident, from, to);
        }
    }

    /**
     * Proactively analyzes telemetry with no origin hint. This is the detector:
     * a user/API request is not required to create an incident.
     */
    private String detectAndPersist(Scope scope, Instant from, Instant to) {
        try {
            IncidentAnalysis analysis = analysisService.analyze(
                    scope.applicationId(), scope.environment(), from, to, null);

            lifecycleService.persistLifecycle(analysis).ifPresent(incident ->
                    log.info(
                            "Proactive failure detected: incident={} origin={} confidence={} severity={} score={}",
                            incident.id(),
                            incident.originComponent(),
                            incident.originConfidence(),
                            incident.severityLevel(),
                            incident.severityScore()));

            Instant latestDown = analysis.origin().evidence().stream()
                    .filter(EvidenceSignal::confirmsUnavailable)
                    .map(EvidenceSignal::timestamp).max(Instant::compareTo).orElse(null);
            Instant latestUp = analysis.timeline().stream()
                    .filter(e -> e.component().equals(analysis.origin().component())
                            && e.kind() == EvidenceSignal.Kind.AVAILABILITY_AVAILABLE)
                    .map(EvidenceSignal::timestamp).max(Instant::compareTo).orElse(null);
            return latestDown != null && (latestUp == null || !latestUp.isAfter(latestDown))
                    ? analysis.origin().component() : null;
        } catch (IllegalStateException e) {
            if (isNoFailureEvidence(e)) {
                log.debug("Proactive detector found no failure evidence in current telemetry window");
                return null;
            }
            log.warn("Proactive detection unavailable ({}); no incident state changed",
                    e.getClass().getSimpleName());
            return null;
        } catch (RuntimeException e) {
            log.warn("Proactive detection failed ({}); no incident state changed",
                    e.getClass().getSimpleName());
            return null;
        }
    }

    /**
     * Recovery is intentionally stricter than detection. Absence of origin
     * evidence counts as healthy only when all telemetry families are available.
     */
    private void evaluateRecovery(Scope scope, PersistedIncident incident, Instant from, Instant to) {
        try {
            IncidentAnalysis analysis = analysisService.analyze(
                    scope.applicationId(), scope.environment(), from, to, incident.originComponent());

            var collected = lifecycleService.persistLifecycle(analysis);

            // Recovery is decided by fresh direct origin availability, not by
            // unrelated LOG/METRIC/TRACE adapter coverage. A missing telemetry
            // family must not reset consecutive successful direct probes.
            if (!analysis.coverage().isFullyCovered()) {
                log.debug("Recovery evaluation for incident {} has partial telemetry; requiring direct origin UP evidence",
                        incident.id());
            }

            var newestHealthyProbeAt = analysis.timeline().stream()
                    .filter(e -> e.component().equals(incident.originComponent())
                            && e.kind() == EvidenceSignal.Kind.AVAILABILITY_AVAILABLE)
                    .map(EvidenceSignal::timestamp).max(Instant::compareTo);
            if (newestHealthyProbeAt.isEmpty()) {
                resetHealthyWindows(incident.id());
                log.info("Recovery reset for incident {}: no fresh direct UP probe for {}", incident.id(), incident.originComponent());
                return;
            }
            if (collected.isEmpty()) {
                resetHealthyWindows(incident.id());
                log.info("Recovery reset for incident {}: persisted incident is unavailable", incident.id());
                return;
            }
            // Persisted analysisTo can legitimately advance as other telemetry is
            // collected. It is not a direct DOWN observation and must not reset
            // healthy probes. Compare the actual UP/DOWN evidence timestamps below;
            // resolveIfUnchanged still protects against concurrent revisions.
            Instant probeAt = newestHealthyProbeAt.get();
            // An older positive observation must never outweigh a newer, retained
            // direct unavailability probe even if both queries share an end time.
            var saved = collected.get();
            var snapshot = tools.jackson.databind.json.JsonMapper.builder().build().readTree(saved.analysisSnapshot());
            var mostRecentFailure = java.util.stream.StreamSupport.stream(snapshot.path("timeline").spliterator(), false)
                    .filter(e -> saved.originComponent().equals(e.path("component").asText())
                            && "HEALTH".equals(e.path("family").asText())
                            && "AVAILABILITY_UNAVAILABLE".equals(e.path("kind").asText()))
                    .map(e -> Instant.parse(e.path("timestamp").asText()))
                    .max(Instant::compareTo);
            Instant newestWindowFailure = analysis.origin().evidence().stream()
                    .filter(EvidenceSignal::confirmsUnavailable)
                    .map(EvidenceSignal::timestamp).max(Instant::compareTo).orElse(null);
            Instant latestFailure = mostRecentFailure.orElse(null);
            if (newestWindowFailure != null && (latestFailure == null || newestWindowFailure.isAfter(latestFailure)))
                latestFailure = newestWindowFailure;
            if (latestFailure != null && !probeAt.isAfter(latestFailure)) {
                resetHealthyWindows(incident.id());
                log.info("Recovery reset for incident {}: latest direct UP {} is not newer than direct DOWN {}", incident.id(), probeAt, latestFailure);
                return;
            }
            Instant precedingProbe = lastHealthyProbeAt.get(incident.id());
            if (precedingProbe != null && !probeAt.isAfter(precedingProbe)) return;
            lastHealthyProbeAt.put(incident.id(), probeAt);
            confirmHealthyWindow(collected.get(), Instant.now());
        } catch (RuntimeException e) {
            healthyWindows.remove(incident.id());
            log.warn("Recovery evaluation failed for incident {} ({}); leaving incident ACTIVE",
                    incident.id(), e.getClass().getSimpleName());
        }
    }

    private void resetHealthyWindows(UUID incidentId) {
        healthyWindows.remove(incidentId);
        lastHealthyProbeAt.remove(incidentId);
    }

    private void confirmHealthyWindow(PersistedIncident incident, Instant evaluatedAt) {
        int count = healthyWindows.merge(incident.id(), 1, Integer::sum);
        log.info("Recovery evidence for incident {}: healthy window {}/{}",
                incident.id(), count, healthyWindowsRequired);

        if (count >= healthyWindowsRequired) {
            var resolved = lifecycleService.resolveIfUnchanged(incident.id(), incident.updatedAt(), evaluatedAt);
            healthyWindows.remove(incident.id());
            if (resolved.isPresent() && resolved.get().status() == PersistedIncident.Status.RESOLVED) {
                log.info("Incident {} automatically resolved after {} consecutive healthy windows", incident.id(), count);
            } else {
                log.info("Incident {} recovery confirmation rejected due to a newer revision; will re-evaluate", incident.id());
            }
        }
    }

    private boolean isNoFailureEvidence(IllegalStateException e) {
        return e.getMessage() != null && e.getMessage().startsWith("No failure evidence found");
    }
}
