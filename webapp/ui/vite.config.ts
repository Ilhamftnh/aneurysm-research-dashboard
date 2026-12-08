import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/* The build lands in webapp/static/app/, which FastAPI serves at "/".
 *
 * base is "/static/app/" so the emitted asset URLs are absolute and correct
 * however the page is reached. The dev server proxies /api to the running
 * Python app, so `npm run dev` gives hot reload against real research data
 * rather than against fixtures — fixtures in a research console are exactly
 * the thing this project is trying not to have.
 */
export default defineConfig({
  plugins: [react()],
  base: '/static/app/',
  build: {
    outDir: '../static/app',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        /* three.js is most of the bundle and changes only when the
           dependency does, so it is split out to keep application rebuilds
           small for the browser cache. */
        manualChunks: { three: ['three'] },
      },
    },
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
});
