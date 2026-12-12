// Manual tool-use loop on the Claude Messages API: ask, run the tools Claude asks for, send the results back, repeat
// until Claude answers. A manual loop (not the SDK tool runner) because every step is logged for the audit trail and the
// number of tool calls is capped (SOP-AI-01 guardrail).
const { summarizeResult } = require('./summaries');

const MAX_RESULT_CHARS = 20_000;     // one tool result sent back to Claude
const EXTRA_TURNS_AFTER_LIMIT = 2;   // turns allowed to write the answer once the tool budget is spent

class AgentError extends Error {
  constructor(code, message, trace) {
    super(message);
    this.code = code;
    this.trace = trace;
  }
}

const emptyUsage = () => ({ input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 });
function addUsage(total, usage = {}) {
  for (const key of Object.keys(total)) total[key] += Number(usage[key] || 0);
}

/**
 * Runs the loop. `params` is a complete beta Messages request except that `messages` grows as the loop goes.
 * `execute(name, input)` runs one tool and returns a JSON-serialisable result (or throws).
 * Returns { text, trace }: the final text of Claude's answer and the steps taken.
 */
async function runAgentLoop({ client, params, execute, maxToolCalls, deadlineAt, now = Date.now }) {
  const messages = [...params.messages];
  const trace = { iterations: 0, tool_calls: 0, usage: emptyUsage(), steps: [], stop_reason: null, model_used: null };
  let turnsAfterLimit = 0;

  while (true) {
    if (now() > deadlineAt) throw new AgentError('timeout', 'Batas waktu agent habis sebelum kesimpulan.', trace);
    let response;
    try {
      response = await client.beta.messages.create({ ...params, messages });
    } catch (error) {
      // API or network error (the SDK has already retried): keep the steps taken so far for the audit trail.
      throw new AgentError('api_error', `Claude API: ${String(error.message || error).slice(0, 200)}`, trace);
    }
    trace.iterations += 1;
    trace.stop_reason = response.stop_reason;
    trace.model_used = response.model;
    addUsage(trace.usage, response.usage);

    if (response.stop_reason === 'refusal') {
      throw new AgentError('refusal', `Claude menolak permintaan (${response.stop_details?.category || 'tanpa kategori'}).`, trace);
    }
    if (response.stop_reason === 'max_tokens') throw new AgentError('max_tokens', 'Jawaban terpotong (max_tokens).', trace);

    // The whole assistant turn goes back unchanged (thinking and fallback blocks included).
    messages.push({ role: 'assistant', content: response.content });
    if (response.stop_reason === 'pause_turn') continue;

    const calls = response.content.filter((block) => block.type === 'tool_use');
    if (response.stop_reason !== 'tool_use' || !calls.length) {
      const text = response.content.filter((block) => block.type === 'text').map((block) => block.text).join('');
      return { text, trace, messages };
    }

    if (trace.tool_calls >= maxToolCalls && ++turnsAfterLimit > EXTRA_TURNS_AFTER_LIMIT) {
      throw new AgentError('max_steps', `Agent tetap meminta tool setelah batas ${maxToolCalls} langkah.`, trace);
    }

    // Independent calls of one turn run together; all their results go back in a single user message.
    const results = await Promise.all(calls.map(async (call) => {
      if (trace.tool_calls >= maxToolCalls) {
        trace.steps.push({ step: null, tool: call.name, input: call.input, ok: false, skipped: true, summary: 'Tidak dijalankan: batas langkah tercapai.' });
        return {
          type: 'tool_result', tool_use_id: call.id, is_error: true,
          content: `Tool budget of ${maxToolCalls} calls is used up. Do not call more tools: write the final answer now from the evidence you have, and list what you could not check.`,
        };
      }
      trace.tool_calls += 1;
      const step = { step: trace.tool_calls, tool: call.name, input: call.input, ok: true };
      trace.steps.push(step);
      const started = now();
      try {
        const output = await execute(call.name, call.input);
        const text = JSON.stringify(output);
        step.ms = now() - started;
        step.summary = summarizeResult(call.name, output);
        step.result_chars = text.length;
        return { type: 'tool_result', tool_use_id: call.id, content: text.length > MAX_RESULT_CHARS ? `${text.slice(0, MAX_RESULT_CHARS)} [truncated]` : text };
      } catch (error) {
        step.ms = now() - started;
        step.ok = false;
        step.error = String(error.message || error).slice(0, 300);
        step.summary = `Gagal: ${step.error}`;
        return { type: 'tool_result', tool_use_id: call.id, is_error: true, content: `Error: ${step.error}` };
      }
    }));
    messages.push({ role: 'user', content: results });
  }
}

module.exports = { runAgentLoop, AgentError, emptyUsage };
