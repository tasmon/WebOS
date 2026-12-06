// FunDesk WEB-OS Desktop — opens FunDesk WEB-OS in its own window, full screen by default.
// It is a thin shell around the website: updates to FunDesk WEB-OS arrive on their own, and installed apps keep working offline.
const { app, BrowserWindow, shell, session, Menu, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const START_URL = process.env.WEBOS_URL || 'https://webos.asf.run/';
const HOME = new URL(START_URL);
const stateFile = () => path.join(app.getPath('userData'), 'window.json');

function readState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
  } catch {
    return {};
  }
}
function writeState(s) {
  try {
    fs.writeFileSync(stateFile(), JSON.stringify(s));
  } catch {}
}

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

function isHome(u) {
  try {
    return new URL(u).origin === HOME.origin;
  } catch {
    return false;
  }
}

function create() {
  const st = readState();
  win = new BrowserWindow({
    width: st.width || 1280,
    height: st.height || 800,
    minWidth: 480,
    minHeight: 360,
    fullscreen: st.fullscreen !== false, // full screen the first time and until you leave it
    autoHideMenuBar: true,
    backgroundColor: '#10131a',
    title: 'FunDesk WEB-OS',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.setMenuBarVisibility(false);
  win.loadURL(START_URL);

  win.webContents.on('did-fail-load', (_e, code, _d, url, isMain) => {
    if (isMain && code !== -3) win.loadFile(path.join(__dirname, 'offline.html'), { query: { url } });
  });

  // Links: FunDesk WEB-OS "own window" shortcuts open as real app windows; everything else opens in your normal browser.
  win.webContents.setWindowOpenHandler(({ url, features }) => {
    if (!/^https?:/i.test(url)) return { action: 'deny' };
    if (/popup|width=/i.test(features || '') && !isHome(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: { width: 1100, height: 760, autoHideMenuBar: true, backgroundColor: '#ffffff', webPreferences: { sandbox: true, contextIsolation: true } } };
    }
    if (isHome(url)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!isHome(url) && !url.startsWith('file:')) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });

  win.on('close', () => {
    const b = win.getNormalBounds();
    writeState({ width: b.width, height: b.height, fullscreen: win.isFullScreen() });
  });
  win.on('closed', () => (win = null));
}

// Only FunDesk WEB-OS itself may use the screen, clipboard, notifications and so on.
function lockPermissions() {
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    const ok = ['fullscreen', 'notifications', 'clipboard-sanitized-write', 'clipboard-read', 'media', 'geolocation', 'pointerLock'];
    cb(isHome(wc.getURL()) && ok.includes(permission));
  });
}

ipcMain.handle('webos:toggle-fullscreen', () => {
  if (win) win.setFullScreen(!win.isFullScreen());
  return win ? win.isFullScreen() : false;
});
ipcMain.handle('webos:quit', () => app.quit());

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  lockPermissions();
  create();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && create());
});
app.on('window-all-closed', () => app.quit());
