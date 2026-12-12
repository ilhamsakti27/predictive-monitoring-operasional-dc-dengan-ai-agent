<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { exportUrl } from '../api.js';
import { formatDateTime, formatDay } from '../format.js';
import { t } from '../i18n.js';

// Root-cause analysis of one ticket (SOP-RCA-01): 5-Why down to the root cause, its category, and the corrective
// and preventive action (CAPA) with an owner and a due date. A draft can be edited; once final it is locked.
// onSave(rca) is awaited. The evidence (sensor readings around the alarm, EOP record) can be downloaded as CSV.
const props = defineProps({
  finding: { type: Object, required: true },
  onSave: { type: Function, required: true },
});

const CATEGORIES = ['equipment', 'maintenance', 'process', 'human', 'environment', 'design', 'utility', 'sensor'];
const STORAGE_KEY = 'ews-operator';
const storedName = () => { try { return localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; } };
const existing = computed(() => props.finding.rca || null);
const isFinal = computed(() => existing.value?.status === 'final');

const form = reactive({ category: '', whys: [''], root_cause: '', corrective_action: '', preventive_action: '', action_owner: '', action_due: '', author: storedName() });
function fill() {
  const rca = existing.value;
  Object.assign(form, rca
    ? { category: rca.category, whys: [...(rca.whys || [''])], root_cause: rca.root_cause || '', corrective_action: rca.corrective_action || '', preventive_action: rca.preventive_action || '',
        action_owner: rca.action_owner || '', action_due: rca.action_due ? String(rca.action_due).slice(0, 10) : '', author: rca.author || storedName() }
    : { category: '', whys: [''], root_cause: '', corrective_action: '', preventive_action: '', action_owner: '', action_due: '', author: storedName() });
}
fill();
watch(() => props.finding.id, fill);
watch(() => existing.value?.revision, fill);

const confirmFinal = ref(false);
const saving = ref('');
const error = ref('');
const savedAt = ref('');
const whys = computed(() => form.whys.map((why) => why.trim()).filter(Boolean));
const canDraft = computed(() => form.category && whys.value.length && form.root_cause.trim() && form.author.trim());
const canFinal = computed(() => canDraft.value && form.corrective_action.trim() && form.preventive_action.trim() && confirmFinal.value);

async function save(status) {
  if ((status === 'final' ? !canFinal.value : !canDraft.value) || saving.value) return;
  saving.value = status;
  error.value = '';
  try {
    try { localStorage.setItem(STORAGE_KEY, form.author.trim()); } catch { /* private mode */ }
    await props.onSave({ finding_id: Number(props.finding.id), ...form, whys: whys.value, action_due: form.action_due || null, status });
    savedAt.value = new Date().toISOString();
    confirmFinal.value = false;
  } catch (failure) {
    error.value = failure.message;
  } finally {
    saving.value = '';
  }
}
const addWhy = () => { if (form.whys.length < 5) form.whys.push(''); };
const removeWhy = (index) => { form.whys.splice(index, 1); if (!form.whys.length) form.whys.push(''); };

