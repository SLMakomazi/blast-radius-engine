package com.madlanga.blastradius.registry.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.madlanga.blastradius.registry.model.ApplicationManifest;
import com.madlanga.blastradius.registry.model.ServiceCheck;
import java.util.List;

/** A stored onboarding file plus the latest health check of each service that has an address. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApplicationResponse(String apiVersion, String kind, ApplicationManifest.Metadata metadata,
        ApplicationManifest.Hosting hosting, ApplicationManifest.Telemetry telemetry,
        List<ApplicationManifest.Service> services, List<ServiceCheck> checks) {

    public static ApplicationResponse of(ApplicationManifest m, List<ServiceCheck> checks) {
        return new ApplicationResponse(m.apiVersion(), m.kind(), m.metadata(), m.hosting(), m.telemetry(),
                m.services(), checks);
    }
}
