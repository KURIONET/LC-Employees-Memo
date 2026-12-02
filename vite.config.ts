import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json';

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    // scripts/clean-dist.mjs で事前クリーンするため Vite 内蔵の fs.rmSync を回避
    emptyOutDir: false,
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'LC 職員名簿 — 自職員データベース',
        short_name: 'LC 職員名簿',
        description: 'Lobotomy Corporation 自職員・支部キャラクター設定データベース',
        theme_color: '#0e0e11',
        background_color: '#0e0e11',
        display: 'standalone',
        lang: 'ja',
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
});
