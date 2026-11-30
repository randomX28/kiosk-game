import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/play/',
  build: {
    outDir: fileURLToPath(new URL('../../server/public/play', import.meta.url)),
    emptyOutDir: true,
    // Cheap phones: keep the bundle modern but widely supported
    target: 'es2019',
  },
  server: {
    host: true, // reachable from phones on the hotspot during dev
    port: 5174,
    proxy: {
      '/socket.io': { target: 'http://localhost:8080', ws: true },
      '/api': 'http://localhost:8080',
    },
  },
});
