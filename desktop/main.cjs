// The desktop app: starts the engine (engine/console) and shows its screen in a window.
const { app, BrowserWindow, dialog, Menu, powerSaveBlocker, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 7790;
const address = `http://127.0.0.1:${PORT}/`;
// `npm start` runs what engine/package.py made for this computer, an installed app has it inside
const parts = app.isPackaged ? path.join(process.resourcesPath, 'console') : path.join(__dirname, 'console');
const binary = {
  darwin: path.join(parts, 'console.app/Contents/MacOS/console'),
  win32: path.join(parts, 'console.exe'),
}[process.platform] ?? path.join(parts, 'console');

let window;
let quitting = false;
let engine;
let failures = 0;

const answers = () => fetch(address).then((r) => r.ok, () => false);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// The engine lives on its own: when this app crashes the lights go on, and the next start finds it again.
function startEngine() {
  const data = app.getPath('userData');
  const log = fs.openSync(path.join(data, 'engine.log'), 'w');
  const started = Date.now();
  engine = spawn(binary, ['--port', PORT, '--app', parts, '--data', path.join(data, 'show')], { detached: true, stdio: ['ignore', log, log], windowsHide: true });
  engine.unref();
  engine.once('error', (error) => { failures = 9; console.error(error); });
  engine.once('exit', () => {
    fs.closeSync(log);
    if (quitting) return;
    failures = Date.now() - started > 10000 ? 0 : failures + 1;
    if (failures < 5) setTimeout(async () => { if (!quitting && !(await answers())) startEngine(); }, 200);
  });
}

async function open() {
  if (!(await answers())) startEngine();
  for (let i = 0; i < 100 && !(await answers()); i++) await wait(100);
  if (!(await answers())) {
    dialog.showErrorBox('The lighting engine did not start', `Something else may be using port ${PORT}. There is more in ${path.join(app.getPath('userData'), 'engine.log')}`);
    return app.exit(1);
  }
  window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 380, minHeight: 600, backgroundColor: '#0d1418', title: 'StageWire Console', show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  window.once('ready-to-show', () => window.show());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(address)) event.preventDefault(); });
  window.webContents.session.setPermissionRequestHandler((_, permission, done) => done(permission === 'fullscreen'));
  // The screen is only a view of the engine, so a crashed or frozen one can simply be opened again
  window.webContents.on('render-process-gone', () => window.reload());
  window.on('unresponsive', () => window.webContents.forcefullyCrashRenderer());
  window.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    const choice = dialog.showMessageBoxSync(window, {
      type: 'question', message: 'Quit StageWire Console?', detail: 'It stops sending to the lights. The show is saved.', buttons: ['Quit', 'Cancel'], defaultId: 1, cancelId: 1,
    });
    if (choice === 0) quit();
  });
  window.loadURL(address);
}

async function quit() {
  quitting = true;
  await fetch(`${address}quit`, { method: 'POST', headers: { 'x-console': '1' } }).catch(() => {});
  for (let i = 0; i < 20 && (await answers()); i++) await wait(100);
  app.exit(0);
}

if (!app.requestSingleInstanceLock()) app.exit(0);
else {
  app.on('second-instance', () => { window?.restore(); window?.focus(); });
  // Cmd+Q asks too
  app.on('before-quit', (event) => { if (!quitting && window) { event.preventDefault(); window.close(); } });
  app.on('window-all-closed', () => {});
  app.whenReady().then(() => {
    powerSaveBlocker.start('prevent-display-sleep');
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
      { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'toggleDevTools' }] },
    ]));
    return open();
  });
}
