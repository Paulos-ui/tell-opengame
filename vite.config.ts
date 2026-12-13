import { defineConfig } from 'vite';

// OpenGame serves the build as static files from an arbitrary path, so every
// asset URL must be relative.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
});
