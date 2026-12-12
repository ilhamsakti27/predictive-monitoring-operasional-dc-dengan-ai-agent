import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// `npm run dev` proxies /api to the local n8n webhooks, the same as nginx in Docker.
// /api/agent goes to the AI agent service; it has no host port, so for dev publish it (e.g. 127.0.0.1:8000:8000).
export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api/agent': {
        target: 'http://localhost:8000',
        rewrite: (path) => path.replace(/^\/api\/agent/, ''),
      },
      '/api': {
        target: 'http://localhost:5678',
        rewrite: (path) => path.replace(/^\/api/, '/webhook/ews'),
      },
    },
  },
});
