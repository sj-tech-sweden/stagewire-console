// The desktop app: starts the engine (engine/console) and shows its screen in one or more windows.
const { app, BrowserWindow, dialog, Menu, powerSaveBlocker, screen, session, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 7790;
const NAME = app.getName();
const beside = require('./package.json').beside ? require('./beside.cjs') : null; // only in a test version
const address = `http://127.0.0.1:${PORT}/`;
// `npm start` runs what engine/package.py made for this computer, an installed app has it inside
const parts = app.isPackaged ? path.join(process.resourcesPath, 'console') : path.join(__dirname, 'console');

const MOST_WINDOWS = 9;
const windows = new Map(); // number -> window. Each one shows its own layout (app/src/windows.js)
const ours = () => BrowserWindow.getFocusedWindow() ?? [...windows.values()][0];
let quitting = false;
let engine;
let failures = 0;

const answers = () => fetch(address).then((r) => r.ok, () => false);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// What the engine said the last times stays, because it says why it stopped. When it gets long it becomes
// the log before, and a new one starts.
const LONG = 1e6;
function openLog(file) {
  try {
    if (fs.statSync(file).size > LONG) fs.renameSync(file, file.replace(/\.log$/, '.before.log'));
  } catch { /* the first time there is none */ }
  return fs.openSync(file, 'a');
}

// The engine lives on its own: when this app crashes the lights go on, and the next start finds it again.
function startEngine() {
  const data = app.getPath('userData');
  const log = openLog(path.join(data, 'engine.log'));
  const note = (text) => { try { fs.writeSync(log, `\n${new Date().toISOString()} ${text}\n`); } catch (error) { console.error(error); } };
  const started = Date.now();
  // This same program runs it, as if it was Node
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
  delete env.NODE_OPTIONS; // made for something else on this computer
  engine = spawn(process.execPath, [path.join(parts, 'main.mjs'), '--port', PORT, '--app', parts, '--data', path.join(data, 'show')], { detached: true, stdio: ['ignore', log, log], windowsHide: true, env });
  engine.unref();
  note(`${NAME} ${app.getVersion()} on ${process.platform} ${process.getSystemVersion()} started its engine, process ${engine.pid}`);
  engine.once('error', (error) => { failures = 9; console.error(error); });
  engine.once('exit', (code, signal) => {
    note(`The engine stopped with ${signal ?? `code ${code}`}${quitting ? ', because the app was closed' : ''}`);
    fs.closeSync(log);
    if (quitting) return;
    failures = Date.now() - started > 10000 ? 0 : failures + 1;
    if (failures < 5) setTimeout(async () => { if (!quitting && !(await answers())) startEngine(); }, 200);
  });
}

// One that was there already does not tell us when it stops, so it is asked. From then on it is ours.
async function watchEngine() {
  for (let missed = 0; missed < 3;) {
    await wait(1000);
    if (quitting) return;
    missed = (await answers()) ? 0 : missed + 1;
  }
  startEngine();
}

// Something to look at while a slow computer starts the engine
function showStarting() {
  const window = new BrowserWindow({ width: 420, height: 160, frame: false, resizable: false, backgroundColor: '#0d1418', title: NAME, webPreferences: { sandbox: true } });
  const text = '<body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;font:16px system-ui;color:#e6edf0">Starting the lighting engine…<br><small style="opacity:.7">The first time can take a minute.</small>';
  window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(text)}`);
  return window;
}

async function open() {
  if (beside && !(await beside.prepare(address, parts))) return app.exit(0);
  if (await answers()) watchEngine();
  else startEngine();
  // The first start can take long, when a virus scanner looks at everything. Not when the engine keeps stopping.
  const began = Date.now();
  let starting;
  let there;
  while (!(there = await answers()) && failures < 5 && Date.now() - began < 90000) {
    if (!starting && Date.now() - began > 3000) starting = showStarting();
    await wait(100);
  }
  if (quitting) return;
  if (!there) {
    if (starting && !starting.isDestroyed()) starting.destroy();
    dialog.showErrorBox('The lighting engine did not start', `Something else may be using port ${PORT}. There is more in ${path.join(app.getPath('userData'), 'engine.log')}`);
    return app.exit(1);
  }
  session.defaultSession.setPermissionRequestHandler((_, permission, done) => done(permission === 'fullscreen'));
  const saved = savedWindows();
  for (const one of saved.length ? saved : [{ no: 1 }]) openWindow(one.no, one);
  if (starting) [...windows.values()][0].once('show', () => { if (!starting.isDestroyed()) starting.destroy(); });
  for (const what of ['display-removed', 'display-metrics-changed']) screen.on(what, () => setTimeout(bringBack, 500));
}

// ── The windows, and where they were ──
const placesFile = () => path.join(app.getPath('userData'), 'windows.json');
function savedWindows() {
  try {
    const list = JSON.parse(fs.readFileSync(placesFile(), 'utf8'));
    const seen = new Set();
    return list.filter(({ no, bounds: b }) => Number.isInteger(no) && no >= 1 && no <= MOST_WINDOWS && !seen.has(no) && seen.add(no) && [b?.x, b?.y, b?.width, b?.height].every(Number.isInteger));
  } catch { return []; }
}
let saving;
function savePlaces() {
  clearTimeout(saving);
  const list = [...windows].map(([no, w]) => ({ no, bounds: w.getNormalBounds(), maximized: w.isMaximized(), full: w.isFullScreen() }));
  try { fs.writeFileSync(placesFile(), JSON.stringify(list)); } catch (error) { console.error(error); }
}
const saveSoon = () => { clearTimeout(saving); saving = setTimeout(savePlaces, 500); };

// Can the top of it be reached, on a screen that is there? If not it comes to the first screen.
function reachable(b) {
  return screen.getAllDisplays().some(({ workArea: a }) => Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x) >= 100 && b.y >= a.y - 10 && b.y <= a.y + a.height - 50);
}
function onFirstScreen({ width, height }) {
  const a = screen.getPrimaryDisplay().workArea;
  const size = { width: Math.min(width, a.width), height: Math.min(height, a.height) };
  return { ...size, x: a.x + Math.round((a.width - size.width) / 2), y: a.y + Math.round((a.height - size.height) / 2) };
}
function bringBack() {
  for (const w of windows.values()) if (!w.isFullScreen() && !w.isMinimized() && !reachable(w.getBounds())) w.setBounds(onFirstScreen(w.getBounds()));
}

function openAnother() {
  if (!windows.size || quitting) return;
  let no = 1;
  while (windows.has(no)) no++;
  if (no > MOST_WINDOWS) return;
  const { x, y } = ours().getBounds();
  openWindow(no, { bounds: { x: x + 40, y: y + 40, width: 1280, height: 800 } });
}

function openWindow(no, { bounds, maximized, full }) {
  const place = bounds && (reachable(bounds) ? bounds : onFirstScreen(bounds));
  const window = new BrowserWindow({
    width: 1440, height: 900, ...place, minWidth: 380, minHeight: 600, backgroundColor: '#0d1418', title: NAME, show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  windows.set(no, window);
  window.once('ready-to-show', () => {
    if (maximized) window.maximize();
    window.show();
    if (full) window.setFullScreen(true);
    for (const what of ['move', 'resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) window.on(what, saveSoon);
    saveSoon();
  });
  if (beside) window.on('page-title-updated', (event, title) => { event.preventDefault(); window.setTitle(title.replace('StageWire Console', NAME)); });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`${address}#window=`)) openAnother();
    else if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(address)) event.preventDefault(); });
  // The screen is only a view of the engine, so a crashed or frozen one can simply be opened again
  window.webContents.on('render-process-gone', () => window.reload());
  window.on('unresponsive', () => window.webContents.forcefullyCrashRenderer());
  window.on('close', (event) => {
    if (quitting || windows.size > 1) return;
    event.preventDefault();
    askToQuit();
  });
  // Windows signs out or shuts down, and closes them one by one
  window.on('session-end', () => { if (!quitting) savePlaces(); quitting = true; });
  window.on('closed', () => {
    windows.delete(no);
    if (!quitting) savePlaces();
  });
  window.loadURL(no > 1 ? `${address}#window=${no}` : address);
}

