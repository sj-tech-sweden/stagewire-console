// Opens the installed app, as a person would get it, and lets it send DMX to this computer.
//   node desktop/test.cjs <the app's program> [picture]
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const dgram = require('node:dgram');
// the same Playwright as the console test
const { _electron } = require(require.resolve('playwright', { paths: [path.join(__dirname, '../engine/console'), __dirname] }));

// Not packed: desktop/node_modules/electron/dist/electron, a picture, and the folder desktop
const [executablePath, picture, ...appFolder] = process.argv.slice(2);
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-'));
const lights = dgram.createSocket({ type: 'udp4', reuseAddr: true });

const launch = () => _electron.launch({ executablePath, args: [...appFolder, `--user-data-dir=${data}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] });
async function stop(app) {
  await fetch('http://127.0.0.1:7790/quit', { method: 'POST', headers: { 'x-console': '1' } });
  const over = new Promise((done) => app.process().once('exit', done));
  await app.evaluate(({ app: it }) => { setTimeout(() => it.exit(0), 50); }); // an ordinary goodbye would be asked about
  await over;
  // The next start should not find this engine while it is on its way out
  for (let i = 0; i < 100 && await fetch('http://127.0.0.1:7790/').then(() => true, () => false); i++) await new Promise((done) => setTimeout(done, 100));
}

(async () => {
  const arrives = new Promise((done, fail) => {
    lights.on('message', (m) => m.toString('latin1', 4, 13) === 'ASC-E1.17' && done());
    setTimeout(() => fail(new Error('no DMX in 60 seconds')), 60000).unref();
  });
  arrives.catch(() => {});
  await new Promise((done) => lights.bind(5568, done));
  let app = await launch();
  // On a slow computer a small window comes first, that says to wait
  let page;
  while (!(page = app.windows().find((w) => w.url().startsWith('http://127.0.0.1:7790/')))) await new Promise((done) => setTimeout(done, 100));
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
  console.log('PASS  the installed app opens and sends DMX');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.locator('.q-dialog').waitFor({ state: 'detached' });
  if (picture) await page.screenshot({ path: picture });

  // An engine that breaks comes back by itself, sends on, and the log still says what the first one did
  const readLog = () => fs.readFileSync(path.join(data, 'engine.log'), 'utf8');
  const engines = () => [...readLog().matchAll(/started its engine, process (\d+)/g)].map((m) => Number(m[1]));
  assert.equal(engines().length, 1);
  process.kill(engines()[0], 'SIGKILL');
  for (let i = 0; i < 100 && engines().length < 2; i++) await new Promise((done) => setTimeout(done, 100));
  assert.equal(engines().length, 2, readLog());
  assert.match(readLog(), /started its engine[^]+The engine stopped with[^]+started its engine/);
  await new Promise((done, fail) => {
    const late = setTimeout(() => fail(new Error('no DMX after the engine came back')), 20000);
    lights.on('message', () => { clearTimeout(late); done(); });
  });
  await page.getByRole('button', { name: /^sACN/ }).waitFor();
  console.log('PASS  an engine that breaks comes back, and the log keeps why');

  // Another window shows another layout, and Store in the one works on an executor in the other
  const another = async () => {
    const opens = app.waitForEvent('window');
    await page.getByRole('button', { name: 'More' }).click();
    await page.locator('.q-menu .q-item', { hasText: 'Open another window' }).click();
    const opened = await opens;
    opened.setDefaultTimeout(20000);
    await opened.locator('.layouts__tab.is-current').waitFor();
    return opened;
  };
  const shows = (one) => one.locator('.layouts__tab.is-current button').first().innerText();
  let second = await another();
  assert.notEqual(await shows(second), await shows(page));
  await second.locator('.layouts__list button', { hasText: 'Playback' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await second.locator('.console.is-armed').waitFor();
  await second.locator('.exec').first().locator('.exec__head').click();
  await second.locator('.q-dialog').waitFor();
  await page.locator('.console:not(.is-armed)').waitFor();
  await second.getByRole('button', { name: 'Cancel' }).click();
  // Closing it closes only that one. It comes back with the layout it had
  await Promise.all([second.waitForEvent('close'), app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#window=2')).close())]);
  assert.match(await shows(page), /Busk/);
  second = await another();
  assert.match(await shows(second), /Playback/);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#window=2')).setBounds({ x: 60, y: 70, width: 1000, height: 700 }));
  const file = path.join(data, 'windows.json');
  const placed = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).find((w) => w.no === 2)?.bounds; } catch { return null; } };
  for (let i = 0; i < 100 && placed()?.width !== 1000; i++) await new Promise((done) => setTimeout(done, 100));
  const bounds = placed();
  assert.equal(bounds?.width, 1000);
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  await stop(app);
  console.log('PASS  another window has its own layout, and Store and Delete reach it');

  // The next time both are there. One that was on a screen that is gone comes to this one
  list.push({ no: 3, bounds: { x: 90000, y: 90000, width: 900, height: 700 } });
  fs.writeFileSync(file, JSON.stringify(list));
  // Windows needs a moment before it sees that the last one is gone
  for (let left = 10; ; left--) {
    try { app = await launch(); break; } catch (e) { if (!left) throw e; }
    await new Promise((done) => setTimeout(done, 1000));
  }
  const places = () => app.evaluate(({ BrowserWindow, screen }) => ({
    first: screen.getPrimaryDisplay().bounds,
    windows: Object.fromEntries(BrowserWindow.getAllWindows().map((w) => [w.webContents.getURL().split('=')[1] ?? 1, w.getBounds()])),
  }));
  let now = await places();
  for (let i = 0; i < 100 && Object.keys(now.windows).length < 3; i++) {
    await new Promise((done) => setTimeout(done, 200));
    now = await places();
  }
  assert.deepEqual(Object.keys(now.windows), ['1', '2', '3']);
  assert.ok(Math.abs(now.windows[2].x - bounds.x) < 20 && Math.abs(now.windows[2].width - bounds.width) < 20, JSON.stringify([now, bounds]));
  assert.ok(now.windows[3].x < now.first.x + now.first.width, JSON.stringify(now));
  await stop(app);
  console.log('PASS  the windows come back where they were');
})().then(() => 0, (e) => {
  console.error(e.stack.slice(0, 2000));
  try { console.error(fs.readFileSync(path.join(data, 'engine.log'), 'utf8').slice(-2000)); } catch { console.error('the engine never started'); }
  return 1;
}).then((code) => process.exit(code));
