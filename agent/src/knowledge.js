// Shared knowledge of the EWS: the same files n8n uses, read from the repository folder n8n/ (mounted read-only in Docker).
// The agent runs the pipeline's own Code-node sources for asset records and analytics, so its tools give the same numbers
// as the ticket and the "Prediksi" page.
const fs = require('node:fs');
const path = require('node:path');

/** Source of an n8n Code node with every "/* @json:<file> *\/ []" replaced by n8n/knowledge/<file> (as n8n/bootstrap/build.js does). */
function codeSource(n8nDir, file) {
  return fs.readFileSync(path.join(n8nDir, 'code', file), 'utf8')
    .replace(/\/\* @json:([\w.-]+) \*\/ \[\]/g, (_, name) => fs.readFileSync(path.join(n8nDir, 'knowledge', name), 'utf8').trim());
}

/** SQL of one Postgres node in an n8n workflow, so the agent reads data exactly like the dashboard does. */
function workflowQuery(n8nDir, workflowFile, nodeName) {
  const workflow = JSON.parse(fs.readFileSync(path.join(n8nDir, 'workflows', workflowFile), 'utf8'));
  const node = workflow.nodes.find((item) => item.name === nodeName);
  if (!node?.parameters?.query) throw new Error(`query of "${nodeName}" not found in ${workflowFile}`);
  return node.parameters.query;
}

function loadKnowledge(n8nDir) {
  const readJson = (name) => JSON.parse(fs.readFileSync(path.join(n8nDir, 'knowledge', name), 'utf8'));
  const attachSource = codeSource(n8nDir, 'attach-asset-context.js');
  const analyticsSource = codeSource(n8nDir, 'analyze-assets.js');
  const requestSource = codeSource(n8nDir, 'build-claude-request.js');
  // A per-item Code node: $json in, { json } out.
  const runItem = (source, json) => new Function('$json', '$env', '$', source)(json, {}, () => ({ item: { json: {} } })).json;
  return {
    documents: readJson('documents.json'),
    assets: readJson('assets.json'),
    analyticsQuery: workflowQuery(n8nDir, 'ews-dashboard-api.json', 'Load analytics'),
    /** Asset record and procedures of a finding (attach-asset-context.js). */
    attachAssetContext: (finding) => runItem(attachSource, finding),
    /** Predictions, battery plan, lifecycle and PAC performance (analyze-assets.js) from one "Load analytics" row. */
    analyze: (row) => runItem(analyticsSource, row),
    /** Request of the single-call path (build-claude-request.js): its system prompt and output schema are reused. */
    singleCallRequest: (finding) => runItem(requestSource, finding).request_body,
  };
}

module.exports = { loadKnowledge, codeSource, workflowQuery };
