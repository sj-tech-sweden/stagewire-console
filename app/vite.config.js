import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { quasar, transformAssetUrls } from '@quasar/vite-plugin';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One HTML file with everything in it: the desktop app loads it without a server.
export default defineConfig({
  plugins: [vue({ template: { transformAssetUrls } }), quasar(), viteSingleFile()],
});
