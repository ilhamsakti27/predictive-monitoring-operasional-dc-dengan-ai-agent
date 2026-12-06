-- Schema for the `ews` database. Idempotent: applied by the db-migrate service on every `docker compose up`.
-- Tables from the previous (Indonesian) schema, `run` and `temuan`, are no longer used and are left untouched.

-- One row per pipeline execution: scenario (for simulations) and periodic service reports.
CREATE TABLE IF NOT EXISTS runs (
    id              TEXT        PRIMARY KEY,                       -- n8n execution id
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    source          TEXT        NOT NULL CHECK (source IN ('simulation', 'webhook')),
    scenario        JSONB,                                         -- simulation choices and the assets made faulty
    battery_reports JSONB       NOT NULL DEFAULT '[]',             -- UPS battery service reports (quarterly, per block)
    genset_tests    JSONB       NOT NULL DEFAULT '[]',             -- generator load tests (monthly)
    finding_count   INT                                            -- NULL while detection is still running
);
CREATE INDEX IF NOT EXISTS runs_created_at_idx ON runs (created_at DESC);

-- Rack inlet temperature and humidity time series (BMS, every 5-15 minutes).
-- One row per sensor and timestamp: a newer upload of the same timestamp replaces the older one.
CREATE TABLE IF NOT EXISTS rack_readings (
    sensor_id     TEXT          NOT NULL,
    recorded_at   TIMESTAMPTZ   NOT NULL,
    run_id        TEXT          REFERENCES runs (id) ON DELETE SET NULL,
    site          TEXT,
    hall          TEXT,
    row_label     TEXT,
    rack_id       TEXT,
    temperature_c NUMERIC(5, 2),
    humidity_pct  NUMERIC(5, 2),
    PRIMARY KEY (sensor_id, recorded_at)
);
CREATE INDEX IF NOT EXISTS rack_readings_recorded_at_idx ON rack_readings (recorded_at DESC);

-- Rack inventory: every rack with an inlet temperature/humidity sensor, and where it stands.
-- Read by the simulation (which racks to generate) and the dashboard (map, monitoring page).
-- rack_id = <hall>-<row>-<position>, e.g. H3-A-01; sensor_id = T-<rack_id>.
-- Rows run along the hall's long side. Row A is the west (or north) row; position 1 is the north (or west) end.
CREATE TABLE IF NOT EXISTS racks (
    rack_id   TEXT PRIMARY KEY,
    sensor_id TEXT NOT NULL UNIQUE,
    site      TEXT NOT NULL,
    floor     TEXT NOT NULL,           -- floor id of the floor plan, e.g. L3
    hall      TEXT NOT NULL,
    row_label TEXT NOT NULL,
    position  INT  NOT NULL CHECK (position > 0),
    UNIQUE (hall, row_label, position)
);

-- DUMMY layout (team assumption): two rows per hall, rack count sized to the hall on the floor plan.
-- Replace with NeutraDC's official asset list. Existing racks are kept; new ones are added.
INSERT INTO racks (rack_id, sensor_id, site, floor, hall, row_label, position)
SELECT format('%s-%s-%s', layout.hall, hall_row.row_label, lpad(rack_position::text, 2, '0')),
       format('T-%s-%s-%s', layout.hall, hall_row.row_label, lpad(rack_position::text, 2, '0')),
       'SRP', layout.floor, layout.hall, hall_row.row_label, rack_position
FROM (VALUES ('H1', 'L2', 8), ('H2', 'L3', 10), ('H3', 'L3', 6), ('H4', 'L5', 6),
             ('H5', 'L5', 10), ('H6', 'L6', 10), ('H7', 'L6', 8), ('H8', 'L6', 10)) AS layout (hall, floor, racks_per_row)
CROSS JOIN (VALUES ('A'), ('B')) AS hall_row (row_label)
CROSS JOIN LATERAL generate_series(1, layout.racks_per_row) AS rack_position
ON CONFLICT DO NOTHING;

-- One row per finding: evidence from the rule engine plus the recommendation from Claude (or the SOP template).
CREATE TABLE IF NOT EXISTS findings (
    id              BIGSERIAL   PRIMARY KEY,
    run_id          TEXT        REFERENCES runs (id) ON DELETE CASCADE,
    rule_finding_id TEXT        NOT NULL,                           -- deterministic id from the rule engine
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    module          TEXT        NOT NULL CHECK (module IN ('temperature', 'battery', 'genset')),
    risk            TEXT,
    asset           TEXT        NOT NULL,
    location        TEXT,
    data_time       TEXT,
    severity        TEXT        NOT NULL,                           -- SOP UMRO v2 §3, see findings_severity_check
    risk_score      NUMERIC(4, 2),
    rules           JSONB       NOT NULL,                           -- triggered rules with their source standard
    facts           JSONB,                                          -- supporting sensor values
    analysis        JSONB       NOT NULL,                           -- recommendation (see build-claude-request.js schema)
    data_source     TEXT,                                           -- simulation | webhook
    analysis_source TEXT        NOT NULL CHECK (analysis_source IN ('claude', 'template')),
    ai_note         TEXT,                                           -- why the template was used, if it was
    token_usage     JSONB,
    review_verdict  TEXT        CHECK (review_verdict IN ('correct', 'incorrect')),
    review_note     TEXT,
    reviewed_at     TIMESTAMPTZ
);
-- Severity levels of the SOP UMRO v2 matrix (§3) plus SENSOR_CHECK; replaces the earlier 3-level check.
ALTER TABLE findings DROP CONSTRAINT IF EXISTS findings_severity_check;
ALTER TABLE findings ADD CONSTRAINT findings_severity_check
    CHECK (severity IN ('EMERGENCY', 'CRITICAL', 'WARNING', 'WATCH', 'SENSOR_CHECK'));
CREATE INDEX IF NOT EXISTS findings_created_at_idx ON findings (created_at DESC);
CREATE INDEX IF NOT EXISTS findings_run_id_idx ON findings (run_id);
CREATE INDEX IF NOT EXISTS findings_asset_idx ON findings (asset);
