<script setup>
import { computed, inject, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { fetchDocuments } from '../api.js';
import { MODULE_LABEL, SEVERITY_LABEL, SEVERITY_STATUS_CLASS, formatDateTime } from '../format.js';
import SourceLabel from '../components/SourceLabel.vue';
import DocumentApproval from '../components/DocumentApproval.vue';
import { useDocuments } from '../composables/useDocuments.js';
import { locale, t } from '../i18n.js';

// Documents from Claude's knowledge base (n8n/knowledge/documents.json), aligned with SOP UMRO v2.
// Playbook cards and matrices are stored as sections; "?id=PB-U1" opens a document directly (link from an alarm).
const { findings } = inject('dashboard');
const route = useRoute();
const router = useRouter();

const DOCUMENT_TYPE_KEYS = ['SOP', 'MOP', 'EOP', 'STANDARD', 'DATASHEET', 'CATALOG'];
const documentType = (key) => ({ key, label: t(`documents.types.${key}.label`), name: t(`documents.types.${key}.name`) });
const PROCEDURE_TYPES = ['SOP', 'MOP', 'EOP'];

const documents = ref([]);
const errorMessage = ref('');
const searchText = ref('');
const moduleFilter = ref('all');
const selectedDocumentId = ref(null);
const moduleOptions = computed(() => [
  { value: 'all', label: t('documents.allModules') },
  ...['temperature', 'battery', 'genset'].map((value) => ({ value, label: MODULE_LABEL[value] })),
]);

/** Searchable plain text of a document, whether it has a content paragraph or sections. */
const documentText = (document) => document.content
  || document.sections.map((section) => `${section.title} ${section.text || section.steps.join(' ')}`).join(' ');

function selectDocument(documentId) {
  selectedDocumentId.value = documentId;
  if (route.query.id !== documentId) router.replace({ query: { id: documentId } });
}
watch(() => route.query.id, (documentId) => { if (documentId) selectedDocumentId.value = String(documentId); });

// After an approval the shared list (used by the tickets) and this page are both refreshed.
const { reload: reloadShared } = useDocuments();
async function refreshDocuments() {
  try {
    documents.value = await reloadShared();
  } catch (error) {
    errorMessage.value = error.message;
  }
}

onMounted(async () => {
  try {
    documents.value = await fetchDocuments();
    const requestedId = documents.value.some((document) => document.id === route.query.id) ? String(route.query.id) : null;
    selectedDocumentId.value = requestedId ?? documents.value.find((document) => document.type === 'SOP')?.id ?? documents.value[0]?.id;
  } catch (error) {
    errorMessage.value = error.message;
  }
});

const filteredDocuments = computed(() => {
  const query = searchText.value.trim().toLowerCase();
  return documents.value.filter((document) =>
    (moduleFilter.value === 'all' || document.modules.includes(moduleFilter.value))
    && (!query || `${document.id} ${document.title} ${documentText(document)}`.toLowerCase().includes(query)));
});
const documentGroups = computed(() => DOCUMENT_TYPE_KEYS.map(documentType)
  .map((type) => ({ ...type, documents: filteredDocuments.value.filter((document) => document.type === type.key) }))
  .filter((group) => group.documents.length));
const selectedDocument = computed(() => documents.value.find((document) => document.id === selectedDocumentId.value) ?? null);
const selectedType = computed(() => (selectedDocument.value ? documentType(selectedDocument.value.type) : null));

// Procedures read as numbered steps: one sentence per step.
const procedureSteps = computed(() => (selectedDocument.value?.content ? selectedDocument.value.content.split(/(?<=\.)\s+(?=[A-Z])/) : []));

// Recommendations that cite this document.
const citingFindings = computed(() => {
  const documentId = selectedDocument.value?.id;
  return documentId ? findings.value.filter((finding) => JSON.stringify(finding.analysis).includes(documentId)) : [];
});
</script>

<template>
  <main class="documents">
    <aside class="sidebar">
      <input v-model="searchText" type="search" :placeholder="t('documents.search')" :aria-label="t('documents.searchLabel')">
      <label class="module-filter">
        <span>{{ t('documents.module') }}</span>
        <select v-model="moduleFilter">
          <option v-for="option in moduleOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
      <p v-if="errorMessage" class="error">{{ t('documents.loadError') }}</p>
      <section v-for="group in documentGroups" :key="group.key">
        <h2 :title="group.name">{{ group.label }}</h2>
        <button
          v-for="document in group.documents"
          :key="document.id"
          type="button"
          class="document-row"
          :aria-current="document.id === selectedDocumentId"
          @click="selectDocument(document.id)"
        >
          <span class="title">{{ document.title }}</span>
          <span class="document-id">{{ document.id }}</span>
        </button>
      </section>
    </aside>

    <article v-if="selectedDocument" class="reader">
      <p class="eyebrow">{{ selectedType?.name }} <SourceLabel :kind="selectedDocument.status" /></p>
      <h1>{{ selectedDocument.title }}</h1>
      <p class="subtitle">{{ selectedDocument.id }}, {{ selectedDocument.modules.map((module) => MODULE_LABEL[module]).join(', ') }}</p>
      <DocumentApproval v-if="selectedDocument.control" :key="selectedDocument.id" :document="selectedDocument" @approved="refreshDocuments" />

      <p v-if="selectedDocument.status === 'placeholder'" class="callout">{{ t('documents.placeholder') }}</p>
      <p v-else-if="selectedDocument.status === 'summary'" class="callout info">{{ t('documents.summary') }}</p>
      <p v-if="locale !== 'id'" class="content-language" lang="en">{{ t('documents.contentLanguage') }}</p>

      <div v-if="selectedDocument.sections" class="sections">
        <section v-for="section in selectedDocument.sections" :key="section.title">
          <h2>{{ section.title }}</h2>
          <ol v-if="section.steps" class="steps">
            <li v-for="(step, index) in section.steps" :key="index">{{ step }}</li>
          </ol>
          <p v-else class="paragraph">{{ section.text }}</p>
        </section>
      </div>
      <ol v-else-if="PROCEDURE_TYPES.includes(selectedDocument.type)" class="steps">
        <li v-for="(step, index) in procedureSteps" :key="index">{{ step }}</li>
      </ol>
      <p v-else class="paragraph">{{ selectedDocument.content }}</p>

      <section v-if="citingFindings.length" class="citations">
        <h2>{{ t('documents.citedBy', { count: citingFindings.length }) }}</h2>
        <ul>
          <li v-for="finding in citingFindings.slice(0, 8)" :key="finding.id" :class="SEVERITY_STATUS_CLASS[finding.severity]">
            <RouterLink :to="{ path: '/monitoring', query: { finding: finding.id } }">
              <span class="status-dot" :title="SEVERITY_LABEL[finding.severity]" /> {{ finding.analysis.problem_name }}
            </RouterLink>
            <time>{{ formatDateTime(finding.created_at) }}</time>
          </li>
        </ul>
      </section>
    </article>
  </main>
</template>

<style scoped>
.content-language { margin: 0 0 14px; font: var(--text-footnote); color: var(--label-secondary); }
.documents { display: grid; grid-template-columns: 320px minmax(0, 1fr); gap: 16px; padding: 24px 24px 40px; align-items: start; max-width: 1320px; margin: 0 auto; }
/* Sidebar like the Notes app */
.sidebar { background: var(--bg-elevated); border-radius: var(--radius-card); box-shadow: var(--shadow-card); padding: 12px; position: sticky; top: 76px; max-height: calc(100vh - 100px); overflow: auto; }
input { width: 100%; }
/* Pop-up button (HIG): label and a native select with an up/down chevron. */
.module-filter { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 10px 2px 4px; font: var(--text-footnote); color: var(--label-secondary); }
select {
  flex: 1; max-width: 200px; appearance: none; -webkit-appearance: none; border: none; border-radius: 8px;
  padding: 5px 28px 5px 10px; font: 500 13px/18px var(--font-text); color: var(--label); cursor: pointer;
  background: var(--fill-tertiary) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='14' viewBox='0 0 10 14'%3E%3Cpath d='M2 5l3-3 3 3M2 9l3 3 3-3' fill='none' stroke='%238e8e93' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 10px center;
}
select:hover { background-color: var(--fill-secondary); }
select:focus-visible { outline: 2px solid var(--tint); outline-offset: 1px; }
h2 { font: 600 13px/18px var(--font-text); color: var(--label-secondary); margin: 16px 8px 4px; }
.document-row { width: 100%; text-align: left; display: flex; flex-direction: column; color: var(--label); background: transparent; padding: 7px 10px; border-radius: 8px; font-weight: 400; }
.document-row:hover:not(:disabled) { background: var(--fill-quaternary); }
.document-row[aria-current="true"] { background: var(--tint); color: var(--on-tint); }
.document-row[aria-current="true"] .document-id { color: color-mix(in srgb, var(--on-tint) 75%, transparent); }
.title { font: var(--text-subheadline); }
.document-id { font: var(--text-caption1); color: var(--label-secondary); }
.reader { background: var(--bg-elevated); border-radius: var(--radius-card); box-shadow: var(--shadow-card); padding: 28px 36px 36px; }
.eyebrow { margin: 0; font: var(--text-footnote); color: var(--label-secondary); display: flex; gap: 8px; align-items: center; }
h1 { margin: 4px 0; font: var(--text-title1); }
.subtitle { margin: 0 0 20px; font: var(--text-footnote); color: var(--label-secondary); }
.callout { margin: 0 0 20px; padding: 10px 14px; border-radius: 10px; font: var(--text-footnote); background: color-mix(in srgb, var(--yellow) 18%, transparent); }
.callout.info { background: color-mix(in srgb, var(--blue) 10%, transparent); }
.steps { margin: 0; padding-left: 22px; font: var(--text-body); line-height: 1.55; }
.steps li { margin: 8px 0; padding-left: 4px; }
.paragraph { font: var(--text-body); line-height: 1.6; margin: 0; }
/* Playbook card: one titled block per field, separated by hairlines */
.sections section { padding: 14px 0; border-top: .5px solid var(--separator); }
.sections section:first-child { border-top: none; padding-top: 0; }
.sections h2 { margin: 0 0 6px; font: var(--text-headline); color: var(--label); }
.citations { margin-top: 32px; padding-top: 16px; border-top: .5px solid var(--separator); }
.citations h2 { margin: 0 0 8px; }
.citations ul { list-style: none; padding: 0; margin: 0; }
.citations li { display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; font: var(--text-subheadline); }
.citations a { color: var(--label); text-decoration: none; display: inline-flex; align-items: center; gap: 6px; }
.citations a:hover { color: var(--tint); }
.citations time { font: var(--text-caption1); color: var(--label-secondary); white-space: nowrap; }
.error { color: var(--status-critical); font: var(--text-footnote); }
@media (max-width: 900px) { .documents { grid-template-columns: 1fr; } .sidebar { position: static; max-height: none; } }
</style>
