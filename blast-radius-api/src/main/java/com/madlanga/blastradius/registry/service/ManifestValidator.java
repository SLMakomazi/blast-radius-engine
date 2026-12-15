package com.madlanga.blastradius.registry.service;

import com.madlanga.blastradius.registry.model.ApplicationManifest;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;

/** The same rules as the onboarding form, enforced again because the API can be called directly. */
final class ManifestValidator {
    private static final Pattern ID = Pattern.compile("[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?");
    private static final Set<String> ENVIRONMENTS = Set.of("production", "staging", "development");
    private static final Set<String> PLATFORMS = Set.of("aws", "azure", "gcp", "kubernetes", "on-prem", "other");
    private static final Set<String> METHODS = Set.of("opentelemetry", "prometheus", "health-only");
    private static final Set<String> NEEDS_ADDRESS = Set.of("website", "api", "worker");
    private static final Set<String> TYPES = Set.of("website", "api", "worker", "database", "queue", "cache", "external");
    private static final int MAX_SERVICES = 100;

    private ManifestValidator() {}

    static void validate(ApplicationManifest m) {
        require(m != null, "An onboarding file is required.");
        require("blast-radius/v1".equals(m.apiVersion()), "apiVersion must be blast-radius/v1.");
        require("Application".equals(m.kind()), "kind must be Application.");
        require(m.metadata() != null, "metadata is required.");
        id(m.metadata().id(), "The app ID");
        text(m.metadata().name(), 200, "The app name");
        optional(m.metadata().team(), 200, "The team");
        optional(m.metadata().description(), 1000, "The description");
        oneOf(m.metadata().environment(), ENVIRONMENTS, "environment");
        require(m.hosting() != null, "hosting is required.");
        oneOf(m.hosting().platform(), PLATFORMS, "platform");
        optional(m.hosting().region(), 200, "The region");
        require(m.telemetry() != null, "telemetry is required.");
        oneOf(m.telemetry().method(), METHODS, "telemetry method");
        require(m.services() != null && !m.services().isEmpty(), "Add at least one service.");
        require(m.services().size() <= MAX_SERVICES, "An app can have at most " + MAX_SERVICES + " services.");

        Set<String> ids = new HashSet<>();
        for (var s : m.services()) {
            require(s != null, "A service is empty.");
            id(s.id(), "A service ID");
            require(ids.add(s.id()), "Two services have the ID " + s.id() + ".");
            text(s.name(), 200, "The name of service " + s.id());
            oneOf(s.type(), TYPES, "type of service " + s.id());
            require(s.hasHealthUrl() || !NEEDS_ADDRESS.contains(s.type()),
                    "Service " + s.id() + " needs a health check address.");
            if (s.hasHealthUrl()) address(s.healthUrl(), s.id());
        }
        for (var s : m.services()) for (String needed : s.dependsOn()) {
            require(needed != null && ids.contains(needed), "Service " + s.id() + " needs an unknown service.");
            require(!s.id().equals(needed), "Service " + s.id() + " cannot need itself.");
        }
    }

    private static void address(String value, String service) {
        require(value.length() <= 2000, "The health address of " + service + " is too long.");
        try {
            URI uri = new URI(value);
            require(("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme())) && uri.getHost() != null,
                    "The health address of " + service + " must be a full http:// or https:// address.");
            // Addresses are shown on the dashboard, so they must not carry a login.
            require(uri.getRawUserInfo() == null, "The health address of " + service + " must not contain a username or password.");
        } catch (URISyntaxException e) {
            throw new IllegalArgumentException("The health address of " + service + " is not a valid web address.");
        }
    }

    private static void id(String value, String label) {
        require(value != null && ID.matcher(value).matches(),
                label + " must be 1 to 48 lowercase letters, numbers and dashes.");
    }
    private static void text(String value, int max, String label) {
        require(value != null && !value.isBlank(), label + " is required.");
        optional(value, max, label);
    }
    private static void optional(String value, int max, String label) {
        require(value == null || value.length() <= max, label + " is too long.");
    }
    private static void oneOf(String value, Set<String> allowed, String label) {
        require(value != null && allowed.contains(value), "The " + label + " is missing or not supported.");
    }
    private static void require(boolean ok, String message) {
        if (!ok) throw new IllegalArgumentException(message);
    }
}
