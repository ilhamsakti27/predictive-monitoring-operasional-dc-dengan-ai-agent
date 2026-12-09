import { ref } from 'vue';
import { fetchDocuments } from '../api.js';

// Knowledge documents (SOP/MOP/EOP), loaded once per page and shared: the ticket needs the approved EOP steps
// and their approval status. reload() refreshes every user after a document is approved.
const documents = ref([]);
let loading = null;

async function reload() {
  documents.value = await fetchDocuments();
  return documents.value;
}

export function useDocuments() {
  if (!loading) {
    loading = reload().catch(() => { loading = null; }); // retried by the next caller
  }
  const findDocument = (id) => documents.value.find((document) => document.id === id) || null;
  return { documents, findDocument, reload };
}
