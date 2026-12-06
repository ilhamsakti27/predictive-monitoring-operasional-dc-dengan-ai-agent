import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// `npm run dev` proxies /api to the local n8n webhooks, the same as nginx in Docker.
export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:5678',
        rewrite: (path) => path.replace(/^\/api/, '/webhook/ews'),
      },
    },
  },
});
