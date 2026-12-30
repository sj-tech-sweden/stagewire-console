import { defineConfig } from 'vite';

// The console's rules as one script, for the console program (engine/console).
export default defineConfig({
  build: {
    target: 'node22',
    minify: false,
    emptyOutDir: false,
    lib: { entry: 'src/engine/host.js', name: 'ConsoleHost', formats: ['iife'], fileName: () => 'host.js' },
  },
});
