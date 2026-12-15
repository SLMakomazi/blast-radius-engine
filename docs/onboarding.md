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

## Registry API (backend work still to do)

The dashboard already calls these endpoints:

| Method | Path | Body / result |
|---|---|---|
| `GET` | `/api/v1/applications` | List of onboarding files (or flat application objects) |
| `POST` | `/api/v1/applications` | One onboarding file as JSON; returns the stored file |
| `DELETE` | `/api/v1/applications/{id}` | Stops watching the application |

Until the backend implements them, `GET`/`POST` answer 404 and the dashboard keeps onboarded applications in the browser's local storage, with a visible warning. Nothing is lost when the endpoints arrive: download the onboarding file from the application page and post it.
