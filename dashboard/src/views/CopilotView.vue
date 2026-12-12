<script setup>
import { computed, nextTick, ref } from 'vue';
import { askCopilot } from '../api.js';
import { useCopilotConversation } from '../composables/useCopilotConversation.js';
import { locale, t } from '../i18n.js';

// Ops Copilot: the on-shift team asks the AI agent about the site in plain language. The agent looks the answer up
// with read-only tools (alarms, sensors, forecasts, assets, SOP) and names its sources; it cannot change anything.
const conversation = useCopilotConversation();
const draft = ref('');
const busy = ref(false);
const error = ref('');
const list = ref(null);

const SUGGESTIONS = {
  id: [
    'Alarm apa saja yang belum ditanggapi dalam 24 jam terakhir?',
    'Aset mana yang paling berisiko dalam 30 hari ke depan?',
    'Bagaimana kondisi pendinginan hall H3 sekarang?',
    'Buatkan ringkasan serah terima shift dari alarm 12 jam terakhir.',
  ],
  en: [
    'Which alarms have not been acknowledged in the last 24 hours?',
    'Which assets are most at risk in the next 30 days?',
    'How is the cooling of hall H3 doing right now?',
    'Draft a shift handover from the alarms of the last 12 hours.',
  ],
};
const suggestions = computed(() => SUGGESTIONS[locale.value] || SUGGESTIONS.id);

const toolLabel = (name) => {
  const label = t(`agent.tools.${name}`);
  return label.startsWith('agent.') ? name : label;
};

async function scrollToEnd() {
  await nextTick();
  list.value?.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

async function send(text = draft.value) {
  const question = String(text || '').trim();
  if (!question || busy.value) return;
  conversation.value.push({ role: 'user', content: question });
  draft.value = '';
  error.value = '';
  busy.value = true;
  scrollToEnd();
  try {
    const history = conversation.value.map(({ role, content }) => ({ role, content }));
    const answer = await askCopilot(history);
    conversation.value.push({ role: 'assistant', content: answer.reply, tools: answer.tools_used || [] });
  } catch (requestError) {
    // The question stays in the list; it is not sent again with the next one.
    conversation.value.pop();
    draft.value = question;
    error.value = /429/.test(requestError.message) ? t('copilot.rateLimited') : t('copilot.failed', { error: requestError.message });
  } finally {
    busy.value = false;
    scrollToEnd();
  }
}

function onKeydown(event) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    send();
  }
}

const clear = () => { conversation.value = []; error.value = ''; };
</script>

<template>
  <main class="copilot">
    <header class="page-header">
      <div>
        <h1>{{ t('copilot.title') }}</h1>
        <p>{{ t('copilot.lead') }}</p>
      </div>
      <button v-if="conversation.length" type="button" class="plain" :disabled="busy" @click="clear">{{ t('copilot.clear') }}</button>
    </header>

    <section class="chat" :aria-busy="busy">
      <div v-if="!conversation.length" class="empty">
        <p class="secondary">{{ t('copilot.tryAsking') }}</p>
        <div class="suggestions">
          <button v-for="suggestion in suggestions" :key="suggestion" type="button" class="suggestion" @click="send(suggestion)">{{ suggestion }}</button>
        </div>
      </div>

      <ol ref="list" class="messages" aria-live="polite">
        <li v-for="(message, index) in conversation" :key="index" :class="['message', message.role]">
          <p class="bubble">{{ message.content }}</p>
          <details v-if="message.tools?.length" class="tools">
            <summary>{{ t('copilot.checked', { count: message.tools.length }) }}</summary>
            <ul>
              <li v-for="(tool, toolIndex) in message.tools" :key="toolIndex" :class="{ failed: tool.ok === false }">
                <span class="tool-name">{{ toolLabel(tool.tool) }}</span> {{ tool.summary }}
              </li>
            </ul>
          </details>
        </li>
        <li v-if="busy" class="message assistant thinking">
          <p class="bubble secondary">{{ t('copilot.thinking') }}</p>
        </li>
      </ol>

      <p v-if="error" class="error" role="alert">{{ error }}</p>

      <form class="composer" @submit.prevent="send()">
        <textarea
          v-model="draft"
          rows="2"
          maxlength="1500"
          :placeholder="t('copilot.placeholder')"
          :aria-label="t('copilot.placeholder')"
          :disabled="busy"
          @keydown="onKeydown"
        />
        <button type="submit" class="send" :disabled="busy || !draft.trim()">{{ t('copilot.send') }}</button>
      </form>
      <p class="footnote">{{ t('copilot.footnote') }}</p>
    </section>
  </main>
</template>

<style scoped>
.copilot { max-width: 860px; margin: 0 auto; padding: 28px 24px 48px; }
.page-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.page-header h1 { margin: 0; font: var(--text-large-title); letter-spacing: -.01em; }
.page-header p { margin: 4px 0 0; font: var(--text-body); color: var(--label-secondary); }
.plain { background: transparent; color: var(--tint); font: var(--text-subheadline); padding: 6px 4px; }

.chat { background: var(--bg-elevated); border-radius: var(--radius-card); box-shadow: var(--shadow-card); padding: 20px; display: flex; flex-direction: column; gap: 14px; }
.empty .secondary { margin: 0 0 10px; font: var(--text-subheadline); }
.secondary { color: var(--label-secondary); }
.suggestions { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 8px; }
.suggestion { text-align: left; padding: 10px 12px; border-radius: var(--radius-control); background: var(--fill-quaternary); color: var(--label); font: var(--text-subheadline); }
.suggestion:hover { background: var(--fill-tertiary); }

.messages { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.message { display: flex; flex-direction: column; gap: 4px; max-width: 88%; }
.message.user { align-self: flex-end; align-items: flex-end; }
.bubble { margin: 0; padding: 10px 14px; border-radius: 16px; white-space: pre-wrap; overflow-wrap: anywhere; font: var(--text-callout); }
.user .bubble { background: var(--tint); color: var(--on-tint); border-bottom-right-radius: 6px; }
.assistant .bubble { background: var(--bg-tertiary); border-bottom-left-radius: 6px; }
.thinking .bubble { font-style: italic; }
.tools { margin-left: 6px; font: var(--text-footnote); }
.tools summary { color: var(--tint); cursor: pointer; }
.tools ul { margin: 6px 0 0; padding-left: 18px; color: var(--label-secondary); }
.tools li + li { margin-top: 3px; }
.tools li.failed { color: var(--status-critical); }
.tool-name { font-weight: 600; color: var(--label); }

.error { margin: 0; color: var(--status-critical); font: var(--text-subheadline); }
.composer { display: flex; gap: 10px; align-items: flex-end; }
.composer textarea {
  flex: 1; resize: vertical; min-height: 44px; padding: 10px 12px; border-radius: var(--radius-control);
  border: .5px solid var(--separator); background: var(--bg-grouped); color: var(--label); font: var(--text-callout);
}
.send { padding: 10px 18px; border-radius: var(--radius-control); background: var(--tint); color: var(--on-tint); font: 600 15px/20px var(--font-text); }
.send:disabled { opacity: .4; }
.footnote { margin: 0; font: var(--text-caption1); color: var(--label-secondary); }
@media (max-width: 560px) { .message { max-width: 100%; } }
</style>
