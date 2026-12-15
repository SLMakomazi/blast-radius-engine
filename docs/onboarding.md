# Onboarding applications

An application is onboarded by describing it once: its name, where it runs, its services, how those services depend on each other, and how its telemetry reaches the engine. The dashboard's **Onboard an app** wizard produces this description as an onboarding file.

The same file can live in an onboarding repository, one folder per application:

```
apps/
  online-store/
    production.yaml
    staging.yaml
  customer-portal/
    production.yaml
```

## Onboarding file

```yaml
apiVersion: blast-radius/v1
kind: Application
metadata:
  id: online-store          # stable ID; telemetry must carry it
  name: Online Store
  environment: production   # production | staging | development
  team: Commerce            # optional
hosting:
  platform: aws             # aws | azure | gcp | kubernetes | on-prem | other
  region: af-south-1        # optional
telemetry:
  method: opentelemetry     # opentelemetry | prometheus | health-only
services:
  - id: checkout
    name: Checkout
    type: api               # website | api | worker | database | queue | cache | external
    healthUrl: "https://checkout.internal.example.com/health"
    dependsOn:
      - payments-api
```

`dependsOn` lists what a service needs. If `payments-api` fails, `checkout` is in its blast radius.

## Matching telemetry to the application

With OpenTelemetry, every service sets:

```
OTEL_SERVICE_NAME=<service id>
OTEL_RESOURCE_ATTRIBUTES=deployment.environment=<environment>,madlanga.app.id=<application id>
OTEL_EXPORTER_OTLP_ENDPOINT=https://<engine intake>:4318
```

This works the same on AWS, Azure, Google Cloud, any Kubernetes cluster and on-premises servers. For on-premises networks, run an OpenTelemetry Collector inside the network: it performs the health checks locally and pushes results out, so no inbound firewall rules are needed.

OpenTelemetry and Prometheus data for onboarded applications is not collected yet. Whichever method you choose, the engine currently monitors onboarded applications through their health addresses only.

## How health addresses are checked

Every 10 seconds (`HEALTH_CHECK_INTERVAL`) the engine calls each `healthUrl` exactly as written, with nothing added to it, and waits up to 5 seconds (`HEALTH_CHECK_TIMEOUT`).

| Answer | Result |
|---|---|
| 2xx | Up, unless the JSON `status` says otherwise |
| JSON `status` of `DOWN`, `OUT_OF_SERVICE`, `FAIL`, `UNHEALTHY` or `ERROR` | Down |
| 5xx, connection refused, or no answer in time | Down |
| 4xx, a redirect, an unknown host name, an unverifiable certificate | Could not be checked |
| A web page returned for anything other than a `website` | Could not be checked |

- **Two in a row.** A service counts as down only after two failed checks in a row. A problem closes after three good ones.
- **Databases, queues and caches** are reached through another service. They count as down only when the answer says so; if the service in front of them fails, they show as "could not be checked".
- **No address** means the service stays on the map and shows as "Not checked".
- **Websites:** a page that loads proves the page is served, not that the app behind it works. Onboard the API as its own service.
- The engine judges from where it runs. If it loses its own network, applications can look down.
- Link-local addresses, which include cloud metadata services, are never called.

## Registry API

| Method | Path | Body / result |
|---|---|---|
| `GET` | `/api/v1/applications` | Every onboarding file, plus `checks` with the latest result per service |
| `POST` | `/api/v1/applications` | One onboarding file as JSON. 201, 400 if it is invalid, 409 if the ID is taken |
| `DELETE` | `/api/v1/applications/{id}` | Stops watching the application and closes its open problems. History stays |

Applications are stored in PostgreSQL. If the engine cannot be reached during onboarding, the dashboard keeps the application in the browser and sends it to the engine when it answers again.

These endpoints have no login. Anyone who can open the dashboard can add or remove applications and make the engine call an address, so keep it on a trusted network.
