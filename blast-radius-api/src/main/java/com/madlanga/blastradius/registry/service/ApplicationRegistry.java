package com.madlanga.blastradius.registry.service;

import com.madlanga.blastradius.registry.model.ApplicationManifest;
import com.madlanga.blastradius.registry.repository.ApplicationRepository;
import com.madlanga.blastradius.topology.model.ComponentNode;
import com.madlanga.blastradius.topology.model.ComponentType;
import com.madlanga.blastradius.topology.model.DependencyEdge;
import com.madlanga.blastradius.topology.model.DependencyTopology;
import java.util.List;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** The applications people onboarded, and the dependency map each one describes. */
@Service
public class ApplicationRegistry {
    private final ApplicationRepository repository;
    private final String configuredApplicationId;

    public ApplicationRegistry(ApplicationRepository repository,
            @Value("${blast-radius.lifecycle.application-id:${blast-radius.topology.application-id:}}") String configuredApplicationId) {
        this.repository = repository;
        this.configuredApplicationId = configuredApplicationId;
    }

    public List<ApplicationManifest> list() { return repository.findAll(); }

    public Optional<ApplicationManifest> find(String id, String environment) {
        return repository.findById(id).filter(m -> m.environment().equals(environment));
    }

    public ApplicationManifest create(ApplicationManifest manifest) {
        ManifestValidator.validate(manifest);
        if (manifest.id().equals(configuredApplicationId))
            throw new DuplicateApplicationException("This engine already monitors an app with the ID " + manifest.id()
                    + " through its server settings. Pick a different ID.");
        if (!repository.insert(manifest))
            throw new DuplicateApplicationException("Another app already uses the ID " + manifest.id() + ". Pick a different one.");
        return manifest;
    }

    public boolean delete(String id) { return repository.delete(id); }

    public static DependencyTopology topologyOf(ApplicationManifest manifest) {
        return DependencyTopology.builder().applicationId(manifest.id()).environment(manifest.environment())
                .nodes(manifest.services().stream().map(s -> ComponentNode.builder()
                        .id(s.id()).name(s.name()).type(typeOf(s.type())).build()).toList())
                .edges(manifest.services().stream()
                        .flatMap(s -> s.dependsOn().stream().map(needed -> new DependencyEdge(s.id(), needed))).toList())
                .build();
    }

    private static ComponentType typeOf(String type) {
        return switch (type) {
            case "website" -> ComponentType.FRONTEND;
            case "api" -> ComponentType.API;
            case "database" -> ComponentType.DATABASE;
            case "queue" -> ComponentType.QUEUE;
            case "external" -> ComponentType.EXTERNAL_SYSTEM;
            default -> ComponentType.SERVICE;
        };
    }

    public static final class DuplicateApplicationException extends RuntimeException {
        DuplicateApplicationException(String message) { super(message); }
    }
}
