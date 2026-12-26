import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { flagSvg } from './src/server/flags.ts';
import { CODES } from './src/shared/regions.ts';

/** Every flag in one file, for playing alone without a connection. */
const flags = (): Plugin => ({
  name: 'flags',
  resolveId: (id) => (id === 'virtual:flags' ? `\0${id}` : undefined),
  load: (id) => (id === '\0virtual:flags' ? `export default ${JSON.stringify(Object.fromEntries(CODES.map((code) => [code, flagSvg(code)])))}` : undefined),
});

export default defineConfig({
  root: 'src/web',
  plugins: [
    react(),
    tailwindcss(),
    flags(),
    VitePWA({
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'HomeGames',
        short_name: 'HomeGames',
        description: 'Spelletjes voor alleen, met twee of met een groep',
        lang: 'nl',
        theme_color: '#2457d6',
        background_color: '#e9f0ff',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // A new version takes over at once; the page then loads again by itself.
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'], skipWaiting: true, clientsClaim: true, importScripts: ['push.js'] },
    }),
  ],
  // No data: URIs, so the content security policy can stay at 'self'.
  build: { outDir: '../../dist', emptyOutDir: true, assetsInlineLimit: 0 },
  server: { proxy: { '/api': { target: 'http://localhost:8080', ws: true } } },
  test: { root: '.', testTimeout: 60_000, hookTimeout: 60_000 },
});
