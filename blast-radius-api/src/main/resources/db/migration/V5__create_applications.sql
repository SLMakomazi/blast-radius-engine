-- Applications onboarded through the dashboard or the registry API.
CREATE TABLE applications (
    id VARCHAR(48) PRIMARY KEY,
    environment VARCHAR(100) NOT NULL,
    manifest JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
