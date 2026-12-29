// Temporary: starts the console again and again, to catch what only goes wrong now and then.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const dgram = require('node:dgram');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const [binary, app, minutes] = process.argv.slice(2);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const PORT = 7793;
(async () => {
  let got = 0, from = '';
  const lights = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  lights.on('message', (m, r) => { got++; from = `${r.address}:${r.port}`; });
  await new Promise((done) => lights.bind(5568, done));
  const browser = await chromium.launch();
  const end = Date.now() + minutes * 60000;
  let runs = 0, dark = 0, broke = 0;
  while (Date.now() < end) {
    runs++;
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'repeat-'));
    let said = '', gone = null, step = 'start';
    const program = spawn(binary, ['--port', PORT, '--app', app, '--data', data, '--pretend-midi'], { stdio: ['pipe', 'pipe', 'pipe'] });
    program.stdout.on('data', (t) => { if (!/^MIDI/.test(t)) said += t; });
    program.stderr.on('data', (t) => { said += t; });
    program.once('exit', (code) => { gone = `${code} at ${step}`; });
    program.stdin.on('error', () => {});
    try {
      for (let i = 0; i < 100 && !(await fetch(`http://127.0.0.1:${PORT}/`).then((r) => r.ok, () => false)); i++) await wait(50);
      const open = async () => {
        const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
        page.setDefaultTimeout(8000);
        await page.goto(`http://127.0.0.1:${PORT}/`);
        await page.getByRole('button', { name: /Lights off|sACN/ }).waitFor();
        return page;
      };
      const page = await open();
      const pick = async (field, option) => {
        await page.getByRole('combobox', { name: field }).click();
        await page.locator('.q-menu .q-item', { hasText: option }).first().click();
        await page.locator('.q-menu').waitFor({ state: 'detached' });
      };
      const type = async (on, text) => { await on.locator('#command-line').fill(text); await on.locator('#command-line').press('Enter'); };
      await page.getByRole('button', { name: 'Lights off' }).click();
      await pick('Send DMX as', 'sACN');
      await pick('Network', 'This computer only');
      await page.getByLabel('Only to this address').fill('127.0.0.1');
      await page.getByLabel('Only to this address').press('Tab');
      await wait(300);
      got = 0;
      await wait(500);
      if (!got) {
        dark++;
        const box = await page.getByLabel('Only to this address').inputValue();
        await wait(5000);
        console.log(`DARK in run ${runs}, field "${box}", after 5 s more: ${got} packets\n${said}`);
      } else if (runs === 1) console.log(`${got} packets from ${from}`);
      await page.getByRole('button', { name: 'Close' }).click();
      for (let i = 0; i < 6 && gone === null; i++) {
        step = `window ${i}`;
        const other = await open();
        await type(other, '3 at 40');
        await wait(50);
        await page.getByRole('button', { name: 'Undo' }).click();
        await wait(100);
        await other.close();
        program.stdin.write(i % 2 ? '-X-TOUCH COMPACT\n' : '+X-TOUCH COMPACT\n');
        await wait(150);
      }
      step = 'end';
      await page.close();
    } catch (e) { console.log(`run ${runs}: ${e.message.slice(0, 300)}`); }
    await wait(300);
    if (gone !== null) { broke++; console.log(`BROKE in run ${runs}, ${gone}\n${said}`); }
    program.kill('SIGKILL');
    await wait(100);
  }
  console.log(`${runs} runs, ${dark} dark, ${broke} broke`);
  process.exit(0);
})();
