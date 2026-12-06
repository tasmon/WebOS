// FunDesk WEB-OS — the shell: boot, desktop, taskbar, start menu, notifications, lock screen, app launching.
import { logo } from './icons.js';
import { h, ico, $, toast, modal, confirmBox, showMenu, closeMenu, download, promptBox } from './ui.js';
import { OS } from './config.js';
import { settings, DEFAULTS, checkPin, hasPin } from './settings.js';
import { applyWallpaper } from './wallpaper.js';
import * as db from './db.js';
import * as wm from './wm.js';
import { appTile, systemTile, forgetIcon } from './tile.js';
import { tidyImage } from './icon-pick.js';
import { openInstaller, announceInstall, readDrop, hasDraggedFiles } from './install-ui.js';
import { exportAppZip, InstallError } from './installer.js';
import { buildAppManager } from './app-manager.js';
import { buildSettings } from './app-settings.js';
import { buildAbout } from './app-about.js';
import { buildHelp } from './app-help.js';
import { buildStore } from './app-store.js';
import { buildBrowser } from './app-browser.js';
import { buildMedia } from './app-media.js';
import { buildPdf } from './app-pdf.js';
import { buildTetris } from './app-tetris.js';
import { openShortcutDialog, framedSite, openPopup, newLinkRecord, canFrame } from './web-apps.js';
import { post as apiPost } from './store-api.js';
import { initWidgets, chooseWidget } from './widgets.js';
import { canInstall, promptInstall, onInstallChange } from './pwa.js';

/* ================================================================= state */
let apps = [];
const appSubs = new Set();
const notifications = [];
const instances = new Map(); // window key -> { destroy, go }

const SYS = {
  store: { title: 'Store', icon: 'store', color: '#e4572e', w: 960, h: 640 },
  browser: { title: 'Browser', icon: 'globe', color: '#118ab2', w: 1000, h: 660 },
  media: { title: 'Media Player', icon: 'music', color: '#d1457a', w: 860, h: 560 },
  pdf: { title: 'PDF Reader', icon: 'pdf', color: '#c1272d', w: 820, h: 660 },
  tetris: { title: 'Tetris', icon: 'gamepad', color: '#6c4ab6', w: 500, h: 600 },
  manager: { title: 'App Manager', icon: 'package', color: '#3a5ccc', w: 880, h: 580 },
  settings: { title: 'Settings', icon: 'settings', color: '#4b5563', w: 920, h: 620 },
  help: { title: 'Help', icon: 'help', color: '#e09f1f', w: 720, h: 620 },
  about: { title: 'About FunDesk WEB-OS', icon: 'info', color: '#0f9d8a', w: 480, h: 620 },
};

async function tidyIcons() {
  // v1.5: one-time pass that trims white/transparent borders off icons already installed.
  try {
    if (!localStorage.getItem('webos.iconsTidy15')) {
      for (const a of apps) {
        if (a.icon && a.icon.size < 600 * 1024) {
          const b = await tidyImage(a.icon);
          if (b !== a.icon) { a.icon = b; await db.putApp(a); forgetIcon(a.id); }
        }
      }
      localStorage.setItem('webos.iconsTidy15', '1');
    }
  } catch {}
}
const emitApps = () => appSubs.forEach((f) => f());
async function reloadApps() {
  apps = await db.listApps();
  emitApps();
  drawDesktop();
  drawTaskbar();
}
const findApp = (id) => apps.find((a) => a.id === id);

/* ================================================================= host */
const host = {
  apps: () => apps,
  notify: (title, body, app) => record(title, body, app),
  tileFor: (a) => appTile(a),
  addWidget: () => chooseWidget(host),
  deskItems: () => allDeskEntries().map((e) => ({ key: e.key, name: e.name, system: !!e.system })),
  onAppsChange: (fn) => (appSubs.add(fn), () => appSubs.delete(fn)),
  openApp,
  openSystem,
  reloadApps,
  lock: () => showLock(),
  welcome: () => showWelcome(),
  async install(opts = {}) {
    const result = await openInstaller(opts);
    if (result) {
      await reloadApps();
      announceInstall(result, openApp);
    }
    return result;
  },
  /** Installs an app listed in the Store (always from its GitHub repository) and remembers which listing it came from. */
  async installFromStore(sa) {
    if (sa.kind === 'link') {
      // web apps are added as shortcuts that open in their own browser tab: nothing is downloaded
      const rec = await newLinkRecord({ url: sa.url, name: sa.title, openIn: 'popup', description: sa.description, extra: { storeId: sa.id, author: sa.publisherName || '', ...(sa.iconUrl ? { favicon: sa.iconUrl } : {}) } });
      await db.putApp(rec);
      await reloadApps();
      toast(`${rec.name} was added to your desktop.`, { kind: 'success', actions: [{ label: 'Open', onClick: () => openApp(rec) }] });
      record('App added', `${rec.name} was installed from the Store.`, rec);
      let counted = false;
      try {
        counted = !!(await apiPost('store/apps/' + encodeURIComponent(sa.id) + '/download')).counted;
      } catch {}
      return { result: { app: rec }, counted };
    }
    let prefill = `${sa.owner}/${sa.repo}`;
    if (sa.ref || sa.subdir) prefill = `https://github.com/${sa.owner}/${sa.repo}/tree/${encodeURIComponent(sa.ref || 'HEAD')}${sa.subdir ? '/' + sa.subdir : ''}`;
    const result = await openInstaller({ tab: 'github', prefill, autoStart: true });
    if (!result) return null;
    result.app.storeId = sa.id;
    await db.putApp(result.app);
    await reloadApps();
    announceInstall(result, openApp);
    let counted = false;
    try {
      counted = !!(await apiPost('store/apps/' + encodeURIComponent(sa.id) + '/download')).counted;
    } catch {}
    return { result, counted };
  },
  /** Adds (or edits) a web shortcut: any website as an app icon. */
  async addShortcut(opts = {}) {
    const rec = await openShortcutDialog(opts);
    if (rec) {
      forgetIcon(rec.id);
      await reloadApps();
      toast(opts.app ? 'Shortcut updated.' : `${rec.name} was added to your desktop.`, { kind: 'success', actions: opts.app ? [] : [{ label: 'Open', onClick: () => openApp(rec) }] });
    }
    return rec;
  },
  async uninstall(app, silent = false) {
    wm.closeByApp(app.id);
    await host.clearData(app.id);
    await db.deleteApp(app.id);
    forgetIcon(app.id);
    await reloadApps();
    if (!silent) {
      toast(`${app.name} was uninstalled.`, { kind: 'success' });
      record('App removed', `${app.name} was uninstalled.`);
    }
  },
  async rename(app, name) {
    app.name = name;
    await db.putApp(app);
    await reloadApps();
  },
  async togglePin(app) {
    app.pinned = !app.pinned;
    await db.putApp(app);
    drawTaskbar();
    emitApps();
  },
  toggleSysPin(id) {
    const p = new Set(settings.get('pinned'));
    p.has(id) ? p.delete(id) : p.add(id);
    settings.set('pinned', [...p]);
  },
  async unpinAll() {
    settings.set('pinned', []);
    for (const a of apps) if (a.pinned) ((a.pinned = false), await db.putApp(a));
    drawTaskbar();
    emitApps();
  },
  async clearData(id) {
    const P = `webos:${id}:`;
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(P)) localStorage.removeItem(k);
      }
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith(P)) sessionStorage.removeItem(k);
      }
    } catch {}
    try {
      if (indexedDB.databases) for (const d of await indexedDB.databases()) if (d.name.startsWith(P)) indexedDB.deleteDatabase(d.name);
    } catch {}
  },
  async factoryReset() {
    wm.closeAll();
    try {
      if (indexedDB.databases) for (const d of await indexedDB.databases()) indexedDB.deleteDatabase(d.name);
    } catch {}
    await db.wipeDatabase();
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {}
    try {
      for (const k of await caches.keys()) await caches.delete(k);
      for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    } catch {}
    location.reload();
  },
};

