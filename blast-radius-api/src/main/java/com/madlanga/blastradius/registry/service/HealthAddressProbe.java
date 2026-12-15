package com.madlanga.blastradius.registry.service;

import com.madlanga.blastradius.registry.model.ApplicationManifest;
import com.madlanga.blastradius.registry.model.ServiceCheck;
import com.madlanga.blastradius.telemetry.model.HealthState;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.NoRouteToHostException;
import java.net.URI;
import java.net.UnknownHostException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.channels.UnresolvedAddressException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Set;
import javax.net.ssl.SSLException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Calls exactly the address that was onboarded, once, and turns the answer into UP, DOWN or UNKNOWN.
 *
 * <p>UNKNOWN means the check itself could not tell. It is never shown as healthy and never opens an incident.
 * Addresses, response bodies and raw exception messages are deliberately left out of the result.</p>
 */
@Component
public class HealthAddressProbe {
    private static final int MAX_BODY = 64 * 1024;
    /** These are always reached through another service, so only an explicit answer says anything about them. */
    private static final Set<String> BEHIND_ANOTHER_SERVICE = Set.of("database", "queue", "cache");

    private final HttpClient client;
    private final Duration timeout;
    private final JsonMapper mapper = JsonMapper.builder().build();

    public HealthAddressProbe(@Value("${blast-radius.registry.check-timeout:5s}") Duration timeout) {
        this.timeout = timeout;
        // Redirects are not followed: the onboarded address must be the one that answers.
        this.client = HttpClient.newBuilder().connectTimeout(timeout).followRedirects(HttpClient.Redirect.NEVER).build();
    }

    public ServiceCheck check(ApplicationManifest.Service service) {
        Instant start = Instant.now();
        try {
            URI uri = URI.create(service.healthUrl());
            for (InetAddress address : InetAddress.getAllByName(uri.getHost())) {
                // Link-local addresses include cloud metadata services, which hand out credentials.
                if (address.isLinkLocalAddress() || address.isAnyLocalAddress() || address.isMulticastAddress())
                    return result(service, start, HealthState.UNKNOWN, null, "The engine is not allowed to check this address.");
            }
            HttpRequest request = HttpRequest.newBuilder(uri).timeout(timeout)
                    .header("Accept", "application/json, */*;q=0.5").header("User-Agent", "blast-radius-engine").GET().build();
            HttpResponse<InputStream> response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
            String body;
            try (InputStream in = response.body()) { body = new String(in.readNBytes(MAX_BODY), StandardCharsets.UTF_8); }
            return interpret(service, start, response.statusCode(), body);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return noAnswer(service, start, "It did not answer in time.");
        } catch (UnknownHostException e) {
            return result(service, start, HealthState.UNKNOWN, null, "The engine could not find this address.");
        } catch (HttpTimeoutException e) {
            return noAnswer(service, start, "It did not answer in time.");
        } catch (SSLException e) {
            return result(service, start, HealthState.UNKNOWN, null, "The secure connection could not be verified.");
        } catch (IOException e) {
            if (e instanceof NoRouteToHostException || e.getCause() instanceof UnresolvedAddressException)
                return result(service, start, HealthState.UNKNOWN, null, "The engine has no network route to this address.");
            return noAnswer(service, start, "The connection failed.");
        } catch (RuntimeException e) {
            return result(service, start, HealthState.UNKNOWN, null, "This address could not be checked.");
        }
    }

    private ServiceCheck interpret(ApplicationManifest.Service service, Instant start, int status, String body) {
        HealthState stated = statedHealth(body);
        boolean website = "website".equals(service.type());
        if (status >= 500) {
            if (stated == HealthState.DOWN) return result(service, start, HealthState.DOWN, status, "It reports that it is not working.");
            return BEHIND_ANOTHER_SERVICE.contains(service.type())
                    ? result(service, start, HealthState.UNKNOWN, status, "The service that reports on it is not working.")
                    : result(service, start, HealthState.DOWN, status, "It answered with an error.");
        }
        if (status == 401 || status == 403)
            return result(service, start, HealthState.UNKNOWN, status, "The address asks for a login, so the engine cannot check it.");
        if (status >= 400)
            return result(service, start, HealthState.UNKNOWN, status, "The address answered, but not with a health result.");
        if (status >= 300)
            return website ? result(service, start, HealthState.UP, status, "It is answering.")
                    : result(service, start, HealthState.UNKNOWN, status, "The address sends visitors elsewhere. Use the final address.");
        if (stated == HealthState.DOWN) return result(service, start, HealthState.DOWN, status, "It reports that it is not working.");
        // Many hosts answer unknown paths with the website's own page, which says nothing about an API or database.
        if (!website && looksLikeWebPage(body))
            return result(service, start, HealthState.UNKNOWN, status, "The address returned a web page, not a health result.");
        return stated == HealthState.UNKNOWN
                ? result(service, start, HealthState.UNKNOWN, status, "It answered, but could not say whether it is healthy.")
                : result(service, start, HealthState.UP, status, "It is answering.");
    }

    /** UP, DOWN or UNKNOWN when the body states one in a "status" field; null when it says nothing. */
    private HealthState statedHealth(String body) {
        if (!body.stripLeading().startsWith("{")) return null;
        try {
            JsonNode status = mapper.readTree(body).path("status");
            if (!status.isString()) return null;
            return switch (status.asString().toUpperCase(Locale.ROOT)) {
                case "DOWN", "OUT_OF_SERVICE", "FAIL", "FAILED", "UNHEALTHY", "ERROR" -> HealthState.DOWN;
                case "UNKNOWN" -> HealthState.UNKNOWN;
                default -> HealthState.UP;
            };
        } catch (RuntimeException e) { return null; }
    }

    private static boolean looksLikeWebPage(String body) {
        String start = body.stripLeading().toLowerCase(Locale.ROOT);
        return start.startsWith("<!doctype html") || start.startsWith("<html");
    }

    ServiceCheck noAnswer(ApplicationManifest.Service service, Instant start, String message) {
        return BEHIND_ANOTHER_SERVICE.contains(service.type())
                ? result(service, start, HealthState.UNKNOWN, null, "The service that reports on it did not answer.")
                : result(service, start, HealthState.DOWN, null, message);
    }

    private static ServiceCheck result(ApplicationManifest.Service service, Instant start, HealthState state, Integer status, String message) {
        Instant now = Instant.now();
        return new ServiceCheck(service.id(), state, now, Duration.between(start, now).toMillis(), status, message);
    }
}
