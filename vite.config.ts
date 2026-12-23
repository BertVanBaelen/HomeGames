import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'src/web',
  plugins: [react(), tailwindcss()],
  // No data: URIs, so the content security policy can stay at 'self'.
  build: { outDir: '../../dist', emptyOutDir: true, assetsInlineLimit: 0 },
  server: { proxy: { '/api': { target: 'http://localhost:8080', ws: true } } },
  test: { root: '.', testTimeout: 60_000 },
});
