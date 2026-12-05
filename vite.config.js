import { defineConfig } from 'vite';

// The site is served from the custom domain root (diegoechevarria.es),
// so assets resolve from "/".
export default defineConfig({
  base: '/',
  build: { target: 'es2020', assetsInlineLimit: 0, chunkSizeWarningLimit: 800 },
});
