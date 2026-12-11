import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, '.') } },
  // The index build rewrites data files for hours; don't reload open pages on every write.
  server: { port: 5179, host: true, watch: { ignored: ['**/public/data/**', '**/data/**'] } },
});