// Evidence downloads: 12 hours of readings before the alarm (rack sensors) and the response record of that day.
const day = (date) => new Date(date.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
const created = computed(() => new Date(props.finding.created_at));
const readingsLink = computed(() => (props.finding.module === 'temperature'
  ? exportUrl({ dataset: 'readings', sensor_id: props.finding.asset, from: day(new Date(created.value.getTime() - 12 * 3600e3)), to: day(created.value) })
  : null));
const recordLink = computed(() => exportUrl({ dataset: 'procedure_logs', from: day(created.value), to: day(new Date(created.value.getTime() + 864e5)) }));
const eventsLink = computed(() => exportUrl({ dataset: 'events', from: day(created.value), to: day(new Date(created.value.getTime() + 864e5)) }));
</script>

<template>
  <div class="rca">
    <template v-if="isFinal">
      <p class="final"><span class="status-dot" /> {{ t('rca.finalBy', { author: existing.author, time: formatDateTime(existing.finalized_at) }) }}</p>
      <dl class="summary">
        <div><dt>{{ t('rca.category') }}</dt><dd>{{ t(`rca.categories.${existing.category}`) }}</dd></div>
        <div class="wide"><dt>{{ t('rca.whys') }}</dt><dd><ol class="why-list"><li v-for="(why, index) in existing.whys" :key="index">{{ why }}</li></ol></dd></div>
        <div class="wide"><dt>{{ t('rca.rootCause') }}</dt><dd>{{ existing.root_cause }}</dd></div>
        <div class="wide"><dt>{{ t('rca.corrective') }}</dt><dd>{{ existing.corrective_action }}</dd></div>
        <div class="wide"><dt>{{ t('rca.preventive') }}</dt><dd>{{ existing.preventive_action }}</dd></div>
        <div><dt>{{ t('rca.owner') }}</dt><dd>{{ existing.action_owner || '–' }}</dd></div>
        <div><dt>{{ t('rca.due') }}</dt><dd>{{ existing.action_due ? formatDay(String(existing.action_due).slice(0, 10)) : '–' }}</dd></div>
      </dl>
    </template>

    <form v-else class="form" @submit.prevent="save('draft')">
      <p class="lead">{{ existing ? t('rca.draftBy', { author: existing.author, revision: existing.revision, time: formatDateTime(existing.updated_at) }) : t('rca.lead') }}</p>
      <label class="field">
        <span>{{ t('rca.category') }}</span>
        <select v-model="form.category" required>
          <option value="" disabled>{{ t('rca.choose') }}</option>
          <option v-for="category in CATEGORIES" :key="category" :value="category">{{ t(`rca.categories.${category}`) }}</option>
        </select>
      </label>
      <fieldset class="field">
        <legend>{{ t('rca.whys') }}</legend>
        <div v-for="(why, index) in form.whys" :key="index" class="why">
          <span class="why-number" aria-hidden="true">{{ index + 1 }}</span>
          <input v-model="form.whys[index]" type="text" maxlength="300" :placeholder="index === 0 ? t('rca.firstWhy', { problem: finding.analysis.problem_name }) : t('rca.nextWhy')" :aria-label="t('rca.whyLabel', { number: index + 1 })">
          <button v-if="form.whys.length > 1" type="button" class="plain remove" :aria-label="t('rca.removeWhy', { number: index + 1 })" @click="removeWhy(index)">✕</button>
        </div>
        <button v-if="form.whys.length < 5" type="button" class="plain add" @click="addWhy">{{ t('rca.addWhy') }}</button>
      </fieldset>
      <label class="field"><span>{{ t('rca.rootCause') }}</span><textarea v-model="form.root_cause" rows="2" maxlength="600" required :placeholder="t('rca.rootCausePlaceholder')" /></label>
      <label class="field"><span>{{ t('rca.corrective') }}</span><textarea v-model="form.corrective_action" rows="2" maxlength="600" :placeholder="t('rca.correctivePlaceholder')" /></label>
      <label class="field"><span>{{ t('rca.preventive') }}</span><textarea v-model="form.preventive_action" rows="2" maxlength="600" :placeholder="t('rca.preventivePlaceholder')" /></label>
      <div class="pair">
        <label class="field"><span>{{ t('rca.owner') }}</span><input v-model="form.action_owner" type="text" maxlength="80" :placeholder="t('rca.ownerPlaceholder')"></label>
        <label class="field"><span>{{ t('rca.due') }}</span><input v-model="form.action_due" type="date"></label>
      </div>
      <label class="field"><span>{{ t('rca.author') }}</span><input v-model="form.author" type="text" maxlength="80" required :placeholder="t('rca.authorPlaceholder')"></label>

      <div class="actions">
        <button type="submit" :disabled="!canDraft || Boolean(saving)">{{ saving === 'draft' ? t('rca.saving') : t('rca.saveDraft') }}</button>
        <label class="confirm"><input v-model="confirmFinal" type="checkbox"> {{ t('rca.confirmFinal') }}</label>
        <button type="button" class="primary" :disabled="!canFinal || Boolean(saving)" @click="save('final')">{{ saving === 'final' ? t('rca.saving') : t('rca.finalize') }}</button>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-else-if="savedAt" class="saved" role="status">{{ t('rca.saved') }}</p>
    </form>

    <div class="evidence">
      <span class="caption">{{ t('rca.evidence') }}</span>
      <a v-if="readingsLink" :href="readingsLink" download>{{ t('rca.downloadReadings') }}</a>
      <a :href="recordLink" download>{{ t('rca.downloadRecord') }}</a>
      <a :href="eventsLink" download>{{ t('rca.downloadEvents') }}</a>
    </div>
  </div>
</template>

<style scoped>
.rca { display: flex; flex-direction: column; gap: 12px; }
.lead { margin: 0; font: var(--text-footnote); color: var(--label-secondary); }
.form { display: flex; flex-direction: column; gap: 10px; }
.field { display: flex; flex-direction: column; gap: 4px; border: 0; padding: 0; margin: 0; min-width: 0; }
.field > span, legend { font: 600 13px/18px var(--font-text); color: var(--label-secondary); padding: 0; }
.why { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; gap: 8px; align-items: center; margin-top: 4px; }
.why-number { font: 600 13px/18px var(--font-text); color: var(--label-secondary); font-variant-numeric: tabular-nums; }
.remove { color: var(--label-secondary); font-size: 12px; }
.add { align-self: flex-start; margin-top: 4px; font-size: 13px; }
.pair { display: grid; grid-template-columns: minmax(0, 1fr) 170px; gap: 10px; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 4px; }
.confirm { display: flex; align-items: center; gap: 6px; font: var(--text-footnote); color: var(--label-secondary); margin-left: auto; }
.error { margin: 0; font: var(--text-footnote); color: var(--status-critical); }
.saved { margin: 0; font: var(--text-footnote); color: var(--status-ok); }
.final { margin: 0; font: 600 15px/20px var(--font-text); --status-color: var(--status-ok); color: var(--status-color); }
.summary { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 20px; margin: 0; }
.summary .wide { grid-column: 1 / -1; }
dt { font: var(--text-footnote); color: var(--label-secondary); }
dd { margin: 2px 0 0; font: var(--text-subheadline); }
.why-list { margin: 0; padding-left: 18px; }
.evidence { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: baseline; padding-top: 10px; border-top: .5px solid var(--separator); font: var(--text-footnote); }
.evidence a { color: var(--tint); text-decoration: none; font-weight: 500; }
.caption { color: var(--label-secondary); }
@media (max-width: 560px) { .pair { grid-template-columns: 1fr; } .confirm { margin-left: 0; } }
</style>