/* ======================================================= service worker */
let swReady = null;
function initSW() {
  if (swReady) return swReady;
  swReady = (async () => {
    if (!('serviceWorker' in navigator)) return false;
    try {
      await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
      await navigator.serviceWorker.ready;
      return true;
    } catch (e) {
      console.warn('Service worker failed', e);
      return false;
    }
  })();
  return swReady;
}

/* ================================================================== icons */
// If the icon files are missing from the website, draw them once and keep them for the service worker.
async function ensureIcons() {
  try {
    if (!('caches' in window) || !(await initSW())) return;
    const defs = [['/icon-192.png', 192, false], ['/icon-512.png', 512, false], ['/icon-maskable-512.png', 512, true]];
    const cache = await caches.open('webos-icons');
    let made = false;
    for (const [path, size, maskable] of defs) {
      const r = await fetch(path, { cache: 'no-store' }).catch(() => null);
      if (r && r.ok && (r.headers.get('content-type') || '').startsWith('image/')) continue;
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(logo(size));
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      if (maskable) {
        g.fillStyle = '#1b2140';
        g.fillRect(0, 0, size, size);
        const s = size * 0.78;
        g.drawImage(img, (size - s) / 2, (size - s) / 2, s, s); // keep the logo inside the safe zone
      } else g.drawImage(img, 0, 0, size, size);
      const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
      await cache.put(path, new Response(blob, { headers: { 'Content-Type': 'image/png' } }));
      made = true;
    }
    // Chrome only offers "Install" after it can load the icons, so reload once after making them.
    if (made && !sessionStorage.getItem('webos.iconsReload')) {
      sessionStorage.setItem('webos.iconsReload', '1');
      location.reload();
    }
  } catch (e) {
    console.warn('Icon check failed', e);
  }
}

/* ============================================================== launching */
const sysIconFn = (id) => () => systemTile(SYS[id].icon, SYS[id].color);

async function openLinkApp(app, opts) {
  app.lastOpened = Date.now();
  app.openCount = (app.openCount || 0) + 1;
  db.putApp(app).catch(() => {});
  let mode = app.openIn || 'window';
  if (opts.tab || settings.get('appOpenMode') === 'tab') mode = 'tab';
  if (mode === 'tab') return void window.open(app.url, '_blank', 'noopener,noreferrer');
  if (mode === 'popup') return openPopup(app.url, app.width || 1100, app.height || 760);
  if (!(await canFrame(app.url))) {
    toast(`${app.name} cannot be shown inside a FunDesk WEB-OS window, so it opened in its own window.`);
    return openPopup(app.url, app.width || 1100, app.height || 760);
  }
  const view = framedSite(app.url, { title: app.name, onExternal: () => openPopup(app.url, app.width || 1100, app.height || 760) });
  wm.create({
    key: 'app:' + app.id,
    appId: app.id,
    title: app.name,
    content: view.el,
    width: app.width || 1000,
    height: app.height || 680,
    iconFn: () => appTile(app),
    actions: [
      { icon: 'refresh', title: 'Reload', onClick: () => view.reload() },
      { icon: 'external', title: 'Open in its own window', onClick: () => openPopup(app.url) },
    ],
  });
}

async function openApp(app, opts = {}) {
  app = findApp(app.id) || app;
  if (app.kind === 'link') return openLinkApp(app, opts);
  if (!(await initSW())) {
    toast('FunDesk WEB-OS needs service workers to run apps. They may be disabled in private browsing or by your browser settings.', { kind: 'error', title: "Can't open app", timeout: 9000 });
    return;
  }
  app.lastOpened = Date.now();
  app.openCount = (app.openCount || 0) + 1;
  db.putApp(app).catch(() => {});
  const url = `/apps/${app.id}/`;
  if (opts.tab || settings.get('appOpenMode') === 'tab' || app.display === 'tab') {
    window.open(url, '_blank');
    return;
  }
  wm.create({
    key: 'app:' + app.id,
    appId: app.id,
    title: app.name,
    url,
    width: app.width || 900,
    height: app.height || 600,
    maximized: app.display === 'fullscreen',
    iconFn: () => appTile(app),
    actions: [
      { icon: 'refresh', title: 'Reload app', onClick: (w) => w.iframe && (w.iframe.src = w.iframe.src) },
      { icon: 'external', title: 'Open in a new tab', onClick: () => window.open(url, '_blank') },
      { icon: 'fullscreen', title: 'Full screen', onClick: (w) => w.iframe?.requestFullscreen?.().catch(() => {}) },
    ],
  });
}

