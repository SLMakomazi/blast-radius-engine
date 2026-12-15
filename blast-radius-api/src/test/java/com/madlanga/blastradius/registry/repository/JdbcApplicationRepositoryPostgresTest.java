package com.madlanga.blastradius.registry.repository;

import static com.madlanga.blastradius.registry.Manifests.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** Runs only against the isolated PostgreSQL instance named by CI_PG_URL. */
@EnabledIfEnvironmentVariable(named = "CI_PG_URL", matches = ".+")
class JdbcApplicationRepositoryPostgresTest {
    @Test void storesListsRefusesDuplicatesAndDeletes() {
        var dataSource = new DriverManagerDataSource(System.getenv("CI_PG_URL"), System.getenv("CI_PG_USER"), System.getenv("CI_PG_PASSWORD"));
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").load().migrate();
        var repository = new JdbcApplicationRepository(new JdbcTemplate(dataSource));
        var app = app("ci-" + UUID.randomUUID(), service("api", "api", "https://x.example.com/health", "db"), service("db", "database", null));
        try {
            assertThat(repository.insert(app)).isTrue();
            assertThat(repository.insert(app)).isFalse();
            assertThat(repository.findById(app.id())).contains(app);
            assertThat(repository.findAll()).contains(app);
        } finally {
            assertThat(repository.delete(app.id())).isTrue();
        }
        assertThat(repository.delete(app.id())).isFalse();
    }
}
