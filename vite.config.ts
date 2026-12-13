import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

// GitHub Pages serves the site from /art-timeline/; local dev stays at the root.
// BASE overrides it, e.g. BASE=/ for Cloudflare Pages (served from the domain root).
export default defineConfig(({ command, isPreview }) => ({
  base: process.env.BASE ?? (command === 'build' || isPreview ? '/art-timeline/' : '/'),
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, '.') } },
  // The index build rewrites its working files (data/) constantly; public/data must stay watched so new indexes are served.
  server: { port: 5179, host: true, watch: { ignored: ['**/time-lens/data/**'] } },
}));
