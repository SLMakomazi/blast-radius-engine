package com.madlanga.blastradius.registry.model;

import com.madlanga.blastradius.telemetry.model.HealthState;
import java.time.Instant;

/** The latest answer from one service's health address. The message never contains the response body. */
public record ServiceCheck(String serviceId, HealthState state, Instant checkedAt, Long latencyMs,
        Integer httpStatus, String message) {}
