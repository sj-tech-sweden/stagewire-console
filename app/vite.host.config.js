import { defineConfig } from 'vite';

// The console's rules as one script for the C++ program, which runs an older JavaScript.
export default defineConfig({
  build: {
    target: 'es2016',
    minify: false,
    emptyOutDir: false,
    lib: { entry: 'src/engine/host.js', name: 'ConsoleHost', formats: ['iife'], fileName: () => 'host.js' },
  },
});
