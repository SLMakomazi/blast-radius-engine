# Setup

## Try the dashboard in one command (sample data)

No database, API or `.env` needed:

```bash
docker compose -f docker-compose.demo.yml up --build
```

Open http://localhost:5173. A banner marks everything as sample data. Applications you onboard in the demo are kept in your browser. Stop it with `docker compose -f docker-compose.demo.yml down`.

## Run the full stack

Copy `.env.example` to `.env` and fill in the required database, volume and monitoring settings. Keep `.env` private.

```bash
docker compose config --quiet
docker compose up -d --build
```

Compose runs PostgreSQL, the Spring Boot API and the React/Vite frontend. The backend builds with Java 21 and the frontend with Node 22 to match the project requirements.

The frontend defaults to localhost:5173 and the API to localhost:8080. Configure their bind addresses and ports in `.env` for hosting. PostgreSQL is accessible inside the Compose network. Use your hosting ingress for HTTPS.

An empty `VITE_API_BASE_URL` uses the frontend's same-origin `/api/` proxy. A supplied value is embedded at build time and must be reachable from the user's browser; rebuild the frontend when changing it.

Spring Boot receives standard `SPRING_DATASOURCE_*` variables. Flyway applies all migrations at API startup, including V4 for topology. Incidents and topology persist in the PostgreSQL volume. Keep `POSTGRES_VOLUME_NAME` stable across deployments and back up the database. Previously saved topology JSON files are not imported automatically.

Topology refresh is disabled until your new telemetry integration is ready.

```bash
mvn -f blast-radius-api/pom.xml clean verify
node --test frontend/src/incident-visuals.test.js
npm --prefix frontend run build
docker compose logs -f backend-api
docker compose down
```

`docker compose down` retains the database volume. `docker compose down -v` removes it. PostgreSQL integration tests use a disposable database through `CI_PG_URL`, `CI_PG_USER` and `CI_PG_PASSWORD`.

## Frontend development and tests

```bash
npm --prefix frontend ci
npm --prefix frontend run dev:demo     # sample data, http://localhost:5173
npm --prefix frontend run dev          # forwards /api to a local engine on :8080 (override with API_PROXY_TARGET)
npm --prefix frontend test             # every frontend test (Vitest + Testing Library, plus the original node tests)
npm --prefix frontend run test:coverage
```

The frontend Docker build runs the full test suite before building, so a failing test stops the image. Set `VITE_DEMO_MODE=true` in `.env` to build the Compose frontend with sample data.

See [docs/onboarding.md](docs/onboarding.md) for the onboarding file format and the registry API the dashboard expects.