function openSystem(id, arg) {
  const def = SYS[id];
  const key = 'sys:' + id;
  const existing = wm.byKey(key);
  if (existing) {
    wm.focus(existing.id);
    if (id === 'settings' && arg) instances.get(key)?.go?.(arg);
    if (id === 'manager' && arg) instances.get(key)?.select?.(arg);
    if (id === 'store' && arg) instances.get(key)?.go?.(arg.view, arg.id);
    if (id === 'browser' && typeof arg === 'string') instances.get(key)?.go?.(arg);
    return;
  }
  let inst;
  let content;
  if (id === 'store') {
    inst = buildStore(host, arg);
    content = inst.el;
  } else if (id === 'browser') {
    inst = buildBrowser(host, typeof arg === 'string' ? arg : '');
    content = inst.el;
  } else if (id === 'media') {
    inst = buildMedia(host);
    content = inst.el;
  } else if (id === 'pdf') {
    inst = buildPdf(host);
    content = inst.el;
  } else if (id === 'tetris') {
    inst = buildTetris(host);
    content = inst.el;
  } else if (id === 'manager') {
    inst = buildAppManager(host);
    content = inst.el;
  } else if (id === 'settings') {
    inst = buildSettings(host, arg || 'appearance');
    content = inst.el;
  } else if (id === 'help') content = buildHelp(host);
  else content = buildAbout(host);
  instances.set(key, inst || {});
  wm.create({
    key,
    title: def.title,
    iconFn: sysIconFn(id),
    content,
    width: def.w,
    height: def.h,
    minW: id === 'about' ? 360 : id === 'tetris' ? 300 : 340,
    minH: 360,
    onClose: () => {
      inst?.destroy?.();
      instances.delete(key);
    },
  });
  if (id === 'manager' && arg) inst.select(arg);
}

/* ================================================================ desktop */
const isCoarse = () => matchMedia('(pointer: coarse)').matches;

function sortedApps() {
  const by = {
    name: (a, b) => a.name.localeCompare(b.name),
    newest: (a, b) => b.installedAt - a.installedAt,
    oldest: (a, b) => a.installedAt - b.installedAt,
  }[settings.get('sortApps')];
  return [...apps].sort(by);
}

function dIcon(key, name, tile, onOpen, menu) {
  const b = h('button', { class: 'dicon', title: name, 'aria-label': name, dataset: { key } }, tile, h('span', { class: 'dlabel' }, name));
  let last = 0;
  b.addEventListener('click', () => {
    if (Date.now() - (b._dragEnd || 0) < 350) return; // the click that ends a drag is not an "open"
    $$sel(b);
    if (settings.get('openWith') === 'single' || isCoarse()) onOpen();
    else if (Date.now() - last < 450) onOpen();
    last = Date.now();
  });
  b.addEventListener('keydown', (e) => e.key === 'Enter' && onOpen());
  b.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (b._dragEnd && Date.now() - b._dragEnd < 600) return;
    $$sel(b);
    showMenu(e.clientX, e.clientY, menu());
  });
  enableDrag(b, key);
  return b;
}

/* ---- icon placement: icons sit on a grid; positions are remembered per icon ---- */
const GAP = 4;
const PAD = 14;
let deskItems = []; // [{ key, el }]
let dragging = false;

function deskMetrics() {
  const d = $('#desktop');
  const cs = getComputedStyle(d);
  const cw = parseFloat(cs.getPropertyValue('--cell-w')) || 100;
  const ch = parseFloat(cs.getPropertyValue('--cell-h')) || 124;
  return {
    cw,
    ch,
    cols: Math.max(1, Math.floor((d.clientWidth - PAD * 2 + GAP) / (cw + GAP))),
    rows: Math.max(1, Math.floor((d.clientHeight - PAD * 2 + GAP) / (ch + GAP))),
  };
}
const cellKey = (c, r) => c + ',' + r;

/** Saved cells first; icons without a (valid, free) cell fill the first free cells, top to bottom. */
function placement(m) {
  const saved = settings.get('iconPos') || {};
  const taken = new Map();
  const pos = new Map();
  const loose = [];
  for (const it of deskItems) {
    const p = saved[it.key];
    const ok = Array.isArray(p) && Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[0] >= 0 && p[0] < m.cols && p[1] >= 0 && p[1] < m.rows && !taken.has(cellKey(p[0], p[1]));
    if (ok) {
      taken.set(cellKey(p[0], p[1]), it.key);
      pos.set(it.key, [p[0], p[1]]);
    } else loose.push(it);
  }
  let c = 0;
  let r = 0;
  for (const it of loose) {
    while (taken.has(cellKey(c, r))) {
      if (++r >= m.rows) {
        r = 0;
        c++;
      }
    }
    taken.set(cellKey(c, r), it.key);
    pos.set(it.key, [c, r]);
  }
  return { pos, taken };
}

function layoutDesktop() {
  if (dragging) return;
  const m = deskMetrics();
  const { pos } = placement(m);
  for (const it of deskItems) {
    const [c, r] = pos.get(it.key);
    it.el.style.left = PAD + c * (m.cw + GAP) + 'px';
    it.el.style.top = PAD + r * (m.ch + GAP) + 'px';
  }
}
let layoutQueued = false;
const queueLayout = () => {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => ((layoutQueued = false), layoutDesktop()));
};
addEventListener('resize', queueLayout);

