import { defineConfig } from 'vite';

// Relative base keeps the build workable both on `*.github.io/<repo>/` and custom domains.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1600,
  },
  server: {
    host: true,
    port: 5173,
  },
});
