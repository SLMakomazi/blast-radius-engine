package com.madlanga.blastradius.registry.service;

import static com.madlanga.blastradius.registry.Manifests.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.madlanga.blastradius.registry.model.ApplicationManifest;
import com.madlanga.blastradius.registry.repository.ApplicationRepository;
import com.madlanga.blastradius.topology.model.DependencyEdge;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class ApplicationRegistryTest {
    private final ApplicationRepository repository = mock(ApplicationRepository.class);
    private final ApplicationRegistry registry = new ApplicationRegistry(repository, "engine-app");

    private void rejected(ApplicationManifest manifest, String message) {
        assertThatThrownBy(() -> registry.create(manifest)).isInstanceOf(IllegalArgumentException.class).hasMessageContaining(message);
        verify(repository, never()).insert(any());
    }

    @Test void storesAValidAppAndDescribesItsMap() {
        when(repository.insert(any())).thenReturn(true);
        assertThat(registry.create(shop())).isEqualTo(shop());
        var topology = ApplicationRegistry.topologyOf(shop());
        assertThat(topology.getNodesById()).containsOnlyKeys("web", "api", "db", "login");
        assertThat(topology.getEdges()).containsExactly(new DependencyEdge("web", "api"),
                new DependencyEdge("api", "db"), new DependencyEdge("api", "login"));
    }
    @Test void refusesAnIdThatIsTakenHereOrInTheServerSettings() {
        when(repository.insert(any())).thenReturn(false);
        assertThatThrownBy(() -> registry.create(shop())).hasMessageContaining("already uses the ID shop");
        assertThatThrownBy(() -> registry.create(app("engine-app", service("a", "external", null)))).hasMessageContaining("server settings");
    }
    @Test void findsAnAppOnlyInItsOwnEnvironment() {
        when(repository.findById("shop")).thenReturn(Optional.of(shop()));
        assertThat(registry.find("shop", "development")).isPresent();
        assertThat(registry.find("shop", "production")).isEmpty();
    }
    @Test void rejectsBadManifests() {
        rejected(null, "required");
        rejected(app("Bad ID", service("a", "external", null)), "lowercase");
        rejected(app("shop"), "at least one service");
        rejected(app("shop", service("a", "api", null)), "needs a health check address");
        rejected(app("shop", service("a", "toaster", null)), "not supported");
        rejected(app("shop", service("a", "external", null), service("a", "external", null)), "Two services");
        rejected(app("shop", service("a", "external", null, "ghost")), "unknown service");
        rejected(app("shop", service("a", "external", null, "a")), "cannot need itself");
        rejected(app("shop", service("a", "api", "ftp://x.example.com")), "http://");
        rejected(app("shop", service("a", "api", "file:///etc/passwd")), "http://");
        rejected(app("shop", service("a", "api", "https://me:pw@x.example.com")), "username or password");
    }
}