function enableDrag(b, key) {
  let st = null;
  let cell = null;
  let ghost = null;
  const pointCell = (x, y, m) => [
    Math.min(m.cols - 1, Math.max(0, Math.floor((x - PAD + GAP / 2) / (m.cw + GAP)))),
    Math.min(m.rows - 1, Math.max(0, Math.floor((y - PAD + GAP / 2) / (m.ch + GAP)))),
  ];
  b.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const r = b.getBoundingClientRect();
    st = { id: e.pointerId, sx: e.clientX, sy: e.clientY, gx: e.clientX - r.left, gy: e.clientY - r.top, moved: false };
  });
  b.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    if (!st.moved) {
      if (Math.hypot(e.clientX - st.sx, e.clientY - st.sy) < 8) return; // a tap or a click, not a drag
      st.moved = true;
      dragging = true;
      closeMenu();
      b.setPointerCapture(e.pointerId);
      b.classList.add('dragging');
      $$sel(b);
      ghost = h('div', { class: 'drop-cell' });
      $('#desktop').append(ghost);
    }
    const dr = $('#desktop').getBoundingClientRect();
    const m = deskMetrics();
    b.style.left = e.clientX - dr.left - st.gx + 'px';
    b.style.top = e.clientY - dr.top - st.gy + 'px';
    cell = pointCell(e.clientX - dr.left, e.clientY - dr.top, m);
    ghost.style.left = PAD + cell[0] * (m.cw + GAP) + 'px';
    ghost.style.top = PAD + cell[1] * (m.ch + GAP) + 'px';
  });
  const finish = (e, cancelled) => {
    if (!st || e.pointerId !== st.id) return;
    const s = st;
    st = null;
    if (!s.moved) return;
    dragging = false;
    b.classList.remove('dragging');
    ghost?.remove();
    ghost = null;
    b._dragEnd = Date.now();
    if (cancelled || !cell) return layoutDesktop();
    const m = deskMetrics();
    const { pos, taken } = placement(m);
    const next = {};
    pos.forEach((v, k) => (next[k] = v)); // freeze everything where it is now, so nothing shuffles later
    const other = taken.get(cellKey(cell[0], cell[1]));
    if (other && other !== key) next[other] = pos.get(key); // dropped on another icon: swap places
    next[key] = cell;
    settings.set('iconPos', { ...(settings.get('iconPos') || {}), ...next });
    layoutDesktop();
  };
  b.addEventListener('pointerup', (e) => finish(e, false));
  b.addEventListener('pointercancel', (e) => finish(e, true));
}
function $$sel(el) {
  document.querySelectorAll('.dicon.sel').forEach((x) => x.classList.remove('sel'));
  el?.classList.add('sel');
}

const isHidden = (key) => settings.get('hiddenIcons').includes(key);
function toggleHidden(key) {
  const s = new Set(settings.get('hiddenIcons'));
  s.has(key) ? s.delete(key) : s.add(key);
  settings.set('hiddenIcons', [...s]);
}
const hideItem = (key) => ({ label: isHidden(key) ? 'Show on desktop' : 'Hide from desktop', icon: isHidden(key) ? 'eye' : 'eyeoff', onClick: () => toggleHidden(key) });

function appMenu(app) {
  return [
    { label: 'Open', icon: 'external', onClick: () => openApp(app) },
    { label: 'Open in new tab', icon: 'globe', onClick: () => openApp(app, { tab: true }) },
    { separator: true },
    { label: app.pinned ? 'Unpin from taskbar' : 'Pin to taskbar', icon: 'pin', onClick: () => host.togglePin(app) },
    { label: 'Rename…', icon: 'edit', onClick: async () => { const v = await promptBox({ title: 'Rename app', label: 'Name', value: app.name }); if (v) host.rename(app, v.slice(0, 60)); } },
    ...(app.kind === 'link' ? [{ label: 'Edit shortcut…', icon: 'edit', onClick: () => host.addShortcut({ app }) }] : [{ label: 'Export as ZIP', icon: 'upload', onClick: async () => { const t = toast('Preparing ZIP…', { timeout: 0 }); try { download(await exportAppZip(app), app.id + '.zip'); } catch (e) { toast(e.message, { kind: 'error' }); } t.close(); } }]),
    { label: 'Details', icon: 'info', onClick: () => openSystem('manager', app.id) },
    hideItem('app:' + app.id),
    { separator: true },
    { label: 'Uninstall', icon: 'trash', danger: true, onClick: async () => { if (await confirmBox({ title: `Uninstall ${app.name}?`, message: 'The app and its saved data will be removed from this browser.', confirmLabel: 'Uninstall', danger: true })) host.uninstall(app); } },
  ];
}
function sysMenu(id) {
  return [
    { label: 'Open', icon: 'external', onClick: () => openSystem(id) },
    { label: settings.get('pinned').includes(id) ? 'Unpin from taskbar' : 'Pin to taskbar', icon: 'pin', onClick: () => host.toggleSysPin(id) },
    hideItem('sys:' + id),
  ];
}

function allDeskEntries() {
  const out = [];
  for (const id of Object.keys(SYS)) out.push({ key: 'sys:' + id, name: SYS[id].title, system: true, tile: () => systemTile(SYS[id].icon, SYS[id].color), open: () => openSystem(id), menu: () => sysMenu(id) });
  out.push({
    key: 'sys:install',
    name: 'Install app',
    system: true,
    tile: () => systemTile('plus', '#2f9e44'),
    open: () => host.install(),
    menu: () => [{ label: 'Install app…', icon: 'plus', onClick: () => host.install() }, hideItem('sys:install')],
  });
  for (const app of sortedApps()) out.push({ key: 'app:' + app.id, name: app.name, tile: () => appTile(app), open: () => openApp(app), menu: () => appMenu(app) });
  return out;
}

