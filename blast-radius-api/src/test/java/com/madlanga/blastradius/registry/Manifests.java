package com.madlanga.blastradius.registry;

import com.madlanga.blastradius.registry.model.ApplicationManifest;
import com.madlanga.blastradius.registry.model.ApplicationManifest.*;
import java.util.List;

public final class Manifests {
    private Manifests() {}

    public static Service service(String id, String type, String url, String... needs) {
        return new Service(id, id, type, url, List.of(needs));
    }
    public static ApplicationManifest app(String id, Service... services) {
        return new ApplicationManifest("blast-radius/v1", "Application",
                new Metadata(id, "Shop", "development", null, null), new Hosting("aws", null),
                new Telemetry("health-only"), List.of(services));
    }
    public static ApplicationManifest shop() {
        return app("shop", service("web", "website", "https://shop.example.com/", "api"),
                service("api", "api", "https://shop.example.com/api/health", "db", "login"),
                service("db", "database", "https://shop.example.com/api/health/db"),
                service("login", "external", null));
    }
}
