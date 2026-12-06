import { createRouter, createWebHistory } from 'vue-router';
import HomeView from './views/HomeView.vue';
import MonitoringView from './views/MonitoringView.vue';
import DocumentsView from './views/DocumentsView.vue';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/monitoring', name: 'monitoring', component: MonitoringView },
    { path: '/documents', name: 'documents', component: DocumentsView },
    { path: '/dokumen', redirect: '/documents' },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

// Older notification links (`/#temuan-23`, `?temuan=23`) open the finding sheet on the monitoring page.
router.beforeEach((to) => {
  const hashMatch = to.hash.match(/^#temuan-(\d+)$/);
  if (hashMatch) return { name: 'monitoring', query: { finding: hashMatch[1] } };
  if (to.query.temuan) return { name: 'monitoring', query: { finding: to.query.temuan } };
  return true;
});

export default router;