function drawDesktop() {
  const d = $('#desktop');
  d.replaceChildren();
  deskItems = [];
  const hidden = new Set(settings.get('hiddenIcons'));
  for (const e of allDeskEntries()) {
    if ((e.system && !settings.get('showSystemIcons')) || hidden.has(e.key)) continue;
    const el = dIcon(e.key, e.name, e.tile(), e.open, e.menu);
    d.append(el);
    deskItems.push({ key: e.key, el });
  }
  if (!deskItems.length && apps.length) {
    d.append(
      h('div', { class: 'empty-desktop' }, h('h2', null, 'Your icons are hidden'), h('p', null, 'Your apps are still in the start menu.'), h('button', { class: 'btn primary', onclick: () => settings.patch({ hiddenIcons: [], showSystemIcons: true }) }, ico('eye', 16), 'Show all icons'))
    );
  }
  layoutDesktop();
}

$('#desktop').addEventListener('pointerdown', (e) => {
  if (e.target === e.currentTarget) $$sel(null);
});
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('.dicon, input, textarea, .win, .panel, .modal, #taskbar')) return;
  e.preventDefault();
  showMenu(e.clientX, e.clientY, [
    { label: 'Open Store', icon: 'store', onClick: () => openSystem('store') },
    { label: 'Add web shortcut…', icon: 'shortcut', onClick: () => host.addShortcut() },
    { label: 'Add widget…', icon: 'grid', onClick: () => chooseWidget(host) },
    { label: 'Install app…', icon: 'plus', onClick: () => host.install() },
    { label: 'Refresh', icon: 'refresh', onClick: () => reloadApps() },
    { label: 'Auto arrange icons', icon: 'grid', onClick: () => settings.set('iconPos', {}) },
    ...(settings.get('hiddenIcons').length ? [{ label: `Show hidden icons (${settings.get('hiddenIcons').length})`, icon: 'eye', onClick: () => settings.set('hiddenIcons', []) }] : []),
    { separator: true },
    { label: 'Change wallpaper', icon: 'image', onClick: () => openSystem('settings', 'appearance') },
    { label: 'Settings', icon: 'settings', onClick: () => openSystem('settings') },
    { label: 'Help', icon: 'help', onClick: () => openSystem('help') },
    { label: 'About FunDesk WEB-OS', icon: 'info', onClick: () => openSystem('about') },
  ]);
});

/* ========================================================== full screen */
function toggleFullscreen() {
  if (window.webosDesktop?.toggleFullscreen) return void window.webosDesktop.toggleFullscreen();
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => toast('Your browser did not allow full screen here.'));
}
addEventListener('keydown', (e) => {
  if (e.key === 'F11' && document.documentElement.requestFullscreen) {
    e.preventDefault();
    toggleFullscreen();
  }
});
// "Start in full screen": browsers only allow it after a tap or key press, so it happens on the first one.
if (settings.get('fullscreenStart') && !window.webosDesktop) {
  const once = () => {
    removeEventListener('pointerdown', once, true);
    removeEventListener('keydown', once, true);
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  };
  addEventListener('pointerdown', once, true);
  addEventListener('keydown', once, true);
}

