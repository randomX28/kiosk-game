import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  outDir: 'dist',
  clean: true,
  // Shared package is TS source, so bundle it into the server output
  noExternal: ['@kiosk/shared'],
});
