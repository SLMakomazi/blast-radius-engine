package com.madlanga.blastradius.registry.repository;

import com.madlanga.blastradius.registry.model.ApplicationManifest;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
public class JdbcApplicationRepository implements ApplicationRepository {
    private final JdbcTemplate jdbc;
    private final JsonMapper mapper = JsonMapper.builder().build();

    public JdbcApplicationRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override public List<ApplicationManifest> findAll() {
        return jdbc.query("SELECT manifest FROM applications ORDER BY created_at, id",
                (rs, row) -> read(rs.getString("manifest")));
    }

    @Override public Optional<ApplicationManifest> findById(String id) {
        return jdbc.query("SELECT manifest FROM applications WHERE id = ?",
                (rs, row) -> read(rs.getString("manifest")), id).stream().findFirst();
    }

    @Override public boolean insert(ApplicationManifest manifest) {
        return jdbc.update("""
                INSERT INTO applications (id, environment, manifest) VALUES (?, ?, CAST(? AS jsonb))
                ON CONFLICT (id) DO NOTHING
                """, manifest.id(), manifest.environment(), mapper.writeValueAsString(manifest)) == 1;
    }

    @Override public boolean delete(String id) {
        return jdbc.update("DELETE FROM applications WHERE id = ?", id) == 1;
    }

    private ApplicationManifest read(String json) { return mapper.readValue(json, ApplicationManifest.class); }
}
