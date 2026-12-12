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
    analysis_source TEXT        NOT NULL CHECK (analysis_source IN ('agent', 'claude', 'template')),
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
-- Ticket context added by "Attach asset & procedures": a snapshot of the asset record at alarm time (SOP-AST-01)
-- and the procedures to use (playbook card, EOP on standby or to run now; SOP-PROC-01). NULL on older findings.
ALTER TABLE findings ADD COLUMN IF NOT EXISTS asset_profile JSONB;
ALTER TABLE findings ADD COLUMN IF NOT EXISTS procedures JSONB;
CREATE INDEX IF NOT EXISTS findings_created_at_idx ON findings (created_at DESC);
CREATE INDEX IF NOT EXISTS findings_run_id_idx ON findings (run_id);
CREATE INDEX IF NOT EXISTS findings_asset_idx ON findings (asset);

-- Execution record of a procedure on a ticket (SOP-PROC-01): start, each step done, close.
-- Append-only audit trail for the incident report and RCA: rows are never updated or deleted by the application.
CREATE TABLE IF NOT EXISTS procedure_logs (
    id           BIGSERIAL   PRIMARY KEY,
    finding_id   BIGINT      NOT NULL REFERENCES findings (id) ON DELETE CASCADE,
    procedure_id TEXT        NOT NULL,                                  -- document id, e.g. PB-C3
    event        TEXT        NOT NULL CHECK (event IN ('start', 'step', 'close')),
    step_no      INT         CHECK (step_no > 0),                       -- 'step' only: 1-based step of the document
    actor        TEXT        NOT NULL CHECK (length(trim(actor)) > 0),  -- who did it (two-person rule: performer)
    verifier     TEXT,                                                  -- who checked it
    note         TEXT,
    recorded_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((event = 'step') = (step_no IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS procedure_logs_finding_idx ON procedure_logs (finding_id, recorded_at);

-- ---------------------------------------------------------------- Customer reporting
-- Colocation customers, the racks they rent, and the contract range their environment report is measured against.
-- DUMMY customers (team assumption): replace with the customer list of the CRM / contract system.
-- Contact addresses use the reserved .example domain (RFC 2606), so a report can never reach a real company by mistake.
CREATE TABLE IF NOT EXISTS customers (
    id            TEXT        PRIMARY KEY,                         -- e.g. CUST-01
    name          TEXT        NOT NULL,
    contact_name  TEXT,
    contact_email TEXT        NOT NULL,
    language      TEXT        NOT NULL DEFAULT 'id' CHECK (language IN ('id', 'en')),
    sla_temp_min_c NUMERIC(4, 1) NOT NULL DEFAULT 17,              -- contract range: site limits (menu Standar)
    sla_temp_max_c NUMERIC(4, 1) NOT NULL DEFAULT 27,
    sla_rh_min_pct NUMERIC(4, 1) NOT NULL DEFAULT 35,
    sla_rh_max_pct NUMERIC(4, 1) NOT NULL DEFAULT 65,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS customer_racks (
    customer_id TEXT NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
    rack_id     TEXT NOT NULL REFERENCES racks (rack_id) ON DELETE CASCADE,
    PRIMARY KEY (customer_id, rack_id),
    UNIQUE (rack_id)                                               -- one rack, one tenant
);
-- Every generated report is kept: draft (preview, internal review) -> sent. The archive is the proof of what was sent.
CREATE TABLE IF NOT EXISTS customer_reports (
    id           BIGSERIAL   PRIMARY KEY,
    customer_id  TEXT        NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
    period_start TIMESTAMPTZ NOT NULL,
    period_end   TIMESTAMPTZ NOT NULL CHECK (period_end > period_start),
    language     TEXT        NOT NULL,
    summary      JSONB       NOT NULL,                             -- headline figures shown in the dashboard list
    subject      TEXT        NOT NULL,
    html         TEXT        NOT NULL,
    status       TEXT        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by   TEXT,                                             -- 'schedule' or the reviewer's name
    sent_at      TIMESTAMPTZ,
    sent_to      TEXT,                                             -- actual recipient (test mode: the internal address)
    sent_by      TEXT,
    send_mode    TEXT        CHECK (send_mode IN ('test', 'live'))
);
CREATE INDEX IF NOT EXISTS customer_reports_customer_idx ON customer_reports (customer_id, created_at DESC);

INSERT INTO customers (id, name, contact_name, contact_email, language) VALUES
    ('CUST-01', 'PT Awan Nusantara (contoh)', 'Tim NOC', 'noc@awan-nusantara.example', 'id'),
    ('CUST-02', 'PT Bank Digital Sejahtera (contoh)', 'IT Infrastructure', 'infra@bankdigital.example', 'id'),
    ('CUST-03', 'Lintas Data ISP (contoh)', 'Network Operations', 'noc@lintasdata.example', 'id'),
    ('CUST-04', 'Global Stream Asia Pte Ltd (example)', 'Regional Ops', 'ops@globalstream.example', 'en')
ON CONFLICT (id) DO NOTHING;
-- Racks per customer (assumption): CUST-01 hall H2 and H3, CUST-02 hall H5, CUST-03 row A of H1, CUST-04 hall H6.
INSERT INTO customer_racks (customer_id, rack_id)
SELECT assignment.customer_id, racks.rack_id
FROM racks
JOIN (VALUES ('CUST-01', 'H2', NULL), ('CUST-01', 'H3', NULL), ('CUST-02', 'H5', NULL), ('CUST-03', 'H1', 'A'), ('CUST-04', 'H6', NULL))
     AS assignment (customer_id, hall, row_label)
  ON racks.hall = assignment.hall AND (assignment.row_label IS NULL OR racks.row_label = assignment.row_label)
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------- Customer relations (CRM) and capacity (DCIM)
-- Contract and power data per customer and rack. DUMMY values (team assumption [L]): replace with the CRM / contract
-- system (customers, contracts) and the DCIM / PDU meters (rack power). Columns are added, so older data is kept.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS segment TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS account_manager TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS contract_no TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS service TEXT;                     -- e.g. "Colocation rak", "Cage"
ALTER TABLE customers ADD COLUMN IF NOT EXISTS contract_start DATE;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS contract_end DATE;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS auto_renew BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS renewal_status TEXT;              -- free text from the account manager
ALTER TABLE customers ADD COLUMN IF NOT EXISTS power_feed TEXT NOT NULL DEFAULT 'A+B';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS sla_power_availability_pct NUMERIC(6, 3) NOT NULL DEFAULT 99.982;  -- Tier III
-- Power per rack: contracted (sold) kW per customer rack, design capacity and measured IT load per rack (PDU).
ALTER TABLE customer_racks ADD COLUMN IF NOT EXISTS contracted_kw NUMERIC(5, 2);
ALTER TABLE customer_racks ADD COLUMN IF NOT EXISTS since DATE;                  -- when the rack was handed over
ALTER TABLE racks ADD COLUMN IF NOT EXISTS power_capacity_kw NUMERIC(5, 2);
ALTER TABLE racks ADD COLUMN IF NOT EXISTS it_load_kw NUMERIC(5, 2);             -- DUMMY PDU reading [L]

INSERT INTO customers (id, name, contact_name, contact_email, language) VALUES
    ('CUST-05', 'PT Belanja Online Indonesia (contoh)', 'Infra Team', 'infra@belanjaonline.example', 'id'),
    ('CUST-06', 'PT Komputasi AI Nusantara (contoh)', 'Platform Ops', 'ops@komputasi-ai.example', 'id')
ON CONFLICT (id) DO NOTHING;
INSERT INTO customer_racks (customer_id, rack_id)
SELECT assignment.customer_id, racks.rack_id
FROM racks
JOIN (VALUES ('CUST-05', 'H7', NULL), ('CUST-06', 'H8', 'A')) AS assignment (customer_id, hall, row_label)
  ON racks.hall = assignment.hall AND (assignment.row_label IS NULL OR racks.row_label = assignment.row_label)
ON CONFLICT DO NOTHING;

-- Contract terms (only filled where still empty, so edits made in the database are kept).
UPDATE customers SET segment = seed.segment, account_manager = seed.account_manager, contract_no = seed.contract_no,
       service = seed.service, contract_start = seed.contract_start, contract_end = seed.contract_end,
       auto_renew = seed.auto_renew, renewal_status = seed.renewal_status
FROM (VALUES
    ('CUST-01', 'Cloud & hosting', 'Rina (AM Enterprise)', 'NDC-SRP-2021-014', 'Colocation rak', DATE '2021-04-01', DATE '2027-03-31', false, 'Negosiasi perpanjangan 3 tahun'),
    ('CUST-02', 'Perbankan',       'Dimas (AM BFSI)',      'NDC-SRP-2022-031', 'Cage privat',    DATE '2022-07-01', DATE '2032-06-30', false, NULL),
    ('CUST-03', 'ISP / telko',     'Rina (AM Enterprise)', 'NDC-SRP-2019-002', 'Colocation rak', DATE '2019-01-01', DATE '2027-01-31', true,  'Perpanjangan otomatis 1 tahun'),
    ('CUST-04', 'Media streaming', 'Dimas (AM BFSI)',      'NDC-SRP-2024-007', 'Colocation rak', DATE '2024-03-15', DATE '2029-03-14', false, NULL),
    ('CUST-05', 'E-commerce',      'Sari (AM Digital)',    'NDC-SRP-2023-019', 'Colocation rak', DATE '2023-09-01', DATE '2026-12-31', false, 'Menunggu tanda tangan addendum'),
    ('CUST-06', 'AI / HPC',        'Sari (AM Digital)',    'NDC-SRP-2026-041', 'Rak high-density', DATE '2026-11-01', DATE '2029-10-31', false, NULL)
) AS seed (id, segment, account_manager, contract_no, service, contract_start, contract_end, auto_renew, renewal_status)
WHERE customers.id = seed.id AND customers.contract_start IS NULL;

-- Rack design capacity: 8 kW per rack, 15 kW in hall H8 (high-density) [L].
UPDATE racks SET power_capacity_kw = CASE WHEN hall = 'H8' THEN 15 ELSE 8 END WHERE power_capacity_kw IS NULL;
-- Contracted kW per rack and handover date, per customer [L].
UPDATE customer_racks SET contracted_kw = seed.kw, since = customers.contract_start
FROM (VALUES ('CUST-01', 5), ('CUST-02', 6), ('CUST-03', 4), ('CUST-04', 7), ('CUST-05', 5), ('CUST-06', 12)) AS seed (id, kw), customers
WHERE customer_racks.customer_id = seed.id AND customers.id = seed.id AND customer_racks.contracted_kw IS NULL;
-- Measured IT load: 55-89 % of the contracted kW, varied per rack position (stand-in for PDU readings) [L].
UPDATE racks SET it_load_kw = round(customer_racks.contracted_kw * (0.55 + ((racks.position * 7 + ascii(racks.row_label)) % 35) / 100.0), 2)
FROM customer_racks
WHERE customer_racks.rack_id = racks.rack_id AND racks.it_load_kw IS NULL AND customer_racks.contracted_kw IS NOT NULL;

-- Monthly service report: `html` is the A4 report (rendered to the PDF attachment), `email_html` the cover letter.
ALTER TABLE customer_reports ADD COLUMN IF NOT EXISTS email_html TEXT;
ALTER TABLE customer_reports ADD COLUMN IF NOT EXISTS file_name TEXT;

-- ---------------------------------------------------------------- Response, escalation and root-cause analysis
-- Ticket events (append-only): 'ack' = the on-shift team took the alarm (stops escalation);
-- 'escalate' = the next level of the L1-L5 ladder was due because nobody responded (SOP-SEV-01, "Escalate" workflow).
CREATE TABLE IF NOT EXISTS finding_events (
    id          BIGSERIAL   PRIMARY KEY,
    finding_id  BIGINT      NOT NULL REFERENCES findings (id) ON DELETE CASCADE,
    event       TEXT        NOT NULL CHECK (event IN ('ack', 'escalate')),
    level       INT         CHECK (level BETWEEN 1 AND 5),           -- 'escalate' only
    role        TEXT,                                               -- who the level reaches, e.g. UMRO Lead
    actor       TEXT,                                               -- 'ack' only: who responded
    note        TEXT,
    notified    JSONB,                                              -- channels used (never the addresses)
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((event = 'escalate') = (level IS NOT NULL)),
    CHECK (event <> 'ack' OR length(trim(actor)) > 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS finding_events_ack_once ON finding_events (finding_id) WHERE event = 'ack';
CREATE UNIQUE INDEX IF NOT EXISTS finding_events_level_once ON finding_events (finding_id, level) WHERE event = 'escalate';
CREATE INDEX IF NOT EXISTS finding_events_finding_idx ON finding_events (finding_id, recorded_at);

-- Root-cause analysis of one ticket (SOP-RCA-01): 5-Why, root cause category, corrective and preventive action (CAPA).
-- Editable while 'draft'; 'final' is locked (the incident record stays as it was approved).
CREATE TABLE IF NOT EXISTS rca_reports (
    finding_id        BIGINT      PRIMARY KEY REFERENCES findings (id) ON DELETE CASCADE,
    category          TEXT        NOT NULL CHECK (category IN ('equipment', 'maintenance', 'process', 'human', 'environment', 'design', 'utility', 'sensor')),
    whys              JSONB       NOT NULL DEFAULT '[]',              -- 1-5 answers, the last one is the root cause
    root_cause        TEXT        NOT NULL,
    corrective_action TEXT,                                           -- fixes this incident
    preventive_action TEXT,                                           -- stops it from happening again
    action_owner      TEXT,
    action_due        DATE,
    status            TEXT        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'final')),
    author            TEXT        NOT NULL CHECK (length(trim(author)) > 0),
    revision          INT         NOT NULL DEFAULT 1,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    finalized_at      TIMESTAMPTZ,
    CHECK (status = 'draft' OR (corrective_action IS NOT NULL AND preventive_action IS NOT NULL AND finalized_at IS NOT NULL))
);

-- Document control (ISO 9001 §7.5): approval of one revision of a procedure. Append-only; one approval per revision.
CREATE TABLE IF NOT EXISTS document_approvals (
    id          BIGSERIAL   PRIMARY KEY,
    document_id TEXT        NOT NULL,
    revision    TEXT        NOT NULL,
    approver    TEXT        NOT NULL CHECK (length(trim(approver)) > 0),
    role        TEXT        NOT NULL CHECK (role IN ('UMRO Lead', 'Site Manager', 'Head of DC Operations')),
    note        TEXT,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (document_id, revision)
);

-- Evidence of a finding is not overwritten by a later upload or simulation (see "Save run"): readings of the
-- finding's sensor from 12 hours before to 10 minutes after detection. This index keeps that check fast.
CREATE INDEX IF NOT EXISTS findings_asset_created_idx ON findings (asset, created_at);

-- ---------------------------------------------------------------- AI agent
-- analysis_source 'agent': the recommendation came from the Investigator Agent (Claude with read-only tools).
ALTER TABLE findings DROP CONSTRAINT IF EXISTS findings_analysis_source_check;
ALTER TABLE findings ADD CONSTRAINT findings_analysis_source_check CHECK (analysis_source IN ('agent', 'claude', 'template'));

-- Investigation trail of the Investigator Agent (append-only, audit of SOP-AI-01): every tool it called, with the
-- input and a one-line summary of the result. 'failed' rows record why the pipeline fell back to the single-call path.
CREATE TABLE IF NOT EXISTS agent_traces (
    id          BIGSERIAL   PRIMARY KEY,
    finding_id  BIGINT      NOT NULL REFERENCES findings (id) ON DELETE CASCADE,
    started_at  TIMESTAMPTZ,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    model       TEXT,
    outcome     TEXT        NOT NULL CHECK (outcome IN ('completed', 'failed')),
    error       TEXT,
    tool_calls  INT,
    duration_ms INT,
    usage       JSONB,                                              -- tokens of all turns together
    steps       JSONB       NOT NULL DEFAULT '[]'                  -- [{ step, tool, input, ok, ms, summary }]
);
CREATE INDEX IF NOT EXISTS agent_traces_finding_idx ON agent_traces (finding_id, recorded_at);
