<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { formatDuration, formatTime } from '../format.js';
import { t } from '../i18n.js';

// Execution record of one EOP on a ticket (SOP-PROC-01). The steps come verbatim from the approved document, not from
// the AI. Every action is appended to procedure_logs with time and names (performer and verifier: two-person rule);
// nothing can be edited or removed afterwards, so the record can back the incident report and the RCA.
const props = defineProps({
  findingId: { type: Number, required: true },
  procedureId: { type: String, required: true },
  document: { type: Object, default: null }, // null while the documents load
  log: { type: Array, required: true },      // this procedure's entries, oldest first
  save: { type: Function, required: true },  // appends one entry; resolves when saved and the ticket is refreshed
});

const OPERATOR_KEY = 'ews-operator';
const readOperator = () => { try { return localStorage.getItem(OPERATOR_KEY) || ''; } catch { return ''; } };
const actor = ref(readOperator());
const verifier = ref('');
const closeNote = ref('');
const exitConfirmed = ref(false);
const saving = ref(false);

const steps = computed(() => props.document?.sections?.find((section) => section.title === 'Langkah')?.steps || []);
const exitCriteria = computed(() => props.document?.sections?.find((section) => section.title === 'Kriteria selesai')?.text || '');
const startEntry = computed(() => props.log.find((entry) => entry.event === 'start'));
const closeEntry = computed(() => props.log.find((entry) => entry.event === 'close'));
const doneByStep = computed(() => new Map(props.log.filter((entry) => entry.event === 'step').map((entry) => [entry.step_no, entry])));
const doneCount = computed(() => steps.value.filter((_, index) => doneByStep.value.has(index + 1)).length);
const allDone = computed(() => steps.value.length > 0 && doneCount.value === steps.value.length);
// Closing with open steps needs a reason in the note.
const canClose = computed(() => exitConfirmed.value && (allDone.value || closeNote.value.trim().length > 0) && actor.value.trim());

const now = ref(Date.now());
let timer;
onMounted(() => { timer = setInterval(() => { now.value = Date.now(); }, 30000); });
onUnmounted(() => clearInterval(timer));
const minutesBetween = (from, to) => Math.max(0, Math.round((new Date(to) - new Date(from)) / 60000));
const elapsed = computed(() => startEntry.value && formatDuration(minutesBetween(startEntry.value.recorded_at, closeEntry.value?.recorded_at || now.value)));

async function record(event, extra = {}) {
  if (!actor.value.trim() || saving.value) return;
  try { localStorage.setItem(OPERATOR_KEY, actor.value.trim()); } catch { /* not remembered */ }
  saving.value = true;
  try {
    await props.save({
      finding_id: props.findingId, procedure_id: props.procedureId, event,
      actor: actor.value.trim(), verifier: verifier.value.trim(), ...extra,
    });
  } finally {
    saving.value = false;
  }
}
const people = (entry) => (entry.verifier ? t('procedureRun.byWithVerifier', { actor: entry.actor, verifier: entry.verifier }) : t('procedureRun.by', { actor: entry.actor }));
</script>

