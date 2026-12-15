package com.madlanga.blastradius.registry.service;

import com.madlanga.blastradius.registry.model.ApplicationManifest;
import com.madlanga.blastradius.registry.model.ServiceCheck;
import com.madlanga.blastradius.telemetry.model.HealthState;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Checks every onboarded address side by side and remembers the latest answer.
 * A service counts as DOWN only after two failed checks in a row, so one lost request never raises an alarm.
 */
@Service
public class HealthCheckService {
    static final int FAILURES_TO_CONFIRM = 2;

    private record Key(String applicationId, String environment, ApplicationManifest.Service service) {}
    private record Tracked(ServiceCheck check, int failures) {}

    private final ApplicationRegistry registry;
    private final HealthAddressProbe probe;
    private final Duration roundLimit;
    private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
    private volatile Map<Key, Tracked> latest = Map.of();

    public HealthCheckService(ApplicationRegistry registry, HealthAddressProbe probe,
            @Value("${blast-radius.registry.check-timeout:5s}") Duration timeout) {
        this.registry = registry;
        this.probe = probe;
        this.roundLimit = timeout.plusSeconds(1);
    }

    public synchronized void checkAll() {
        List<Key> keys = new ArrayList<>();
        for (var app : registry.list()) for (var service : app.services())
            if (service.hasHealthUrl()) keys.add(new Key(app.id(), app.environment(), service));

        Instant start = Instant.now();
        List<Future<ServiceCheck>> answers;
        try {
            answers = executor.invokeAll(keys.stream().<java.util.concurrent.Callable<ServiceCheck>>map(k -> () -> probe.check(k.service())).toList(),
                    roundLimit.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return;
        }
        Map<Key, Tracked> next = new HashMap<>();
        for (int i = 0; i < keys.size(); i++) {
            Key key = keys.get(i);
            ServiceCheck check;
            try { check = answers.get(i).get(); }
            catch (CancellationException e) { check = probe.noAnswer(key.service(), start, "It did not answer in time."); }
            catch (ExecutionException e) { continue; }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); return; }
            next.put(key, track(latest.get(key), check));
        }
        latest = Map.copyOf(next);
    }

    private static Tracked track(Tracked before, ServiceCheck check) {
        if (check.state() != HealthState.DOWN) return new Tracked(check, 0);
        int failures = before == null ? 1 : before.failures() + 1;
        if (failures >= FAILURES_TO_CONFIRM) return new Tracked(check, failures);
        return new Tracked(new ServiceCheck(check.serviceId(), HealthState.UNKNOWN, check.checkedAt(), check.latencyMs(),
                check.httpStatus(), check.message() + " Checking again to be sure."), failures);
    }

    /** Latest check per service. Services without an address, or not checked yet, are absent. */
    public List<ServiceCheck> latest(ApplicationManifest app) {
        Map<Key, Tracked> snapshot = latest;
        return app.services().stream().map(s -> snapshot.get(new Key(app.id(), app.environment(), s)))
                .filter(Objects::nonNull).map(Tracked::check).toList();
    }

    @PreDestroy void stop() { executor.shutdownNow(); }
}
