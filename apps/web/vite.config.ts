import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * vite-plugin-pwa 2.0.0 still builds the service worker with `inlineDynamicImports`, which Vite 8
 * has replaced by `codeSplitting: false`. Same result, without the deprecated option. Can go once
 * the plugin does it itself.
 */
const serviceWorkerInOneFile: Plugin = {
  name: 'mantado:service-worker-in-one-file',
  config(config) {
    const output = config.build?.rolldownOptions?.output ?? config.build?.rollupOptions?.output;
    if (!output || Array.isArray(output) || !output.inlineDynamicImports) return;
    delete output.inlineDynamicImports;
    output.codeSplitting = false;
  },
};

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // Own service worker (src/sw.ts): precaching plus push notifications and their actions.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      // Registered in main.tsx: the desktop app (Tauri) ships the same build without a service worker.
      injectRegister: false,
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        buildPlugins: { vite: [serviceWorkerInOneFile] },
      },
      manifest: {
        name: 'Mantado',
        short_name: 'Mantado',
        description: 'Teilen. Erinnern. Abhaken.',
        lang: 'de',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#F4F8FB',
        theme_color: '#35628A',
        // Android and desktop Chrome/Edge, once installed (D-206); handled in src/sw.ts.
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'files', accept: ['image/*', 'application/pdf'] }] },
        },
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rolldownOptions: {
      output: {
        // Libraries change less often than the app: in their own file, an update leaves them cached (D-196).
        codeSplitting: { groups: [{ name: 'vendor', test: /node_modules[\\/](?!qrcode-generator)/ }] },
      },
    },
  },
});