/* ================================================================ clock */
const fmtTime = (d, secs) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: secs ? '2-digit' : undefined, hour12: !settings.get('clock24') }).format(d);
const fmtDate = (d, long) => new Intl.DateTimeFormat(undefined, long ? { weekday: 'long', month: 'long', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
let clockEls = null;
function tickClock() {
  const now = new Date();
  if (clockEls) {
    clockEls.time.textContent = fmtTime(now, settings.get('clockSeconds'));
    clockEls.date.textContent = fmtDate(now);
    clockEls.date.hidden = !settings.get('showDate');
  }
  $('.dc-time').textContent = fmtTime(now, false);
  $('.dc-date').textContent = fmtDate(now, true);
  const lt = $('#lock .time');
  if (lt) {
    lt.textContent = fmtTime(now, false);
    $('#lock .date').textContent = fmtDate(now, true);
  }
}
setInterval(tickClock, 1000);

/* ============================================================== taskbar */
let startBtn, itemsEl, trayEl, bellBadge, netBtn, installBtn;
let panel = null;

function buildTaskbar() {
  const tb = $('#taskbar');
  tb.className = 'glass';
  startBtn = h('button', { class: 'tb-btn tb-start', title: 'Start (Alt+A)', 'aria-label': 'Start menu', 'aria-haspopup': 'true', onclick: () => togglePanel('start'), html: logo(26, 'logo') });
  itemsEl = h('div', { id: 'tb-items' });
  const time = h('b');
  const date = h('span');
  clockEls = { time, date };
  netBtn = h('button', { class: 'tb-btn tb-hide-m', title: 'Network', 'aria-label': 'Network status', onclick: () => toast(navigator.onLine ? 'You are online.' : 'You are offline. Installed apps still work.', { kind: navigator.onLine ? 'success' : 'info' }) });
  bellBadge = h('span', { class: 'badge', hidden: true });
  const bell = h('button', { class: 'tb-btn', title: 'Notifications', 'aria-label': 'Notifications', onclick: () => togglePanel('notif') }, ico('bell', 18), bellBadge);
  installBtn = h('button', { class: 'tb-btn', title: 'Install FunDesk WEB-OS on this device', 'aria-label': 'Install FunDesk WEB-OS', hidden: true, onclick: () => promptInstall() }, ico('download', 18));
  const clock = h('button', { class: 'tb-btn tb-clock', title: 'Calendar', onclick: () => togglePanel('cal') }, time, date);
  const showDesk = h('button', { class: 'tb-btn tb-hide-m', title: 'Show desktop (Alt+D)', 'aria-label': 'Show desktop', onclick: () => wm.minimizeAll() }, ico('monitor', 18));
  const fsBtn = h('button', { class: 'tb-btn tb-hide-m', title: 'Full screen (F11)', 'aria-label': 'Toggle full screen', onclick: () => toggleFullscreen() }, ico('fullscreen', 18));
  trayEl = h('div', { id: 'tb-tray' }, installBtn, netBtn, fsBtn, bell, clock, showDesk);
  tb.replaceChildren(startBtn, itemsEl, trayEl);
  const syncNet = () => {
    netBtn.replaceChildren(ico(navigator.onLine ? 'wifi' : 'wifioff', 18));
    netBtn.title = navigator.onLine ? 'Online' : 'Offline';
  };
  let netSeen = navigator.onLine;
  const netNote = () => {
    if (netSeen === navigator.onLine) return;
    netSeen = navigator.onLine;
    record(netSeen ? 'Back online' : 'You are offline', netSeen ? 'Your connection is back. Store and web shortcuts work again.' : 'Installed apps still work. The Store and web shortcuts need internet.');
  };
  addEventListener('online', netNote);
  addEventListener('offline', netNote);
  addEventListener('online', syncNet);
  addEventListener('offline', syncNet);
  syncNet();
  const syncInstall = () => (installBtn.hidden = !canInstall());
  onInstallChange(syncInstall);
  syncInstall();

  // auto-hide
  let hideT;
  const peek = () => (clearTimeout(hideT), tb.classList.add('peek'));
  const unpeek = () => {
    clearTimeout(hideT);
    hideT = setTimeout(() => !panel && tb.classList.remove('peek'), 700);
  };
  $('#tb-hot').addEventListener('pointerenter', peek);
  tb.addEventListener('pointerenter', peek);
  tb.addEventListener('pointerleave', unpeek);
  tb.addEventListener('focusin', peek);
  tb.addEventListener('focusout', unpeek);
}

function taskbarEntries() {
  const out = [];
  const used = new Set();
  for (const id of settings.get('pinned')) {
    if (!SYS[id]) continue;
    const key = 'sys:' + id;
    used.add(key);
    out.push({ title: SYS[id].title, iconFn: sysIconFn(id), win: wm.byKey(key), open: () => openSystem(id), menu: sysMenu(id), pinned: true, sys: id });
  }
  for (const a of apps.filter((x) => x.pinned)) {
    const key = 'app:' + a.id;
    used.add(key);
    out.push({ title: a.name, iconFn: () => appTile(a), win: wm.byKey(key), open: () => openApp(a), menu: appMenu(a), pinned: true });
  }
  for (const w of wm.list()) {
    if (w.key && used.has(w.key)) continue;
    const sys = w.key?.startsWith('sys:') ? w.key.slice(4) : null;
    const app = w.appId && findApp(w.appId);
    out.push({ title: w.title, iconFn: w.iconFn, win: w, open: () => wm.focus(w.id), menu: app ? appMenu(app) : sys ? sysMenu(sys) : [], pinned: false });
  }
  return out;
}

function drawTaskbar() {
  if (!itemsEl) return;
  const entries = taskbarEntries();
  itemsEl.replaceChildren(
    ...entries.map((e) => {
      const w = e.win;
      const cls = ['tb-btn'];
      if (w) cls.push('running');
      if (w && wm.activeWindow() === w && w.state !== 'min') cls.push('active');
      if (w?.state === 'min') cls.push('min-state');
      const b = h('button', { class: cls.join(' '), title: e.title, 'aria-label': e.title }, h('span', { class: 'ico' }, e.iconFn()), h('span', { class: 'tb-label' }, e.title));
      b.addEventListener('click', () => (w ? wm.toggleMinimize(w.id) : e.open()));
      b.addEventListener('auxclick', (ev) => ev.button === 1 && w && wm.close(w.id));
      b.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        const items = [...(e.menu || [])];
        if (w) items.push({ separator: true }, { label: 'Close window', icon: 'x', onClick: () => wm.close(w.id) });
        const r = b.getBoundingClientRect();
        const m = showMenu(r.left, settings.get('taskbarPos') === 'top' ? r.bottom + 6 : r.top, items);
        if (settings.get('taskbarPos') !== 'top') m.style.top = Math.max(6, r.top - m.offsetHeight - 6) + 'px';
      });
      return b;
    })
  );
}
wm.onChange(drawTaskbar);

/* ================================================================ panels */
function closePanel() {
  if (!panel) return;
  panel.cleanup?.();
  panel.el.remove();
  panel.btn?.classList.remove('on');
  panel = null;
  $('#taskbar').classList.remove('peek');
}
function togglePanel(name) {
  const same = panel?.name === name;
  closePanel();
  if (same) return;
  closeMenu();
  const builders = { start: startPanel, notif: notifPanel, cal: calPanel };
  const p = builders[name]();
  p.name = name;
  $('#panels').append(p.el);
  panel = p;
  p.btn?.classList.add('on');
  $('#taskbar').classList.add('peek');
  p.focus?.();
}
document.addEventListener(
  'pointerdown',
  (e) => {
    if (panel && !panel.el.contains(e.target) && !e.target.closest('#taskbar')) closePanel();
  },
  true
);
document.addEventListener('keydown', (e) => e.key === 'Escape' && panel && closePanel());
window.addEventListener('blur', () => setTimeout(() => document.activeElement?.tagName === 'IFRAME' && closePanel(), 0));

