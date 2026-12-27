// Opens the installed app, as a person would get it, and lets it send DMX to this computer.
//   node desktop/test.cjs <the app's program> [picture]
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const dgram = require('node:dgram');
// the same Playwright as the console test
const { _electron } = require(require.resolve('playwright', { paths: [path.join(__dirname, '../engine/console'), __dirname] }));

const [executablePath, picture] = process.argv.slice(2);
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-'));
const lights = dgram.createSocket({ type: 'udp4', reuseAddr: true });

(async () => {
  const arrives = new Promise((done, fail) => {
    lights.on('message', (m) => m.toString('latin1', 4, 13) === 'ASC-E1.17' && done());
    setTimeout(() => fail(new Error('no DMX in 60 seconds')), 60000).unref();
  });
  arrives.catch(() => {});
  await new Promise((done) => lights.bind(5568, done));
  const app = await _electron.launch({ executablePath, args: [`--user-data-dir=${data}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] });
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  await page.getByRole('button', { name: 'Lights off' }).click();
  for (const [field, option] of [['Send DMX as', 'sACN'], ['Network', 'This computer only']]) {
    await page.getByRole('combobox', { name: field }).click();
    await page.locator('.q-menu .q-item', { hasText: option }).first().click();
    await page.locator('.q-menu').waitFor({ state: 'detached' });
  }
  await page.getByLabel('Only to this address').fill('127.0.0.1');
  await page.getByLabel('Only to this address').press('Tab');
  await arrives;
  await page.getByRole('button', { name: 'Close' }).click();
  await page.locator('.q-dialog').waitFor({ state: 'detached' });
  if (picture) await page.screenshot({ path: picture });
  await fetch('http://127.0.0.1:7790/quit', { method: 'POST', headers: { 'x-console': '1' } });
  app.process().kill();
  console.log('PASS  the installed app opens and sends DMX');
})().then(() => 0, (e) => {
  console.error(e.stack.slice(0, 2000));
  try { console.error(fs.readFileSync(path.join(data, 'engine.log'), 'utf8').slice(-2000)); } catch { console.error('the engine never started'); }
  return 1;
}).then((code) => process.exit(code));
