import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/display/',
  build: {
    outDir: fileURLToPath(new URL('../../server/public/display', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000, // Phaser is big; it's served locally so that's fine
  },
  server: {
    port: 5173,
    proxy: {
      '/socket.io': { target: 'http://localhost:8080', ws: true },
      '/api': 'http://localhost:8080',
    },
  },
});
