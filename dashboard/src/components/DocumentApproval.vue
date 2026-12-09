<script setup>
import { computed, ref } from 'vue';
import { approveDocument } from '../api.js';
import { formatDateTime } from '../format.js';
import { t } from '../i18n.js';

// Document control (ISO 9001 §7.5) of one procedure: the current revision is either approved (who, role, when) or a
// draft that may not be used as the official procedure. The approver confirms having reviewed this revision; the
// approval is append-only. Until login (SSO) is connected, the approver types their name.
const props = defineProps({ document: { type: Object, required: true } });
const emit = defineEmits(['approved']);

const ROLES = ['UMRO Lead', 'Site Manager', 'Head of DC Operations'];
const STORAGE_KEY = 'ews-operator';
const control = computed(() => props.document.control);
const open = ref(false);
const approver = ref((() => { try { return localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; } })());
const role = ref('UMRO Lead');
const note = ref('');
const confirmed = ref(false);
const saving = ref(false);
const error = ref('');
const canApprove = computed(() => approver.value.trim() && confirmed.value && !saving.value);

async function approve() {
  if (!canApprove.value) return;
  saving.value = true;
  error.value = '';
  try {
    await approveDocument({ document_id: props.document.id, revision: control.value.revision, approver: approver.value.trim(), role: role.value, note: note.value.trim(), confirmed: true });
    try { localStorage.setItem(STORAGE_KEY, approver.value.trim()); } catch { /* private mode */ }
    open.value = false;
    emit('approved');
  } catch (failure) {
    error.value = failure.message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div :class="['approval', control.status]">
    <div class="status-line">
      <span class="badge">{{ control.status === 'approved' ? t('approval.approved', { revision: control.revision }) : t('approval.draft', { revision: control.revision }) }}</span>
      <span v-if="control.approval" class="who">{{ t('approval.by', { approver: control.approval.approver, role: control.approval.role, time: formatDateTime(control.approval.recorded_at) }) }}</span>
      <span v-else class="who">{{ t('approval.pending') }}</span>
      <button v-if="!control.approval && !open" type="button" class="primary" @click="open = true">{{ t('approval.start') }}</button>
    </div>
    <p v-if="control.approval?.note" class="note">{{ control.approval.note }}</p>
    <form v-if="open" class="form" @submit.prevent="approve">
      <div class="pair">
        <label class="field"><span>{{ t('approval.approver') }}</span><input v-model="approver" type="text" maxlength="80" required :placeholder="t('approval.approverPlaceholder')"></label>
        <label class="field"><span>{{ t('approval.role') }}</span>
          <select v-model="role"><option v-for="item in ROLES" :key="item" :value="item">{{ item }}</option></select>
        </label>
      </div>
      <label class="field"><span>{{ t('approval.note') }}</span><input v-model="note" type="text" maxlength="300" :placeholder="t('approval.notePlaceholder')"></label>
      <label class="confirm"><input v-model="confirmed" type="checkbox"> {{ t('approval.confirm', { revision: control.revision }) }}</label>
      <div class="actions">
        <button type="button" @click="open = false">{{ t('approval.cancel') }}</button>
        <button type="submit" class="primary" :disabled="!canApprove">{{ saving ? t('approval.saving') : t('approval.submit') }}</button>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p class="caption">{{ t('approval.ssoNote') }}</p>
    </form>
  </div>
</template>

<style scoped>
.approval { margin: 0 0 20px; padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, var(--status-warning) 10%, transparent); display: flex; flex-direction: column; gap: 8px; }
.approval.approved { background: color-mix(in srgb, var(--status-ok) 10%, transparent); }
.status-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.badge { font: 600 13px/18px var(--font-text); color: var(--status-warning); }
.approved .badge { color: var(--status-ok); }
.who { font: var(--text-footnote); color: var(--label-secondary); flex: 1; min-width: 200px; }
.status-line .primary { padding: 5px 12px; font-size: 13px; }
.note { margin: 0; font: var(--text-footnote); }
.form { display: flex; flex-direction: column; gap: 10px; padding-top: 6px; border-top: .5px solid var(--separator); }
.pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
.field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.field > span { font: 500 12px/16px var(--font-text); color: var(--label-secondary); }
.field select { max-width: none; }
.confirm { display: flex; align-items: flex-start; gap: 8px; font: var(--text-footnote); }
.confirm input { margin-top: 1px; flex-shrink: 0; }
.actions { display: flex; gap: 8px; justify-content: flex-end; }
.error { margin: 0; font: var(--text-footnote); color: var(--status-critical); }
.caption { margin: 0; font: var(--text-caption1); color: var(--label-secondary); }
@media (max-width: 560px) { .pair { grid-template-columns: 1fr; } }
</style>
