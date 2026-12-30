// Makes the pictures in docs/images with the real console program and the demo show. Run it again when the screen changes:
//   node docs/make-screenshots.cjs [console folder, desktop/console by default] [only these, such as cues,patch]
// See development.md for how to build the program. Needs Playwright. The X-Touch in the pictures is pretended.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const app = path.resolve(process.argv[2] ?? path.join(__dirname, '../desktop/console'));
const only = process.argv[3]?.split(',');
const PORT = 20000 + (process.pid % 20000); // so that several can run at the same time
const out = path.join(__dirname, 'images');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'console-docs-'));
  const binary = [path.join(app, 'console'), path.join(app, 'console.exe'), path.join(app, 'console.app/Contents/MacOS/console')].find((f) => fs.existsSync(f));
  const program = spawn(binary, ['--port', PORT, '--app', app, '--data', data, '--pretend-midi'], { stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' } });
  const address = `http://127.0.0.1:${PORT}/`;
  for (let i = 0; i < 100 && !(await fetch(address).then((r) => r.ok, () => false)); i++) await wait(100);
  const browser = await chromium.launch();
  const failed = [];

  // Pictures are kept as WebP, which is a tenth of the size. The browser can make them.
  const maker = await browser.newPage();
  const save = async (name, png) => {
    const url = await maker.evaluate(async (text) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${text}`)).blob());
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL('image/webp', 0.86);
    }, png.toString('base64'));
    fs.writeFileSync(path.join(out, `${name}.webp`), Buffer.from(url.split(',')[1], 'base64'));
  };

  // Every part starts from the demo show, with nothing set
  async function part(name, make, size = { width: 1440, height: 900 }, more = {}) {
    if (only && !only.includes(name)) return;
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, ...more });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const by = (role, label, exact = true) => page.getByRole(role, { name: label, exact });
    const t = {
      page, by, context, wait,
      key: (label, exact) => by('button', label, exact).first().click(),
      line: async (text) => { await page.locator('#command-line').fill(text); await page.locator('#command-line').press('Enter'); },
      cell: (label) => page.locator('.presets .cell', { hasText: label }).first().click(),
      tab: (label) => page.locator('.types button', { hasText: label }).click(),
      group: (label) => page.locator('.groups .cell', { hasText: label }).first().click(),
      exec: (no) => page.locator('.exec').nth(no - 1),
      go: (no) => page.locator('.exec').nth(no - 1).locator('.key--go').click(),
      layout: (label) => page.locator('.layouts__list button', { hasText: label }).click(),
      menu: async (item) => { await by('button', 'More').click(); await page.locator('.q-menu .q-item', { hasText: item }).click(); await page.locator('.q-menu').waitFor({ state: 'detached' }); },
      choose: async (field, option) => { await page.locator('.q-dialog').getByRole('combobox', { name: field }).click(); await page.locator('.q-menu .q-item', { hasText: option }).first().click(); await page.locator('.q-menu').waitFor({ state: 'detached' }); },
      edit: async (kind, label) => { await by('button', 'Edit').click(); await page.locator(`.${kind} .cell`, { hasText: label }).first().click(); await page.locator('.q-dialog').waitFor(); await wait(400); },
      clear: async () => { const c = by('button', 'Clear'); for (let i = 0; i < 6 && await c.isEnabled(); i++) { await c.click(); await wait(80); } },
      // The whole screen, or one part of it with some room around it
      shot: async (file, target, room = 0, high = Infinity) => {
        await page.mouse.move(2, size.height - 2);
        await wait(350);
        const one = typeof target === 'string' ? page.locator(target).first() : target;
        if (!one) return save(file, await page.screenshot());
        const b = await one.boundingBox();
        const x = Math.max(0, b.x - room);
        const y = Math.max(0, b.y - room);
        return save(file, await page.screenshot({ clip: { x, y, width: Math.min(size.width - x, b.width + room * 2), height: Math.min(high, size.height - y, b.height + room * 2) } }));
      },
    };
    try {
      await page.goto(address);
      await page.locator('.mark, .stage__empty').first().waitFor();
      await wait(300);
      if (size.width >= 900) {
        await t.menu('Load the demo show');
        await by('button', 'Load demo').click();
        await page.locator('.q-dialog').waitFor({ state: 'detached' });
        await t.key('All executors off');
        await wait(300);
      }
      await make(t);
    } catch (error) {
      failed.push(name);
      console.error(`${name}: ${error.message.split('\n').slice(0, 4).join(' ')}`);
      await page.screenshot({ path: path.join(os.tmpdir(), `failed-${name}.png`) });
    }
    await context.close();
  }

  const dialog = '.q-dialog .ec-dialog, .q-dialog .q-card';
  const running = async (t) => { for (const no of [1, 2, 3, 4]) await t.go(no); await wait(2300); };

  // Without this the top of the screen says "Lights off". It only sends to this computer.
  {
    const page = await browser.newPage();
    await page.goto(address);
    await page.locator('.chip-lights').first().click();
    for (const [field, option] of [['Send DMX as', 'sACN'], ['Network', 'This computer only']]) {
      await page.getByRole('combobox', { name: field }).click();
      await page.locator('.q-menu .q-item', { hasText: option }).click();
      await page.locator('.q-menu').waitFor({ state: 'detached' });
    }
    await wait(300);
    await page.close();
  }

  await part('overview', async (t) => {
    await running(t);
    await t.group('Truss pars');
    await t.cell('Magenta');
    await t.shot('overview');
  });
  await part('start', async (t) => {
    await t.menu('New show');
    await t.by('button', 'New show').click();
    const d = t.page.locator('.q-dialog').last();
    await d.getByLabel('Fixture type').fill('mac aura');
    await t.page.locator('.q-menu .q-item', { hasText: 'Martin MAC Aura' }).first().click();
    await d.getByLabel('How many').fill('4');
    await d.getByLabel('How many').press('Tab');
    await t.shot('add-fixtures');
    await t.by('button', 'Add 4 fixtures').click();
    await wait(300);
    await t.key('Close');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.page.locator('.chip-lights').first().click();
    await wait(1500);
    await t.shot('lights', dialog);
    await t.key('Close');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.group('MAC Aura');
    await t.tab('Dimmer');
    await t.cell('Full');
    await t.tab('Colour');
    await t.cell('Blue');
    await t.shot('first-look');
    await t.key('Store');
    await t.exec(1).locator('.exec__head').click();
    await t.page.locator('.q-dialog input').fill('Blue wash');
    await t.shot('store', dialog, 40);
    await t.by('button', 'Save').click();
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.clear();
    await t.go(1);
    await wait(2300);
    await t.shot('first-look-running');
  });
  await part('layouts', async (t) => {
    await running(t);
    for (const name of ['Pools', 'Program', 'Playback']) { await t.layout(name); await t.shot(`layout-${name.toLowerCase()}`); }
    await t.key('New layout');
    await t.page.getByText('Start from Playback').click();
    await t.page.locator('.q-menu').waitFor({ state: 'detached' });
    await t.shot('layout-change');
    await t.key('Cancel');
    // two clocks under the groups
    await t.menu('Timecode');
    await t.choose('Source', 'Its own clock');
    await t.key('Source and setup');
    await t.key('Play');
    await t.key('Close');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.layout('Busk');
    await t.key('New layout');
    await t.page.getByText('Start from Busk').click();
    await t.page.locator('.q-menu').waitFor({ state: 'detached' });
    const windows = t.page.locator('.window');
    for (const no of [0, 1]) {
      await windows.nth(no).getByRole('button', { name: 'Add a window below' }).click();
      await windows.nth(no + 1).locator('select').selectOption('clock');
    }
    await windows.nth(2).getByRole('button', { name: 'Set up this clock' }).click();
    await t.page.locator('.clock-setup').getByRole('radio', { name: 'Timecode' }).click();
    await t.page.keyboard.press('Escape');
    await t.page.locator('.q-menu').waitFor({ state: 'detached' });
    await t.by('button', 'Done').click();
    await t.shot('clocks');
    await t.menu('Timecode');
    await t.key('Pause');
    await t.key('Source and setup');
    await t.choose('Source', 'Off');
  });
  await part('values', async (t) => {
    await running(t);
    await t.group('All spots');
    await t.key('Selection tools');
    await t.key('Every other');
    await t.shot('selection-tools', '.stage');
    await t.key('Selection tools');
    await t.clear();
    await t.group('All spots');
    await t.key('Highlight');
    await t.key('Dim others');
    await t.key('Next fixture');
    await t.shot('highlight', '.stage');
    await t.key('Dim others');
    await t.key('Highlight');
    await t.clear();
    await t.line('1 thru 4 at 100 thru 40');
    await t.shot('spread', '.stage');
    await t.clear();
    await t.group('Truss pars');
    await t.cell('Red');
    await t.key('Clear a part');
    await t.shot('clear-part', '.q-menu', 60);
    await t.page.keyboard.press('Escape');
    await t.clear();
    await t.key('Blind');
    await t.line('1 thru 8 at 35');
    await t.shot('blind');
    await t.key('Leave Blind');
    await t.key('Throw away');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.page.locator('#command-line').fill('group 1 at full');
    await t.key('Number keys');
    await t.shot('command-line', '.pad', 70);
  });
  await part('presets', async (t) => {
    await running(t);
    await t.tab('Looks');
    await t.edit('presets', 'Fire');
    await t.shot('look');
    await t.key('Done');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.group('All pars');
    await t.tab('Effects');
    await t.cell('Wave');
    await t.edit('presets', 'Wave');
    await t.shot('effect');
    await t.key('Done');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.clear();
    await t.key('New effect');
    await t.shot('new-effect', dialog);
    await t.page.locator('.q-dialog .shapes', { hasText: 'Colour' }).getByRole('button', { name: 'Own steps' }).click();
    await t.page.locator('.q-dialog .steps').waitFor();
    for (const name of ['Red', 'Blue', 'Amber']) await t.choose('Add a preset as a step', name);
    await wait(300);
    await t.shot('effect-steps');
    await t.key('Done');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.tab('Fades');
    await t.cell('2 beats');
    await t.shot('fades', '.presets');
    await t.edit('groups', 'Truss pars');
    await t.shot('group');
  });
  await part('cues', async (t) => {
    await running(t);
    await t.shot('executors', '.executors');
    await t.exec(3).locator('.exec__head').click();
    await t.page.locator('.cues li').first().waitFor();
    await t.key('What is in cue 3');
    await wait(300);
    await t.shot('cues');
    await t.key('What is in cue 3');
    await t.key('Times of cue 2');
    const fade = t.page.getByLabel('Fade of colour, in seconds');
    await fade.fill('0.5');
    await fade.press('Enter');
    await wait(200);
    await t.shot('cue-times', '.cue-times', 12);
    await t.key('Close');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.exec(2).getByRole('button', { name: /^Set up/ }).click();
    await wait(400);
    await t.shot('executor-setup', dialog);
    await t.key('Done');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.line('101 at 60');
    await t.key('Store');
    await t.exec(3).locator('.exec__head').click();
    await wait(400);
    await t.shot('store-cue', dialog);
  });
  await part('show', async (t) => {
    await running(t);
    await t.line('1 + 2 at 60');
    await t.key('Park');
    await t.by('button', 'Everything').click();
    await wait(200);
    await t.shot('park', dialog);
    await t.key('Unpark all');
    await t.key('Close');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.clear();
    for (const [group, colour] of [['All spots', 'Cyan'], ['Truss pars', 'Amber'], ['Floor pars', 'Red']]) { await t.group(group); await t.cell(colour); await t.group(group); }
    await t.key('Store');
    await t.exec(8).locator('.exec__head').click();
    await t.page.locator('.q-dialog input').fill('Sunset');
    await t.by('button', 'Save').click();
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    const undo = t.by('button', 'Undo');
    await undo.dispatchEvent('pointerdown', { button: 0 });
    await t.page.locator('.steps').waitFor();
    await t.shot('undo', dialog, 0, 480);
  });
  await part('patch', async (t) => {
    await t.menu('Patch');
    await t.page.locator('.q-dialog tbody tr', { hasText: 'Spot 1' }).click();
    await t.shot('patch');
    await t.key('Edit type');
    await wait(400);
    await t.page.locator('.q-dialog .type tbody tr').nth(5).locator('td').nth(3).click();
    await t.page.locator('.q-dialog .ranges').scrollIntoViewIfNeeded();
    await t.shot('fixture-editor');
    await t.key('Cancel');
    await t.page.locator('.type').waitFor({ state: 'detached' });
    await t.key('Close');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.key('Set up the stage');
    await wait(400);
    await t.shot('stage');
  });
  await part('timecode', async (t) => {
    await t.menu('Timecode');
    await t.choose('Source', 'Its own clock');
    await t.shot('timecode-setup');
    await t.key('Source and setup');
    await t.key('Record');
    await t.key('Play');
    await t.key('Close');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    await t.go(1);
    await wait(500);
    await t.go(2);
    await wait(700);
    await t.go(3);
    await wait(600);
    await t.go(3);
    const cap = await t.exec(2).locator('.fader').boundingBox();
    await t.page.mouse.move(cap.x + cap.width / 2, cap.y + 12);
    await t.page.mouse.down();
    for (let i = 1; i <= 20; i++) { await t.page.mouse.move(cap.x + cap.width / 2, cap.y + 12 + i * 3); await wait(40); }
    await t.page.mouse.up();
    await wait(300);
    await t.page.locator('.chip-time').click();
    await t.key('Recording');
    await t.key('Pause');
    await t.page.locator('.q-dialog tbody button', { hasText: /%/ }).first().click();
    await t.shot('timecode');
    await t.key('Source and setup');
    await t.choose('Source', 'Off');
  });
  await part('control', async (t) => {
    program.stdin.write('+X-TOUCH COMPACT\n');
    await t.menu('MIDI controllers');
    await t.page.locator('.midi__device').waitFor();
    await t.page.locator('.midi__device details summary').click();
    await t.page.locator('.midi__all button').first().click();
    await wait(300);
    await t.shot('midi', dialog);
    await t.key('Close');
    await t.page.locator('.q-dialog').waitFor({ state: 'detached' });
    program.stdin.write('-X-TOUCH COMPACT\n');
    await t.menu('Other devices');
    await t.page.getByRole('switch', { name: 'Allow other devices' }).click();
    await wait(600);
    await t.key('Add a device');
    await t.page.locator('.pairing').waitFor();
    await t.shot('devices', dialog);
    await t.key('Cancel');
    await t.page.getByRole('switch', { name: 'Allow other devices' }).click();
    await wait(300);
  });
  await part('phone', async (t) => {
    await t.page.locator('.sections button', { hasText: 'Faders' }).tap();
    for (const no of [1, 2, 3]) { await t.exec(no).scrollIntoViewIfNeeded(); await t.exec(no).locator('.key--go').tap(); }
    await t.exec(1).scrollIntoViewIfNeeded();
    await wait(2300);
    await t.shot('phone-faders');
    await t.page.locator('.sections button', { hasText: 'Presets' }).tap();
    await t.shot('phone-presets');
  }, { width: 390, height: 844 }, { hasTouch: true, isMobile: true });

  await browser.close();
  program.kill();
  await new Promise((done) => program.once('exit', done));
  fs.rmSync(data, { recursive: true, force: true });
  if (failed.length) throw new Error(`failed: ${failed.join(', ')}`);
})().catch((error) => { console.error(error.message); process.exit(1); });
