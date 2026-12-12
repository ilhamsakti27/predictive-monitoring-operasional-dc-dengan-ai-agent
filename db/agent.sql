-- Read-only access of the AI agent (service ews-agent). Applied by db-migrate after schema.sql, with
--   psql -v agent_password="$AGENT_DB_PASSWORD" -f agent.sql
-- Role ews_agent can only SELECT from the views below (schema "agent"); it cannot read the base tables, customer data,
-- procedure logs or n8n, and every transaction is read-only. Without AGENT_DB_PASSWORD the role cannot log in and the
-- pipeline keeps using the single-call analysis.

CREATE SCHEMA IF NOT EXISTS agent;

CREATE OR REPLACE VIEW agent.racks AS
    SELECT rack_id, sensor_id, site, floor, hall, row_label, position FROM public.racks;
CREATE OR REPLACE VIEW agent.rack_readings AS
    SELECT sensor_id, recorded_at, site, hall, row_label, rack_id, temperature_c, humidity_pct FROM public.rack_readings;
CREATE OR REPLACE VIEW agent.runs AS
    SELECT id, created_at, source, battery_reports, genset_tests FROM public.runs;
CREATE OR REPLACE VIEW agent.findings AS
    SELECT id, created_at, module, asset, location, data_time, severity, risk_score, rules, facts, analysis, analysis_source,
           review_verdict, review_note, reviewed_at
    FROM public.findings;
CREATE OR REPLACE VIEW agent.finding_events AS
    SELECT finding_id, event, level, role, recorded_at FROM public.finding_events;
CREATE OR REPLACE VIEW agent.rca_reports AS
    SELECT finding_id, category, root_cause, corrective_action, preventive_action, status FROM public.rca_reports;
CREATE OR REPLACE VIEW agent.agent_traces AS
    SELECT id, finding_id, started_at, recorded_at, model, outcome, error, tool_calls, duration_ms, usage, steps FROM public.agent_traces;

SELECT 'CREATE ROLE ews_agent NOLOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ews_agent') \gexec
REVOKE ALL ON SCHEMA public FROM ews_agent;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ews_agent;
GRANT USAGE ON SCHEMA agent TO ews_agent;
GRANT SELECT ON ALL TABLES IN SCHEMA agent TO ews_agent;
ALTER ROLE ews_agent SET search_path = agent;
ALTER ROLE ews_agent SET default_transaction_read_only = on;
ALTER ROLE ews_agent SET statement_timeout = '15s';
ALTER ROLE ews_agent CONNECTION LIMIT 10;

-- Login only with a password from .env (AGENT_DB_PASSWORD).
SELECT CASE WHEN :'agent_password' = '' THEN 'ALTER ROLE ews_agent NOLOGIN PASSWORD NULL'
            ELSE format('ALTER ROLE ews_agent LOGIN PASSWORD %L', :'agent_password') END \gexec
