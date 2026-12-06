// Prepares the n8n import files from the repository and the environment (.env):
// 1. credentials.json: Postgres, SMTP, Anthropic and WAHA credentials (values from environment variables).
// 2. workflows/*.json: every "@code:<file>" placeholder is replaced by n8n/code/<file>, and every
//    "/* @json:<file> */ []" inside that code by n8n/knowledge/<file>.
// Run by the n8n-init service before `n8n import:*`.
const fs = require('fs');
const path = require('path');

const N8N_DIR = path.resolve(__dirname, '..');
const OUTPUT_DIR = process.argv[2] || '/tmp/ews-import';
const env = process.env;

function buildCredentials() {
  return [
    {
      id: 'ewsPostgresCred1',
      name: 'EWS Postgres',
      type: 'postgres',
      data: {
        host: env.POSTGRES_HOST || 'postgres',
        port: Number(env.POSTGRES_PORT || 5432),
        database: env.EWS_DB || 'ews',
        user: env.POSTGRES_USER,
        password: env.POSTGRES_PASSWORD,
        ssl: 'disable',
      },
    },
    {
      id: 'ewsSmtpCred00001',
      name: 'EWS SMTP',
      type: 'smtp',
      data: {
        host: env.SMTP_HOST || 'mailpit',
        port: Number(env.SMTP_PORT || 1025),
        secure: env.SMTP_SECURE === 'true',
        user: env.SMTP_USER || '',
        password: env.SMTP_PASS || '',
      },
    },
    {
      id: 'ewsAnthropicKey1',
      name: 'Anthropic API key',
      type: 'httpHeaderAuth',
      data: { name: 'x-api-key', value: env.ANTHROPIC_API_KEY || '' },
    },
    {
      id: 'ewsWahaApiKey01',
      name: 'WAHA API key',
      type: 'httpHeaderAuth',
      data: { name: 'X-Api-Key', value: env.WAHA_API_KEY || '' },
    },
  ];
}

const inlineKnowledgeFiles = (source) =>
  source.replace(/\/\* @json:([\w.-]+) \*\/ \[\]/g, (_, fileName) =>
    fs.readFileSync(path.join(N8N_DIR, 'knowledge', fileName), 'utf8').trim());

function renderWorkflow(workflowPath) {
  const workflow = JSON.parse(fs.readFileSync(workflowPath, 'utf8'));
  for (const node of workflow.nodes) {
    const jsCode = node.parameters && node.parameters.jsCode;
    if (typeof jsCode === 'string' && jsCode.startsWith('@code:')) {
      const codePath = path.join(N8N_DIR, 'code', jsCode.slice('@code:'.length));
      node.parameters.jsCode = inlineKnowledgeFiles(fs.readFileSync(codePath, 'utf8'));
    }
  }
  return workflow;
}

// Configuration that would make notifications fail silently (notification nodes never stop the pipeline).
if ((env.SMTP_HOST || 'mailpit') !== 'mailpit' && !(env.SMTP_USER && env.SMTP_PASS)) {
  console.warn(`WARNING: SMTP_HOST=${env.SMTP_HOST} but SMTP_USER/SMTP_PASS are empty. Emails will be rejected (530).`);
}
if (!env.ANTHROPIC_API_KEY) console.warn('WARNING: ANTHROPIC_API_KEY is empty. Recommendations will use the SOP template.');

fs.mkdirSync(path.join(OUTPUT_DIR, 'workflows'), { recursive: true });
fs.writeFileSync(path.join(OUTPUT_DIR, 'credentials.json'), JSON.stringify(buildCredentials()));
for (const fileName of fs.readdirSync(path.join(N8N_DIR, 'workflows')).filter((name) => name.endsWith('.json'))) {
  const workflow = renderWorkflow(path.join(N8N_DIR, 'workflows', fileName));
  fs.writeFileSync(path.join(OUTPUT_DIR, 'workflows', fileName), JSON.stringify(workflow));
  console.log(`ready to import: ${workflow.name} (${workflow.id})`);
}
