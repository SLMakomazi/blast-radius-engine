package com.madlanga.blastradius.registry.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "blast-radius.registry.checks-enabled", havingValue = "true", matchIfMissing = true)
public class HealthCheckScheduler {
    private static final Logger log = LoggerFactory.getLogger(HealthCheckScheduler.class);
    private final HealthCheckService checks;

    public HealthCheckScheduler(HealthCheckService checks) { this.checks = checks; }

    @Scheduled(fixedDelayString = "${blast-radius.registry.check-interval:10s}", initialDelayString = "2s")
    public void run() {
        try { checks.checkAll(); }
        catch (RuntimeException e) { log.warn("Health checks could not run ({})", e.getClass().getSimpleName()); }
    }
}