function startPanel() {
  const search = h('input', { type: 'search', placeholder: 'Search apps and settings', 'aria-label': 'Search apps', spellcheck: 'false', autocomplete: 'off' });
  const scroll = h('div', { class: 'panel-scroll' });
  const cell = (name, tile, fn) => h('button', { class: 'app-cell', title: name, onclick: () => (closePanel(), fn()) }, tile, h('span', { class: 'n' }, name));
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const sys = Object.entries(SYS).filter(([, d]) => !q || d.title.toLowerCase().includes(q));
    const list = sortedApps().filter((a) => !q || (a.name + ' ' + a.description).toLowerCase().includes(q));
    scroll.replaceChildren();
    if (!q || 'install'.includes(q) || 'add'.includes(q)) {
      scroll.append(h('div', { class: 'panel-title' }, 'System'), h('div', { class: 'app-grid' }, sys.map(([id, d]) => cell(d.title, systemTile(d.icon, d.color), () => openSystem(id))), cell('Install app', systemTile('plus', '#22c55e'), () => host.install()), cell('Web shortcut', systemTile('shortcut', '#14b8a6'), () => host.addShortcut())));
    }
    if (list.length) scroll.append(h('div', { class: 'panel-title' }, q ? 'Apps' : `Your apps (${list.length})`), h('div', { class: 'app-grid' }, list.map((a) => h('button', { class: 'app-cell', title: a.name, onclick: () => (closePanel(), openApp(a)), oncontextmenu: (e) => { e.preventDefault(); showMenu(e.clientX, e.clientY, appMenu(a)); } }, appTile(a), h('span', { class: 'n' }, a.name)))));
    else if (!q) scroll.append(h('div', { class: 'none' }, 'No apps yet. Choose “Install app” to add your first one.'));
    else if (!sys.length) scroll.append(h('div', { class: 'none' }, `Nothing found for “${search.value}”.`));
  };
  search.addEventListener('input', draw);
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') scroll.querySelector('.app-cell')?.click();
  });
  draw();
  const foot = h(
    'div',
    { class: 'panel-foot' },
    h('div', { class: 'me' }, h('span', { class: 'avatar' }, 'W'), h('div', null, h('b', null, OS.name), h('small', null, `v${OS.version} · stored on this device`))),
    h(
      'div',
      { style: 'display:flex;gap:2px' },
      hasPin() && h('button', { class: 'btn ghost icon small', title: 'Lock', 'aria-label': 'Lock', onclick: () => (closePanel(), showLock()) }, ico('lock', 16)),
      h('button', { class: 'btn ghost icon small', title: 'Settings', 'aria-label': 'Settings', onclick: () => (closePanel(), openSystem('settings')) }, ico('settings', 16)),
      h('button', { class: 'btn ghost icon small', title: 'Restart FunDesk WEB-OS', 'aria-label': 'Restart', onclick: () => location.reload() }, ico('power', 16))
    )
  );
  return { el: h('div', { class: 'panel start glass' }, h('div', { class: 'panel-search' }, ico('search', 16), search), scroll, foot), btn: startBtn, focus: () => search.focus() };
}

function notifPanel() {
  const list = h('div', { class: 'panel-scroll' });
  const draw = () => {
    list.replaceChildren();
    if (!notifications.length) list.append(h('div', { class: 'none' }, 'No notifications'));
    notifications.forEach((n) =>
      list.append(
        h('div', { class: 'nitem' }, n.app ? appTile(n.app) : systemTile('bell', '#64748b'), h('div', { style: 'min-width:0;flex:1' }, h('b', null, n.title), n.body && h('span', null, n.body)), h('time', null, fmtTime(new Date(n.time), false)))
      )
    );
  };
  draw();
  setBadge(0, true);
  return {
    el: h('div', { class: 'panel notif glass' }, h('div', { class: 'panel-title', style: 'margin:1rem 1.25rem 0' }, 'Notifications', h('button', { class: 'btn small ghost', onclick: () => ((notifications.length = 0), draw()) }, 'Clear all')), list),
    btn: null,
  };
}
let unread = 0;
function setBadge(n, reset) {
  unread = reset ? 0 : unread + n;
  bellBadge.hidden = !unread;
  bellBadge.textContent = unread > 9 ? '9+' : unread;
}
/** Adds an entry to the notification list without a pop-up (used for things that already show their own message). */
function record(title, body, app) {
  notify(title, body, app, true);
}
export function notify(title, body, app, quiet) {
  notifications.unshift({ title, body, app, time: Date.now() });
  notifications.length = Math.min(notifications.length, 50);
  if (panel?.name === 'notif') panel.el.replaceWith((panel.el = notifPanel().el));
  else setBadge(1);
  if (!quiet && settings.get('notifications')) toast(body, { title, timeout: 5000, iconName: 'bell' });
}

function calPanel() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dows = [...Array(7)].map((_, i) => new Intl.DateTimeFormat(undefined, { weekday: 'narrow' }).format(new Date(2023, 0, 1 + i)));
  const cells = [...dows.map((d) => h('span', { class: 'dow' }, d))];
  for (let i = 0; i < first.getDay(); i++) cells.push(h('span'));
  for (let d = 1; d <= days; d++) cells.push(h('span', { class: d === now.getDate() ? 'today' : '' }, d));
  return { el: h('div', { class: 'panel cal glass' }, h('h3', null, new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(now)), h('div', { class: 'cal-grid' }, cells)) };
}

/* ====================================================== messages from apps */
addEventListener('message', (e) => {
  const d = e.data;
  if (e.origin !== location.origin || !d || d.webos !== 1) return;
  const w = wm.byFrame(e.source);
  if (!w) return;
  const app = w.appId && findApp(w.appId);
  switch (d.type) {
    case 'notify':
      notify(String(d.title || app?.name || 'App').slice(0, 80), String(d.body || '').slice(0, 300), app);
      break;
    case 'close':
      wm.close(w.id, true);
      break;
    case 'title':
      wm.setTitle(w.id, String(d.title).slice(0, 80));
      break;
    case 'focus':
      wm.focus(w.id);
      break;
    case 'key':
      shortcut(d);
      break;
  }
});

/* ============================================================= shortcuts */
function shortcut(e) {
  if (!e.altKey || e.ctrlKey || e.metaKey) return false;
  const k = (e.key || '').toLowerCase();
  const w = wm.activeWindow();
  if (k === 'w' && w) wm.close(w.id);
  else if (k === 'm' && w) wm.minimize(w.id);
  else if (k === 'd') wm.minimizeAll();
  else if (k === 'a') togglePanel('start');
  else if (k === 'i') host.install();
  else return false;
  return true;
}
addEventListener('keydown', (e) => shortcut(e) && e.preventDefault());

