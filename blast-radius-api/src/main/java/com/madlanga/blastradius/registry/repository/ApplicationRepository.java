package com.madlanga.blastradius.registry.repository;

import com.madlanga.blastradius.registry.model.ApplicationManifest;
import java.util.List;
import java.util.Optional;

public interface ApplicationRepository {
    List<ApplicationManifest> findAll();
    Optional<ApplicationManifest> findById(String id);
    /** Returns false when the ID is already taken. */
    boolean insert(ApplicationManifest manifest);
    boolean delete(String id);
}
