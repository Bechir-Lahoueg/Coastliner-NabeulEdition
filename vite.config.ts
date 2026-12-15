import { defineConfig } from 'vite'

// Standard multi-file build. The geographic data in public/geo/ is fetched on
// demand at runtime, so the game is served from a folder (npm run dev,
// npm run preview, or any static host), not opened as a single file.
export default defineConfig({
  base: './',
  build: {
    assetsInlineLimit: 16 * 1024,
    chunkSizeWarningLimit: 2048,
    target: 'es2022',
  },
})