/* =========================================================== drag & drop */
let dragDepth = 0;
addEventListener('dragenter', (e) => {
  if (!hasDraggedFiles(e) || e.target.closest?.('.accepts-files')) return;
  dragDepth++;
  $('#dropzone').classList.add('show');
  $('#dropzone .dz-ico').replaceChildren(ico('download', 44));
});
addEventListener('dragleave', () => {
  if (--dragDepth <= 0) {
    dragDepth = 0;
    $('#dropzone').classList.remove('show');
  }
});
addEventListener('dragover', (e) => hasDraggedFiles(e) && e.preventDefault());
addEventListener('drop', async (e) => {
  if (!hasDraggedFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $('#dropzone').classList.remove('show');
  if (e.target.closest?.('.modal, .accepts-files')) return;
  try {
    const r = await readDrop(e.dataTransfer);
    host.install({ preload: { files: r.files, name: r.name, source: r.source } });
  } catch (err) {
    toast(err instanceof InstallError ? err.message : 'Could not read that: ' + err.message, { kind: 'error' });
  }
});

/* ================================================================= lock */
let locked = false;
function setInert(v) {
  ['#desktop', '#windows', '#taskbar', '#panels', '#deskclock'].forEach((s) => ($(s).inert = v));
}
function showLock() {
  if (locked || !hasPin()) return;
  locked = true;
  closePanel();
  closeMenu();
  const input = h('input', { type: 'password', inputmode: 'numeric', placeholder: 'PIN', 'aria-label': 'PIN', autocomplete: 'off', maxlength: 12 });
  const msg = h('small');
  const tryUnlock = async () => {
    if (await checkPin(input.value)) {
      $('#lock').hidden = true;
      $('#lock').replaceChildren();
      setInert(false);
      locked = false;
    } else {
      msg.textContent = 'Wrong PIN';
      input.classList.remove('bad');
      void input.offsetWidth;
      input.classList.add('bad');
      input.value = '';
    }
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && tryUnlock());
  const lock = $('#lock');
  lock.replaceChildren(h('div', { class: 'lock-card' }, h('div', { class: 'time' }), h('div', { class: 'date' }), h('div', { class: 'avatar' }, 'W'), h('div', null, h('b', null, OS.name)), input, msg, h('button', { class: 'btn', onclick: tryUnlock }, 'Unlock')));
  lock.hidden = false;
  setInert(true);
  tickClock();
  setTimeout(() => input.focus(), 50);
}

/* ============================================================== welcome */
function showWelcome() {
  const step = (n, t, d) => h('div', { style: 'display:flex;gap:.8rem;margin-top:.9rem' }, h('span', { class: 'chip ok', style: 'height:26px;width:26px;justify-content:center;flex:none' }, n), h('div', null, h('b', null, t), h('div', { class: 'hint' }, d)));
  return modal({
    title: 'Welcome to FunDesk WEB-OS',
    icon: 'zap',
    width: 480,
    content: h('div', null, h('p', { class: 'modal-text' }, 'A tiny operating system that lives in your browser. Install any static website as an app and run it in a window.'),
      step('1', 'Get a ZIP', 'Any static site: a ZIP from GitHub, your build folder, or a folder with an index.html.'),
      step('2', 'Drop it on the desktop', 'Or choose Install app. You can also install straight from a GitHub link.'),
      step('3', 'Open it', 'Apps work offline and keep their own saved data. Right-click icons for more options.')),
    actions: [{ label: 'Maybe later', value: false }, { label: 'Install an app', value: true, kind: 'primary' }],
  }).then((v) => v && host.install());
}

/* ================================================================== boot */
async function boot() {
  const started = performance.now();
  if (settings.get('firstRun') && !settings.get('pinned').length) settings.patch({ pinned: ['store', 'manager', 'settings', 'help'] });
  applyWallpaper();
  buildTaskbar();
  tickClock();
  try {
    apps = await db.listApps();
    await tidyIcons();
  } catch (e) {
    toast('Storage is unavailable in this browser mode. Apps cannot be installed.', { kind: 'error', timeout: 0 });
  }
  drawDesktop();
  drawTaskbar();
  initWidgets(host);
  initSW().then(ensureIcons);
  settings.subscribe((keys) => {
    if (keys.some((k) => ['showSystemIcons', 'sortApps', 'hiddenIcons', '*'].includes(k))) drawDesktop();
    else if (keys.some((k) => ['iconPos', 'iconSize', 'fontScale', 'showLabels', 'taskbarPos', 'taskbarAutoHide'].includes(k))) queueLayout();
    if (keys.some((k) => ['pinned', 'taskbarLabels', '*'].includes(k))) drawTaskbar();
    if (keys.some((k) => ['clock24', 'clockSeconds', 'showDate', 'desktopClock', '*'].includes(k))) tickClock();
  });

  const minBoot = settings.get('bootAnimation') ? 950 : 0;
  await new Promise((r) => setTimeout(r, Math.max(0, minBoot - (performance.now() - started))));
  $('#boot').classList.add('gone');
  setTimeout(() => $('#boot').remove(), 700);

  if (settings.get('lockOnStart') && hasPin()) showLock();
  const hadInstallLink = location.hash.startsWith('#install='); // handleDeepLink clears the hash
  handleDeepLink();
  record('Welcome to FunDesk WEB-OS', 'Open the Store to find apps, or right-click the desktop to add a web shortcut. Tip: press Alt+A for the start menu.');
  if (settings.get('firstRun')) {
    settings.set('firstRun', false);
    if (!apps.length && !hadInstallLink) setTimeout(showWelcome, 450);
  }
}

/** Share links:  https://webos.asf.run/#install=github:owner/repo   or   #install=https://…/app.zip */
function handleDeepLink() {
  if (location.hash === '#store') {
    history.replaceState(null, '', location.pathname + location.search);
    return openSystem('store');
  }
  const m = /^#install=(.+)$/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  const v = decodeURIComponent(m[1]);
  const gh = v.startsWith('github:');
  host.install({ tab: gh ? 'github' : 'url', prefill: gh ? v.slice(7) : v, autoStart: true });
}
addEventListener('hashchange', handleDeepLink);

boot();
