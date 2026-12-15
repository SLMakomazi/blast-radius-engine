package com.madlanga.blastradius.registry.service;

import static com.madlanga.blastradius.registry.Manifests.service;
import static org.assertj.core.api.Assertions.assertThat;

import com.madlanga.blastradius.telemetry.model.HealthState;
import com.sun.net.httpserver.HttpServer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class HealthAddressProbeTest {
    private HttpServer server;
    private volatile int status = 200;
    private volatile String body = "";
    private volatile long delayMs = 0;
    private final List<String> paths = new CopyOnWriteArrayList<>();
    private final HealthAddressProbe probe = new HealthAddressProbe(Duration.ofMillis(500));

    @BeforeEach void start() throws Exception {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            paths.add(exchange.getRequestURI().toString());
            try { Thread.sleep(delayMs); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            if (status >= 300 && status < 400) exchange.getResponseHeaders().add("Location", "/elsewhere");
            exchange.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
            if (bytes.length > 0) exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
    }
    @AfterEach void stop() { server.stop(0); }
    private String url(String path) { return "http://127.0.0.1:" + server.getAddress().getPort() + path; }

    @Test void callsExactlyTheOnboardedAddressAndNothingElse() {
        body = "{\"status\":\"UP\"}";
        var check = probe.check(service("api", "api", url("/api/health?probe=1")));
        assertThat(check.state()).isEqualTo(HealthState.UP);
        assertThat(check.httpStatus()).isEqualTo(200);
        assertThat(paths).containsExactly("/api/health?probe=1");
    }

    @ParameterizedTest(name = "{0} answering {1} [{2}] is {3}")
    @CsvSource(delimiter = '|', textBlock = """
            api      | 200 | {"status":"UP"}                   | UP
            api      | 200 | OK                                | UP
            api      | 204 | ''                                | UP
            api      | 200 | {"status":"DOWN"}                 | DOWN
            api      | 200 | {"status":"UNKNOWN"}              | UNKNOWN
            api      | 503 | {"status":"DOWN"}                 | DOWN
            api      | 502 | {"message":"Bad gateway"}         | DOWN
            api      | 401 | {"message":"Unauthorized"}        | UNKNOWN
            api      | 404 | nothing here                      | UNKNOWN
            api      | 302 | ''                                | UNKNOWN
            api      | 200 | <!doctype html><html></html>      | UNKNOWN
            website  | 200 | <!doctype html><html></html>      | UP
            website  | 302 | ''                                | UP
            website  | 500 | <html>error</html>                | DOWN
            database | 200 | {"status":"UP"}                   | UP
            database | 503 | {"status":"DOWN"}                 | DOWN
            database | 503 | {"message":"Service Unavailable"} | UNKNOWN
            external | 500 | oops                              | DOWN
            """)
    void readsTheAnswer(String type, int answer, String text, HealthState expected) {
        status = answer; body = text;
        assertThat(probe.check(service("s", type, url("/health"))).state()).isEqualTo(expected);
    }

    @Test void silenceIsDownExceptForADatabaseBehindAnotherService() {
        delayMs = 1500;
        assertThat(probe.check(service("api", "api", url("/health"))).state()).isEqualTo(HealthState.DOWN);
        assertThat(probe.check(service("db", "database", url("/health"))).state()).isEqualTo(HealthState.UNKNOWN);
    }

    @Test void refusedConnectionIsDown() {
        String address = url("/health");
        server.stop(0);
        assertThat(probe.check(service("api", "api", address)).state()).isEqualTo(HealthState.DOWN);
    }

    @Test void neverCallsCloudMetadataAddresses() {
        var check = probe.check(service("api", "api", "http://169.254.169.254/latest/meta-data"));
        assertThat(check.state()).isEqualTo(HealthState.UNKNOWN);
        assertThat(check.message()).contains("not allowed");
    }

    @Test void anAddressThatDoesNotExistIsUnknownNotDown() {
        assertThat(probe.check(service("api", "api", "http://nothing.invalid/health")).state()).isEqualTo(HealthState.UNKNOWN);
    }
}
