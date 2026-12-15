package com.madlanga.blastradius.registry.model;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

/** The blast-radius/v1 onboarding file. Stored as received, after validation. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApplicationManifest(String apiVersion, String kind, Metadata metadata, Hosting hosting,
        Telemetry telemetry, List<Service> services) {

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Metadata(String id, String name, String environment, String team, String description) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Hosting(String platform, String region) {}

    public record Telemetry(String method) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Service(String id, String name, String type, String healthUrl, List<String> dependsOn) {
        public Service {
            healthUrl = healthUrl == null || healthUrl.isBlank() ? null : healthUrl.trim();
            dependsOn = dependsOn == null ? List.of() : dependsOn;
        }
        public boolean hasHealthUrl() { return healthUrl != null; }
    }

    public String id() { return metadata.id(); }
    public String environment() { return metadata.environment(); }
}
