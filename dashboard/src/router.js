import { createRouter, createWebHistory } from 'vue-router';
import { isSupportedLocale, locale } from './i18n.js';
import HomeView from './views/HomeView.vue';
import MonitoringView from './views/MonitoringView.vue';
import DocumentsView from './views/DocumentsView.vue';
import StandardsView from './views/StandardsView.vue';
import CustomersView from './views/CustomersView.vue';
import PredictionsView from './views/PredictionsView.vue';
import CopilotView from './views/CopilotView.vue';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/monitoring', name: 'monitoring', component: MonitoringView },
    { path: '/documents', name: 'documents', component: DocumentsView },
    { path: '/standards', name: 'standards', component: StandardsView },
    { path: '/customers', name: 'customers', component: CustomersView },
    { path: '/predictions', name: 'predictions', component: PredictionsView },
    { path: '/copilot', name: 'copilot', component: CopilotView },
    { path: '/prediksi', redirect: '/predictions' },
    { path: '/pelanggan', redirect: '/customers' },
    { path: '/reports', redirect: (to) => ({ path: '/customers', query: to.query }) },
    { path: '/laporan', redirect: '/customers' },
    { path: '/standar', redirect: '/standards' },
    { path: '/dokumen', redirect: '/documents' },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

// Older notification links (`/#temuan-23`, `?temuan=23`) open the finding sheet on the monitoring page.
router.beforeEach((to) => {
  // "?lang=en" in a shared link opens any page in that language (the choice is then stored).
  if (isSupportedLocale(to.query.lang)) locale.value = to.query.lang;
  const hashMatch = to.hash.match(/^#temuan-(\d+)$/);
  if (hashMatch) return { name: 'monitoring', query: { finding: hashMatch[1] } };
  if (to.query.temuan) return { name: 'monitoring', query: { finding: to.query.temuan } };
  return true;
});

export default router;
