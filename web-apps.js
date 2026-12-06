// FunDesk WEB-OS — web shortcuts: add any website as an app icon that opens in a FunDesk WEB-OS window (or its own browser window).
import { resizeImage } from './icon-pick.js';
import { h, ico, modal, toast } from './ui.js';
import { getApp, putApp } from './db.js';
import { api } from './store-api.js';

/* Many popular sites tell the browser "never show me inside another page". FunDesk WEB-OS cannot override that, so for
 * these we default to opening them in their own browser window, which still feels like an app on a computer. */
const NO_FRAME = [
  'whatsapp.com', 'facebook.com', 'messenger.com', 'instagram.com', 'x.com', 'twitter.com', 'google.com', 'gmail.com',
  'youtube.com', 'github.com', 'linkedin.com', 'netflix.com', 'amazon.com', 'paypal.com', 'discord.com', 'tiktok.com',
  'outlook.com', 'live.com', 'office.com', 'microsoft.com', 'apple.com', 'reddit.com', 'spotify.com', 'twitch.tv',
  'telegram.org', 'slack.com', 'zoom.us', 'dropbox.com', 'pinterest.com', 'snapchat.com', 'bing.com', 'yahoo.com',
];
export const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
export const blocksFraming = (url) => {
  const host = hostOf(url);
  return NO_FRAME.some((d) => host === d || host.endsWith('.' + d));
};

const frameCache = new Map();
/** Can this site be shown inside a FunDesk WEB-OS window? Known sites are answered at once; for others the server reads the site's own rules. */
export async function canFrame(url) {
  if (blocksFraming(url)) return false;
  const host = hostOf(url);
  if (!host) return true;
  if (frameCache.has(host)) return frameCache.get(host);
  try {
    const r = await api('GET', 'site/check?url=' + encodeURIComponent(url));
    frameCache.set(host, r.framable !== false);
    return r.framable !== false;
  } catch {
    return true; // cannot tell (offline, no server): try it and let the hint bar help
  }
}

