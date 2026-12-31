// An evening with both apps on one computer: the released one, then the test version, and back. Goes away with the test.
//   node desktop/test-beside.cjs <the released app's program> <the test version's program> [picture]
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { _electron } = require(require.resolve('playwright', { paths: [path.join(__dirname, '../engine/console')] }));

const [released, test, picture] = process.argv.slice(2);
const at = 'http://127.0.0.1:7790/';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const until = async (what, read, seconds = 60) => {
  for (const end = Date.now() + seconds * 1000; ;) {
    const got = await read();
    if (got) return got;
    if (Date.now() > end) throw new Error(`waited too long for: ${what}`);
    await wait(200);
  }
};
const answers = () => fetch(at).then(() => true, () => false);
const launch = async (executablePath) => {
  for (let left = 10; ; left--) {
    try { return await _electron.launch({ executablePath }); } catch (e) { if (!left) throw e; }
    await wait(1000);
  }
};
const screen = (app) => until('the screen', () => app.windows().find((w) => w.url().startsWith(at)));
const folder = (app) => app.evaluate(({ app: it }) => it.getPath('userData'));
async function stop(app) {
  await app.evaluate(({ session }) => session.defaultSession.flushStorageData());
  await fetch(`${at}quit`, { method: 'POST', headers: { 'x-console': '1' } });
  const over = new Promise((done) => app.process().once('exit', done));
  await app.evaluate(({ app: it }) => { setTimeout(() => it.exit(0), 50); });
  await over;
  await until('the end of the engine', async () => !(await answers()));
  await wait(1000);
}
const contents = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name)).sort()
  .map((file) => [path.relative(dir, file), crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]));

(async () => {
  let old = await launch(released);
  let page = await screen(old);
  await page.locator('.layouts__tab.is-current').waitFor();
  const theirs = await folder(old);
  await page.evaluate(() => localStorage.setItem('beside', 'Friday'));
  await stop(old);
  const show = path.join(theirs, 'show');
  const file = path.join(show, 'show.json');
  await until('a saved show', () => fs.existsSync(file) || fs.existsSync(path.join(show, 'show.before.json')), 5).catch(() => {});
  // A show that can be told from the one everybody starts with, a network, and things that must not come along
  const { demoShow } = await import('../app/src/engine/demo.js');
  fs.writeFileSync(file, JSON.stringify({ ...(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : demoShow()), name: 'Friday gig' }));
  fs.writeFileSync(path.join(show, 'lights.json'), JSON.stringify({ protocol: 'sacn', network: '127.0.0.1', target: '127.0.0.1' }));
  fs.writeFileSync(path.join(show, 'stagewire.json'), '{}');
  old = await launch(released);
  page = await screen(old);
  await page.getByText('Friday gig').first().waitFor({ state: 'attached' });
  console.log('PASS  the released app has a show');

  const fresh = await launch(test);
  const ours = await folder(fresh);
  assert.notEqual(ours, theirs);
  await wait(5000);
  assert.deepEqual(fresh.windows().filter((w) => w.url().startsWith(at)), []);
  assert.ok(!fs.existsSync(path.join(ours, 'show')));
  assert.doesNotMatch(await (await fetch(at)).text(), /NEW ENGINE/); // the released one still has the lights
  console.log('PASS  the test version waits while the released app runs');
  await stop(old);
  const before = { show: contents(show), layouts: contents(path.join(theirs, 'Local Storage')) };
  page = await screen(fresh);
  await page.getByText('Friday gig').first().waitFor({ state: 'attached' });
  assert.match(await (await fetch(at)).text(), /NEW ENGINE/);
  assert.equal(await page.evaluate(() => localStorage.getItem('beside')), 'Friday');
  assert.match(await fresh.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()), /^StageWire New Engine/);
  assert.ok(!fs.existsSync(path.join(ours, 'show', 'stagewire.json')));
  await page.getByRole('button', { name: /^sACN/, includeHidden: true }).waitFor({ state: 'attached' });
  if (picture) await page.screenshot({ path: picture });
  console.log('PASS  then it goes on by itself, with the same show, layouts and network');

  // Something else in the test version stays there
  await page.evaluate(() => localStorage.setItem('beside', 'changed'));
  await stop(fresh);
  const mine = path.join(ours, 'show', 'show.json');
  fs.writeFileSync(mine, JSON.stringify({ ...JSON.parse(fs.readFileSync(mine, 'utf8')), name: 'Changed in the test' }));
  const again = await launch(test);
  await (await screen(again)).getByText('Changed in the test').first().waitFor({ state: 'attached' });
  await stop(again);
  assert.deepEqual({ show: contents(show), layouts: contents(path.join(theirs, 'Local Storage')) }, before);
  old = await launch(released);
  page = await screen(old);
  await page.getByText('Friday gig').first().waitFor({ state: 'attached' });
  assert.equal(await page.evaluate(() => localStorage.getItem('beside')), 'Friday');
  assert.doesNotMatch(await (await fetch(at)).text(), /NEW ENGINE/);
  await stop(old);
  console.log('PASS  back in the released app all is as it was');
})().then(() => process.exit(0), (e) => { console.error(e.stack.slice(0, 2500)); process.exit(1); });
