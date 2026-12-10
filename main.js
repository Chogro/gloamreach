// Gloamreach desktop: a window around the game, plus automatic updates from GitHub releases.
const { app, BrowserWindow, Menu, ipcMain, shell, protocol } = require('electron');
const path = require('path');
const fs = require('fs');

let win = null;
let updateState = null; // last update event, so a page that loads late still hears it

// Development checks (GL_SHOT) get a throwaway data folder, so they never read or overwrite real saves.
if (process.env.GL_SHOT) app.setPath('userData', fs.mkdtempSync(path.join(require('os').tmpdir(), 'gloamreach-test-')));

// The game is a set of ES modules, which browsers will not load from file:// pages. The app serves
// its web/ folder from app://gloamreach/ instead; saves live under that address too.
const WEB = path.join(__dirname, 'web');
const ORIGIN = 'app://gloamreach';
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};
function serve(request) {
  const url = new URL(request.url);
  const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.normalize(path.join(WEB, rel));
  if (!file.startsWith(WEB + path.sep)) return new Response('Not found', { status: 404 });
  try {
    const body = fs.readFileSync(file);
    return new Response(body, { headers: { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' } });
  } catch (e) {
    return new Response('Not found', { status: 404 });
  }
}

// One copy at a time: opening the game again brings the open window forward.
if (!process.env.GL_MULTI && !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); }
});

// The window comes back where and how big it was.
const boundsFile = () => path.join(app.getPath('userData'), 'window.json');
function loadBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(boundsFile(), 'utf8'));
    if (b && b.width >= 960 && b.height >= 600) return b;
  } catch (e) {}
  return null;
}
function saveBounds() {
  if (!win || win.isDestroyed()) return;
  try {
    const b = { ...win.getNormalBounds(), max: win.isMaximized(), full: win.isFullScreen() };
    fs.writeFileSync(boundsFile(), JSON.stringify(b));
  } catch (e) {}
}

function createWindow() {
  const b = loadBounds();
  win = new BrowserWindow({
    width: b ? b.width : 1280,
    height: b ? b.height : 800,
    ...(b && Number.isFinite(b.x) ? { x: b.x, y: b.y } : {}),
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#050403',
    title: 'Gloamreach',
    icon: path.join(WEB, 'icon.png'),
    autoHideMenuBar: true,
    // development checks open the window without taking keyboard focus from whatever the user is doing
    show: !process.env.GL_SHOT,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // development checks keep drawing while their window sits behind others
      backgroundThrottling: !process.env.GL_SHOT,
    },
  });
  if (b && b.max) win.maximize();
  if (b && b.full) win.setFullScreen(true);
  win.on('close', saveBounds);
  Menu.setApplicationMenu(null);
  win.loadURL(`${ORIGIN}/index.html${process.env.GL_PLAY ? '?gltest' : ''}`);

  // Links open in the browser; the game window never navigates away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN + '/')) e.preventDefault();
  });
  // F11 toggles full screen.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    }
  });

  // Development check: GL_SHOT=<file.png> saves a picture of the window and quits.
  // With GL_PLAY=1 it starts a new game first, so the picture shows the world rather than the title.
  if (process.env.GL_SHOT) {
    win.showInactive();
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        if (process.env.GL_PLAY) {
          await win.webContents.executeJavaScript(
            "window.__g.G.freeLook = true; window.__g.start(null); window.__g.pl.yaw = -0.6; 'ok'").catch((e) => console.error(e));
          await new Promise((r) => setTimeout(r, 3500));
        }
        const report = await win.webContents.executeJavaScript(
          "JSON.stringify({ started: !!(window.__g && window.__g.G.started), desktop: !!window.glDesktop, load: (document.getElementById('loadTxt') || {}).textContent, app: (document.getElementById('appMsg') || {}).textContent, log: [...document.querySelectorAll('#log > *')].map((e) => e.textContent), quests: window.__g && window.__g.P.quests, slots: [...document.querySelectorAll('#bar > .slot')].map((e) => e.className), mana: window.__g && window.__g.pl.mana, stam: window.__g && window.__g.pl.stam })").catch((e) => String(e));
        console.log('GL_REPORT', report);
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.GL_SHOT, img.toPNG());
        app.quit();
      }, Number(process.env.GL_SHOT_DELAY || 12000));
    });
    win.webContents.on('console-message', (e) => {
      const lvl = e.level !== undefined ? e.level : 0;
      if (lvl === 'error' || lvl === 3) console.log('PAGE ERROR', e.message);
    });
  }
}

function setupUpdates() {
  if (!app.isPackaged) return;
  let autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (e) {
    return;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  const send = (type, info) => {
    updateState = { type, version: info && info.version };
    if (win && !win.isDestroyed()) win.webContents.send('gl-update', updateState);
  };
  autoUpdater.on('update-available', (info) => send('available', info));
  autoUpdater.on('update-downloaded', (info) => send('ready', info));
  autoUpdater.on('error', () => {});
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 30 * 60 * 1000);
  ipcMain.on('gl-restart', () => autoUpdater.quitAndInstall());
}

ipcMain.handle('gl-update-state', () => updateState);
ipcMain.handle('gl-version', () => app.getVersion());
ipcMain.on('gl-fullscreen', () => { if (win && !win.isDestroyed()) win.setFullScreen(!win.isFullScreen()); });
ipcMain.on('gl-quit', () => app.quit());

app.whenReady().then(() => {
  protocol.handle('app', serve);
  createWindow();
  setupUpdates();
});
app.on('window-all-closed', () => app.quit());
