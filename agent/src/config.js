// Configuration from the environment (.env via docker-compose.yml). Secrets are read here and never logged.
const path = require('node:path');

const env = process.env;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const effortOf = (value, fallback) => (EFFORTS.includes(value) ? value : fallback);
const intOf = (value, fallback, min, max) => {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

function loadConfig() {
  const baseEffort = effortOf(env.CLAUDE_EFFORT, 'low');
  return {
    port: intOf(env.PORT, 8000, 1, 65535),
    // on (default) | off: with "off" n8n uses the single-call path and the copilot answers 503.
    enabled: (env.AGENT_ENABLED || 'on').toLowerCase() !== 'off',
    model: env.AGENT_MODEL || env.CLAUDE_MODEL || 'claude-opus-5-5',
    effort: effortOf(env.AGENT_EFFORT, baseEffort),
    copilotEffort: effortOf(env.COPILOT_EFFORT, effortOf(env.AGENT_EFFORT, baseEffort)),
    maxSteps: intOf(env.AGENT_MAX_STEPS, 8, 1, 15),
    timeoutMs: intOf(env.AGENT_TIMEOUT_SECONDS, 150, 30, 600) * 1000,
    maxConcurrent: intOf(env.AGENT_MAX_CONCURRENT, 4, 1, 16),
    apiKey: env.ANTHROPIC_API_KEY || '',
    db: {
      host: env.PGHOST || 'postgres',
      port: intOf(env.PGPORT, 5432, 1, 65535),
      database: env.PGDATABASE || 'ews',
      user: env.AGENT_DB_USER || 'ews_agent',
      password: env.AGENT_DB_PASSWORD || '',
    },
    n8nDir: env.EWS_N8N_DIR || path.resolve(__dirname, '..', '..', 'n8n'),
  };
}

module.exports = { loadConfig };
