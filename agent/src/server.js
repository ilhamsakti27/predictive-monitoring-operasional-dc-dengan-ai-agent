// EWS agent service (internal port 8000, no port on the host).
//   GET  /health              status and configuration (no secrets)
//   POST /investigate         { finding } -> Investigator Agent; called by the n8n pipeline only (not proxied by nginx)
//   POST /copilot             { messages } -> Ops Copilot; the dashboard reaches it as /api/agent/copilot
//   GET  /trace/<finding id>  investigation trail of a finding; the dashboard reaches it as /api/agent/trace/<id>
const http = require('node:http');
const { Pool } = require('pg');
const { Anthropic } = require('@anthropic-ai/sdk');
const { loadConfig } = require('./config');
const { loadKnowledge } = require('./knowledge');
const { createToolbox } = require('./tools');
const { investigate } = require('./investigate');
const { askCopilot } = require('./copilot');

const config = loadConfig();
const knowledge = loadKnowledge(config.n8nDir);
const configured = { api_key: Boolean(config.apiKey), database: Boolean(config.db.password) };
const pool = configured.database
  ? new Pool({ ...config.db, max: 6, application_name: 'ews-agent', statement_timeout: 15000, connectionTimeoutMillis: 5000 })
  : null;
const db = { query: async (text, params = []) => (await pool.query(text, params)).rows };
const client = configured.api_key ? new Anthropic({ apiKey: config.apiKey, timeout: 120_000, maxRetries: 1 }) : null;

// At most `maxConcurrent` agent runs at a time (cost and rate limits); the others wait their turn.
let running = 0;
const waiting = [];
async function withSlot(task) {
  if (running >= config.maxConcurrent) await new Promise((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await task();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

function readJson(request, limitBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) { reject(Object.assign(new Error('request terlalu besar'), { status: 413 })); request.destroy(); return; }
      chunks.push(chunk);
    });
    request.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(Object.assign(new Error('JSON tidak valid'), { status: 400 })); }
    });
    request.on('error', reject);
  });
}

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

const notReady = () => {
  if (!config.enabled) return 'AI agent dimatikan (AGENT_ENABLED=off).';
  if (!configured.api_key) return 'ANTHROPIC_API_KEY kosong.';
  if (!configured.database) return 'AGENT_DB_PASSWORD kosong: agent belum punya akses baca database.';
  return null;
};

async function handle(request, response) {
  const url = new URL(request.url, 'http://agent');
  if (request.method === 'GET' && url.pathname === '/health') {
    return send(response, 200, { ok: true, enabled: config.enabled, ready: !notReady(), reason: notReady(), configured, model: config.model, effort: config.effort, max_steps: config.maxSteps });
  }

  if (request.method === 'POST' && url.pathname === '/investigate') {
    const reason = notReady();
    if (reason) return send(response, 200, { ok: false, error: reason, trace: null });
    const { finding } = await readJson(request, 2_000_000);
    if (!finding?.module || !finding?.asset) return send(response, 400, { ok: false, error: 'finding tidak lengkap' });
    const result = await withSlot(() => investigate({ finding, client, knowledge, toolbox: createToolbox({ db, knowledge }), config }));
    console.log(`[investigate] ${finding.module} ${finding.asset} ${result.ok ? 'ok' : `failed: ${result.error}`} `
      + `(${result.trace?.tool_calls ?? 0} tools, ${result.trace?.duration_ms ?? 0} ms)`);
    return send(response, 200, result);
  }

  if (request.method === 'POST' && url.pathname === '/copilot') {
    const reason = notReady();
    if (reason) return send(response, 503, { ok: false, error: reason });
    const { messages } = await readJson(request, 200_000);
    const result = await withSlot(() => askCopilot({ messages, client, toolbox: createToolbox({ db, knowledge }), config }));
    return send(response, result.ok ? 200 : 502, result);
  }

  const traceMatch = url.pathname.match(/^\/trace\/(\d+)$/);
  if (request.method === 'GET' && traceMatch) {
    if (!pool) return send(response, 503, { ok: false, error: notReady() });
    const traces = await db.query(`/* agent_traces */
      SELECT id, finding_id, started_at, recorded_at, model, outcome, error, tool_calls, duration_ms, usage, steps
      FROM agent_traces WHERE finding_id = $1 ORDER BY recorded_at`, [Number(traceMatch[1])]);
    return send(response, 200, { ok: true, traces });
  }

  return send(response, 404, { ok: false, error: 'not found' });
}

const server = http.createServer((request, response) => {
  handle(request, response).catch((error) => {
    console.error(`[${request.method} ${request.url}] ${error.message}`);
    if (!response.headersSent) send(response, error.status || 500, { ok: false, error: error.status ? error.message : 'kesalahan internal agent' });
  });
});
server.requestTimeout = 0; // investigations can take a few minutes; n8n and nginx enforce their own timeouts
server.listen(config.port, () => {
  console.log(`ews-agent on :${config.port} · model ${config.model} · effort ${config.effort} · max ${config.maxSteps} tools · ${notReady() || 'ready'}`);
});

const shutdown = () => server.close(() => (pool ? pool.end() : Promise.resolve()).finally(() => process.exit(0)));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
