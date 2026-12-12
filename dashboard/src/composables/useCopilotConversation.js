import { ref } from 'vue';

// The Ops Copilot conversation of this browser tab: kept while switching pages, gone when the tab closes.
// Only the question and answer texts are sent back to the agent; nothing is stored on the server.
const conversation = ref([]);

export const useCopilotConversation = () => conversation;
