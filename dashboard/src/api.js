// API client. Every endpoint is an n8n webhook, proxied under /api by nginx (Docker) or Vite (npm run dev).
async function request(path, options = {}) {
  const response = await fetch(`/api${path}`, { headers: { 'Content-Type': 'application/json' }, ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || `HTTP ${response.status}`);
  return body;
}

/** { run, racks, findings }: latest run, current rack readings with a 6-hour trend, recent findings. */
export const fetchDashboard = () => request('/dashboard');

/** { points: [{ t, temperature_c, humidity_pct }], stats } for one rack sensor over the last `hours`. */
export const fetchRackHistory = (sensorId, hours) =>
  request(`/rack-history?${new URLSearchParams({ sensor_id: sensorId, hours: String(hours) })}`);

export const fetchDocuments = () => request('/documents');

/** verdict: 'correct' | 'incorrect' */
export const submitReview = (findingId, verdict, note) =>
  request('/review', { method: 'POST', body: JSON.stringify({ id: findingId, verdict, note }) });

/** scenario: { temperature, humidity, battery, genset }, each 'normal' | 'warning' | 'critical' */
export const startSimulation = (scenario) =>
  request('/simulate', { method: 'POST', body: JSON.stringify({ scenario }) });