/** Turns what a person typed into a safe http(s) address, or null. Plain http is upgraded to https. */
export function normalizeUrl(input) {
  let s = String(input || '').trim();
  if (!s || /\s/.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
  if (u.protocol === 'http:' && !/^(localhost|127\.|192\.168\.|10\.)/.test(u.hostname)) u.protocol = 'https:';
  return u.href;
}

function niceName(url) {
  const parts = hostOf(url).split('.');
  while (parts.length > 2 && ['web', 'app', 'www', 'm', 'mail', 'my'].includes(parts[0])) parts.shift();
  const base = parts.length > 1 ? parts[parts.length - 2] : parts[0] || 'Website';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

export const faviconOf = (url) => {
  try {
    return new URL('/favicon.ico', url).href;
  } catch {
    return '';
  }
};

/** A framed website with a small hint bar. Used by link apps and by the Browser. */
export function framedSite(url, { onExternal, title = 'Website' } = {}) {
  const frame = h('iframe', {
    class: 'web-frame',
    src: url,
    title,
    referrerpolicy: 'strict-origin-when-cross-origin',
    sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals allow-presentation',
    allow: 'fullscreen; clipboard-write; autoplay; picture-in-picture; microphone; camera; geolocation',
    allowfullscreen: true,
  });
  const host = hostOf(url);
  const key = 'webos.hint.' + host;
  let seen = false;
  try {
    seen = sessionStorage.getItem(key) === '1';
  } catch {}
  const bar = h(
    'div',
    { class: 'web-hint', hidden: seen },
    ico('info', 15),
    h('span', null, 'Blank page? Some sites do not allow being shown inside another page.'),
    onExternal && h('button', { class: 'btn small', type: 'button', onclick: onExternal }, 'Open in a new window'),
    h('button', { class: 'btn small ghost icon', type: 'button', 'aria-label': 'Dismiss', onclick: () => { bar.hidden = true; try { sessionStorage.setItem(key, '1'); } catch {} } }, ico('x', 14))
  );
  const el = h('div', { class: 'web-wrap' }, bar, frame);
  return { el, frame, reload: () => (frame.src = frame.src) };
}

/** Opens a site in its own small browser window (a real window on a computer, a new tab on a phone). */
export function openPopup(url, w = 1100, hgt = 760) {
  // Not "noopener": that makes window.open always return null, which looked like a blocked pop-up even when it opened.
  const win = window.open(url, '_blank', `popup=yes,width=${w},height=${hgt}`);
  if (!win) return toast('Your browser blocked the new window. Allow pop-ups for this site and try again.', { kind: 'error' });
  try {
    win.opener = null;
  } catch {}
}

// "popup" is what most people want: the site runs in its own browser tab or window, exactly as the website intends.
const MODES = [
  { value: 'popup', label: 'In its own browser tab (recommended)' },
  { value: 'window', label: 'Inside a FunDesk WEB-OS window' },
];
const LABELS = { popup: 'In its own browser tab', window: 'Inside a FunDesk WEB-OS window', tab: 'In a new browser tab' };
export const modeLabel = (m) => LABELS[m] || LABELS.popup;

/** A new web shortcut record, ready for putApp(). Extra fields (for example storeId) can be passed in `extra`. */
export async function newLinkRecord({ url, name, openIn = 'popup', description = '', extra = {} }) {
  const base = 'web-' + (hostOf(url) + new URL(url).pathname).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  let id = base;
  for (let i = 2; await getApp(id); i++) id = base + '-' + i;
  const now = Date.now();
  return {
    id, name: (name || niceName(url)).slice(0, 60), description: description || hostOf(url), version: '', author: '', display: 'window', width: 1000, height: 680, icon: null, size: 0, fileCount: 0,
    source: 'link', sourceUrl: url, installedAt: now, updatedAt: now, lastOpened: 0, openCount: 0, pinned: false,
    kind: 'link', url, openIn, favicon: faviconOf(url), ...extra,
  };
}

/**
 * Add or edit a web shortcut. Resolves to the saved app record, or null.
 * opts: { app (to edit), url, name }
 */
export function openShortcutDialog(opts = {}) {
  const editing = opts.app || null;
  const url = h('input', { class: 'input', type: 'text', inputmode: 'url', placeholder: 'web.whatsapp.com or https://…', value: editing ? editing.url : opts.url || '', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off' });
  const name = h('input', { class: 'input', maxlength: '60', placeholder: 'Name', value: editing ? editing.name : opts.name || '' });
  const mode = h('select', { class: 'select full' }, MODES.map((m) => h('option', { value: m.value }, m.label)));
  mode.value = editing && editing.openIn === 'window' ? 'window' : 'popup';
  const hint = h('div', { class: 'hint-box', hidden: true });
  const err = h('div', { class: 'form-err', role: 'alert', hidden: true });
  // Optional own icon: a picture from the device, or an explicit online lookup
  let iconBlob = editing ? editing.icon || null : null;
  let favicon = editing ? editing.favicon || '' : '';
  let iconTouched = false;
  const iconPrev = h('div', { class: 'wa-icon-prev' });
  const iconFile = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const iconMsg = h('div', { class: 'hint' });
  let prevUrl = '';
  const drawIcon = () => {
    if (prevUrl) URL.revokeObjectURL(prevUrl);
    prevUrl = '';
    if (iconBlob) {
      prevUrl = URL.createObjectURL(iconBlob);
      iconPrev.replaceChildren(h('img', { src: prevUrl, alt: '' }));
    } else if (favicon) iconPrev.replaceChildren(h('img', { src: favicon, alt: '', referrerpolicy: 'no-referrer', onerror: (e) => e.target.replaceWith(h('span', null, '?')) }));
    else iconPrev.replaceChildren(h('span', null, '?'));
  };
  const iconPick = h('button', { class: 'btn', type: 'button' }, 'Choose picture…');
  const iconFind = h('button', { class: 'btn', type: 'button' }, 'Find online');
  const iconReset = h('button', { class: 'btn', type: 'button' }, 'Reset');
  iconPick.onclick = () => iconFile.click();
  iconFile.onchange = async () => {
    if (!iconFile.files[0]) return;
    try {
      iconBlob = await resizeImage(iconFile.files[0], 128);
      iconTouched = true;
      iconMsg.textContent = '';
    } catch (e) {
      iconMsg.textContent = e.message;
    }
    iconFile.value = '';
    drawIcon();
  };
  iconFind.onclick = () => {
    const u = normalizeUrl(url.value);
    if (!u) return (iconMsg.textContent = 'Enter the website address first.');
    iconBlob = null;
    favicon = 'https://icons.duckduckgo.com/ip3/' + hostOf(u) + '.ico';
    iconTouched = true;
    iconMsg.textContent = 'Looked up through DuckDuckGo. If it still looks wrong, choose your own picture.';
    drawIcon();
  };
  iconReset.onclick = () => {
    const u = normalizeUrl(url.value);
    iconBlob = null;
    favicon = u ? faviconOf(u) : '';
    iconTouched = true;
    iconMsg.textContent = '';
    drawIcon();
  };
  drawIcon();
  let nameTouched = !!(editing || opts.name);
  let modeTouched = !!editing;

  const sync = () => {
    const u = normalizeUrl(url.value);
    if (u && !nameTouched) name.value = niceName(u);
    const blocked = !!u && blocksFraming(u);
    hint.hidden = !blocked;
    mode.disabled = false;
    if (u && !blocked) {
      const asked = u;
      canFrame(u).then((ok) => {
        if (ok || normalizeUrl(url.value) !== asked) return;
        hint.hidden = false;
        hint.replaceChildren(ico('info', 16), h('span', null, `${hostOf(u)} does not allow being shown inside other pages, so it needs its own browser tab.`));
        mode.value = 'popup';
        mode.disabled = true;
      });
    }
    if (blocked) {
      hint.replaceChildren(ico('info', 16), h('span', null, `${hostOf(u)} does not allow being shown inside other pages, so it needs its own browser tab.`));
      mode.value = 'popup';
      mode.disabled = true;
    }
  };
  name.addEventListener('input', () => (nameTouched = true));
  mode.addEventListener('change', () => (modeTouched = true));
  url.addEventListener('input', sync);
  sync();

  return modal({
    title: editing ? 'Edit web shortcut' : 'Add a web shortcut',
    icon: 'shortcut',
    width: 480,
    content: h(
      'div',
      { class: 'form-stack' },
      h('p', { class: 'modal-text' }, 'Turn any website into an app icon, for example a web mail, chat or dashboard page. It needs internet to open.'),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Website address'), url),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Name'), name),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Open it'), mode),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Icon'), h('div', { class: 'row', style: 'gap:8px;align-items:center;flex-wrap:wrap' }, iconPrev, iconPick, iconFind, iconReset, iconFile), iconMsg),
      hint,
      err
    ),
    actions: [
      { label: 'Cancel', value: null },
      {
        label: editing ? 'Save' : 'Add shortcut',
        kind: 'primary',
        onClick: async (api) => {
          err.hidden = true;
          const u = normalizeUrl(url.value);
          if (!u) {
            err.textContent = 'Enter a website address such as example.com.';
            err.hidden = false;
            return false;
          }
          const nm = (name.value.trim() || niceName(u)).slice(0, 60);
          let rec;
          if (editing) rec = { ...editing, name: nm, url: u, sourceUrl: u, description: editing.storeId ? editing.description : hostOf(u), openIn: mode.value, favicon: iconTouched ? favicon : faviconOf(u), icon: iconBlob, updatedAt: Date.now() };
          else {
            rec = await newLinkRecord({ url: u, name: nm, openIn: mode.value });
            if (iconTouched) {
              rec.icon = iconBlob;
              if (favicon) rec.favicon = favicon;
            }
          }
          await putApp(rec);
          api.close(rec);
          return false;
        },
      },
    ],
  });
}
