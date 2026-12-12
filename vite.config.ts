import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, '.') } },
  // The index build rewrites its working files (data/) constantly; public/data must stay watched so new indexes are served.
  server: { port: 5179, host: true, watch: { ignored: ['**/time-lens/data/**'] } },
});
