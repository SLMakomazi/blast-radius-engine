package com.madlanga.blastradius.registry.controller;

import com.madlanga.blastradius.incident.dto.ErrorResponse;
import com.madlanga.blastradius.incident.repository.IncidentRepository;
import com.madlanga.blastradius.lifecycle.service.IncidentLifecycleService;
import com.madlanga.blastradius.registry.dto.ApplicationResponse;
import com.madlanga.blastradius.registry.model.ApplicationManifest;
import com.madlanga.blastradius.registry.service.ApplicationRegistry;
import com.madlanga.blastradius.registry.service.ApplicationRegistry.DuplicateApplicationException;
import com.madlanga.blastradius.registry.service.HealthCheckService;
import io.swagger.v3.oas.annotations.Operation;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/applications")
public class ApplicationController {
    private final ApplicationRegistry registry;
    private final HealthCheckService checks;
    private final IncidentRepository incidents;
    private final IncidentLifecycleService lifecycle;

    public ApplicationController(ApplicationRegistry registry, HealthCheckService checks,
            IncidentRepository incidents, IncidentLifecycleService lifecycle) {
        this.registry = registry;
        this.checks = checks;
        this.incidents = incidents;
        this.lifecycle = lifecycle;
    }

    @Operation(summary = "List onboarded applications with their latest health checks")
    @GetMapping
    public List<ApplicationResponse> list() {
        return registry.list().stream().map(app -> ApplicationResponse.of(app, checks.latest(app))).toList();
    }

    @Operation(summary = "Onboard an application", description = "Takes one blast-radius/v1 onboarding file as JSON.")
    @PostMapping
    public ResponseEntity<ApplicationResponse> create(@RequestBody ApplicationManifest manifest) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApplicationResponse.of(registry.create(manifest), List.of()));
    }

    @Operation(summary = "Stop watching an application", description = "Its open problems are closed; its history stays.")
    @DeleteMapping("/{id}")
    public ResponseEntity<?> delete(@PathVariable String id) {
        if (!registry.delete(id))
            return ResponseEntity.status(404).body(new ErrorResponse("APPLICATION_NOT_FOUND", "No application has the ID " + id + "."));
        // Nothing checks this app any more, so its open problems could never be confirmed as fixed.
        incidents.find(id, null, "ACTIVE", null, null).forEach(i -> lifecycle.resolve(i.id(), null));
        return ResponseEntity.noContent().build();
    }

    @ExceptionHandler(IllegalArgumentException.class)
    ResponseEntity<ErrorResponse> invalid(IllegalArgumentException e) {
        return ResponseEntity.badRequest().body(new ErrorResponse("INVALID_APPLICATION", e.getMessage()));
    }

    @ExceptionHandler(DuplicateApplicationException.class)
    ResponseEntity<ErrorResponse> duplicate(DuplicateApplicationException e) {
        return ResponseEntity.status(409).body(new ErrorResponse("APPLICATION_EXISTS", e.getMessage()));
    }
}