let asking = false;
async function askToQuit() {
  if (asking) return;
  asking = true;
  const lost = await fetch(`${address}unsaved`, { headers: { 'x-console': '1' }, signal: AbortSignal.timeout(1000) }).then(async (r) => r.ok && (await r.text()) === 'yes', () => false);
  asking = false;
  if (quitting) return;
  const choice = dialog.showMessageBoxSync(ours(), {
    type: 'question', message: `Quit ${NAME}?`, detail: `It stops sending to the lights. ${lost ? "The show can't be saved, so the last changes will be gone. Cancel, and keep it with Save to a file." : 'The show is saved.'}`, buttons: ['Quit', 'Cancel'], defaultId: 1, cancelId: 1,
  });
  if (choice === 0) quit();
}

async function quit() {
  savePlaces();
  quitting = true;
  session.defaultSession.flushStorageData();
  await fetch(`${address}quit`, { method: 'POST', headers: { 'x-console': '1' } }).catch(() => {});
  for (let i = 0; i < 20 && (await answers()); i++) await wait(100);
  app.exit(0);
}

if (!app.requestSingleInstanceLock()) app.exit(0);
else {
  app.on('second-instance', () => { ours()?.restore(); ours()?.focus(); });
  // Cmd+Q asks too
  app.on('before-quit', (event) => { if (!quitting && windows.size) { event.preventDefault(); askToQuit(); } });
  app.on('window-all-closed', () => {});
  app.whenReady().then(() => {
    powerSaveBlocker.start('prevent-display-sleep');
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
      { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'toggleDevTools' }] },
      { role: 'window', label: 'Window', submenu: [{ label: 'Open Another Window', accelerator: 'CmdOrCtrl+N', click: openAnother }, { role: 'close' }, { role: 'minimize' }] },
    ]));
    return open();
  });
}
