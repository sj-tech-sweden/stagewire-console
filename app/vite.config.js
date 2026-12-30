import fs from 'node:fs';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { quasar, transformAssetUrls } from '@quasar/vite-plugin';
import { viteSingleFile } from 'vite-plugin-singlefile';

// release-please keeps the number in desktop/. BUILT is the commit, when GitHub builds it.
const { version } = JSON.parse(fs.readFileSync(new URL('../desktop/package.json', import.meta.url), 'utf8'));

// One HTML file with everything in it: the desktop app loads it without a server.
export default defineConfig({
  define: { __VERSION__: JSON.stringify(version), __BUILD__: JSON.stringify((process.env.BUILT ?? '').slice(0, 7)) },
  plugins: [vue({ template: { transformAssetUrls } }), quasar(), viteSingleFile()],
});
