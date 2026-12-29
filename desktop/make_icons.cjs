// The app's icons, from the logo that the screen shows: node desktop/make_icons.cjs (needs Playwright).
// The files are kept in the repository, so this only has to run when the logo changes.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(require.resolve('playwright', { paths: [path.join(__dirname, '../engine/console'), __dirname] }));

const logo = fs.readFileSync(path.join(__dirname, '../app/node_modules/@sj-tech-sweden/ui/assets/logo-mark.svg'), 'utf8');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  // Icons on a Mac keep a margin of a tenth, or they look bigger than the ones beside them
  for (const [name, size] of [['icon.png', 1024], ['icon-mac.png', 824]]) {
    await page.setContent(`<style>body{margin:0;height:100vh;display:grid;place-items:center}svg{width:${size}px;height:${size}px}</style>${logo}`);
    await page.screenshot({ path: path.join(__dirname, 'build', name), omitBackground: true });
  }
  await browser.close();
})();