<template>
  <div class="run">
    <p v-if="!document" class="caption secondary">{{ t('procedureRun.loading') }}</p>

    <template v-else>
      <p class="status-line">
        <template v-if="closeEntry">
          <strong>{{ t('procedureRun.closed', { time: formatTime(closeEntry.recorded_at) }) }}</strong>
          · {{ people(closeEntry) }} · {{ t('procedureRun.duration', { duration: elapsed }) }} · {{ t('procedureRun.progress', { done: doneCount, total: steps.length }) }}
        </template>
        <template v-else-if="startEntry">
          <strong>{{ t('procedureRun.running', { time: formatTime(startEntry.recorded_at), duration: elapsed }) }}</strong>
          · {{ t('procedureRun.commander', { actor: startEntry.actor }) }} · {{ t('procedureRun.progress', { done: doneCount, total: steps.length }) }}
        </template>
        <template v-else>{{ t('procedureRun.notStarted') }}</template>
      </p>

      <div v-if="!closeEntry" class="people">
        <label>
          <span>{{ startEntry ? t('procedureRun.performer') : t('procedureRun.commanderLabel') }}</span>
          <input v-model="actor" type="text" maxlength="60" autocomplete="name" :placeholder="t('procedureRun.namePlaceholder')">
        </label>
        <label v-if="startEntry">
          <span>{{ t('procedureRun.verifier') }}</span>
          <input v-model="verifier" type="text" maxlength="60" :placeholder="t('procedureRun.verifierPlaceholder')">
        </label>
      </div>

      <button v-if="!startEntry" type="button" class="primary" :disabled="!actor.trim() || saving" @click="record('start')">
        {{ t('procedureRun.start') }}
      </button>

      <ol class="steps">
        <li v-for="(step, index) in steps" :key="index" :class="{ done: doneByStep.has(index + 1) }">
          <label>
            <input
              type="checkbox"
              :checked="doneByStep.has(index + 1)"
              :disabled="!startEntry || Boolean(closeEntry) || doneByStep.has(index + 1) || !actor.trim() || saving"
              @change="record('step', { step_no: index + 1 })"
            >
            <span>
              {{ step }}
              <span v-if="doneByStep.has(index + 1)" class="caption secondary">
                ✓ {{ formatTime(doneByStep.get(index + 1).recorded_at) }} · {{ people(doneByStep.get(index + 1)) }}
              </span>
            </span>
          </label>
        </li>
      </ol>

      <div v-if="startEntry && !closeEntry" class="close">
        <p class="caption"><strong>{{ t('procedureRun.exitCriteria') }}</strong> {{ exitCriteria }}</p>
        <label class="confirm"><input v-model="exitConfirmed" type="checkbox"> {{ t('procedureRun.exitConfirm') }}</label>
        <textarea v-model="closeNote" rows="2" maxlength="500" :placeholder="allDone ? t('procedureRun.notePlaceholder') : t('procedureRun.noteRequired')" />
        <button type="button" :disabled="!canClose || saving" @click="record('close', { note: closeNote.trim() })">{{ t('procedureRun.close') }}</button>
      </div>
      <p v-if="closeEntry?.note" class="caption secondary">{{ t('procedureRun.note', { note: closeEntry.note }) }}</p>
      <p class="caption secondary">{{ t('procedureRun.audit') }}</p>
    </template>
  </div>
</template>

<style scoped>
.run { display: flex; flex-direction: column; gap: 10px; padding: 4px 0 2px; }
p { margin: 0; }
.caption { font: var(--text-footnote); }
.status-line { font: var(--text-subheadline); }
.people { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px 12px; }
.people label { display: flex; flex-direction: column; gap: 4px; font: var(--text-footnote); color: var(--label-secondary); }
input[type="text"], textarea { font: var(--text-callout); color: var(--label); background: var(--fill-tertiary); border: 0; border-radius: 8px; padding: 7px 10px; }
textarea { resize: vertical; }
button.primary { align-self: flex-start; color: #fff; background: var(--tint); }
button:disabled { opacity: .45; cursor: default; }
.steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.steps li + li { border-top: .5px solid var(--separator); }
.steps label { display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 8px; padding: 8px 0; font: var(--text-subheadline); }
.steps input { margin: 2px 0 0; width: 16px; height: 16px; accent-color: var(--status-ok); }
.steps .caption { display: block; margin-top: 2px; }
.steps li.done > label > span { color: var(--label-secondary); }
.close { display: flex; flex-direction: column; gap: 8px; padding-top: 10px; border-top: .5px solid var(--separator); }
.confirm { display: flex; gap: 8px; align-items: center; font: var(--text-subheadline); }
.close button { align-self: flex-start; }
</style>
