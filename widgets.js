// FunDesk WEB-OS — desktop widgets: small live panels you can place anywhere on the desktop.
import { h, ico, modal, toast } from './ui.js';
import { settings } from './settings.js';

const KEY = 'widgets';
const pad = 8;
let layer = null;
let selfWrite = false;
const timers = new Set(); // cleanup for the widgets currently shown

const uid = () => Math.random().toString(36).slice(2, 9);
const list = () => settings.get(KEY) || [];
function save(next) {
  selfWrite = true;
  settings.set(KEY, next);
  selfWrite = false;
}
const patchWidget = (id, patch) => save(list().map((w) => (w.id === id ? { ...w, ...patch } : w)));
const patchData = (id, patch) => save(list().map((w) => (w.id === id ? { ...w, data: { ...(w.data || {}), ...patch } } : w)));
const every = (fn, ms) => {
  const t = setInterval(fn, ms);
  timers.add(t);
  return t;
};

/* --------------------------------------------------------------- types */
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const TYPES = {
  clock: {
    title: 'Clock',
    icon: 'clock',
    desc: 'An analogue clock with the date.',
    size: [190, 226],
    build() {
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '-50 -50 100 100');
      svg.classList.add('wg-clock');
      const mk = (tag, attrs) => {
        const e = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
        svg.append(e);
        return e;
      };
      mk('circle', { r: 47, class: 'wg-face' });
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        mk('line', { x1: Math.sin(a) * 40, y1: -Math.cos(a) * 40, x2: Math.sin(a) * (i % 3 ? 43 : 37), y2: -Math.cos(a) * (i % 3 ? 43 : 37), class: 'wg-tick' });
      }
      const hh = mk('line', { class: 'wg-hand', x1: 0, y1: 3, x2: 0, y2: -23, 'stroke-width': 4 });
      const mm = mk('line', { class: 'wg-hand', x1: 0, y1: 4, x2: 0, y2: -34, 'stroke-width': 2.6 });
      const ss = mk('line', { class: 'wg-hand wg-sec', x1: 0, y1: 8, x2: 0, y2: -38, 'stroke-width': 1.2 });
      mk('circle', { r: 2.6, class: 'wg-pin' });
      const date = h('div', { class: 'wg-date' });
      const tick = () => {
        const d = new Date();
        const s = d.getSeconds();
        const m = d.getMinutes() + s / 60;
        hh.setAttribute('transform', `rotate(${((d.getHours() % 12) + m / 60) * 30})`);
        mm.setAttribute('transform', `rotate(${m * 6})`);
        ss.setAttribute('transform', `rotate(${s * 6})`);
        date.textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(d);
      };
      tick();
      every(tick, 1000);
      return h('div', { class: 'wg-center' }, svg, date);
    },
  },

  calendar: {
    title: 'Calendar',
    icon: 'bookmark',
    desc: 'This month, with today highlighted.',
    size: [248, 286],
    build() {
      let shown = new Date();
      shown.setDate(1);
      const title = h('b');
      const grid = h('div', { class: 'wg-cal' });
      const draw = () => {
        title.textContent = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(shown);
        const first = shown.getDay();
        const days = new Date(shown.getFullYear(), shown.getMonth() + 1, 0).getDate();
        const now = new Date();
        const isNow = now.getFullYear() === shown.getFullYear() && now.getMonth() === shown.getMonth();
        grid.replaceChildren(
          ...WEEK.map((d) => h('i', null, d)),
          ...Array.from({ length: first }, () => h('span')),
          ...Array.from({ length: days }, (_, i) => h('span', { class: isNow && now.getDate() === i + 1 ? 'today' : '' }, String(i + 1)))
        );
      };
      const step = (n) => () => {
        shown = new Date(shown.getFullYear(), shown.getMonth() + n, 1);
        draw();
      };
      draw();
      return h(
        'div',
        null,
        h('div', { class: 'wg-row' }, h('button', { class: 'wg-btn', type: 'button', 'aria-label': 'Previous month', onclick: step(-1) }, ico('chevronl', 15)), title, h('button', { class: 'wg-btn', type: 'button', 'aria-label': 'Next month', onclick: step(1) }, ico('chevronr', 15))),
        grid
      );
    },
  },

  notes: {
    title: 'Sticky note',
    icon: 'edit',
    desc: 'Type a quick note. It is saved on this device.',
    size: [230, 210],
    build(w) {
      let t;
      const ta = h('textarea', { class: 'wg-notes', placeholder: 'Write something…', spellcheck: 'false', 'aria-label': 'Note', maxlength: 4000 });
      ta.value = (w.data && w.data.text) || '';
      ta.addEventListener('input', () => {
        clearTimeout(t);
        t = setTimeout(() => patchData(w.id, { text: ta.value }), 400);
      });
      ta.addEventListener('blur', () => patchData(w.id, { text: ta.value }));
      return ta;
    },
  },

  todo: {
    title: 'To-do list',
    icon: 'check',
    desc: 'Tick things off as you go.',
    size: [240, 280],
    build(w) {
      let items = ((w.data && w.data.items) || []).slice(0, 40);
      const box = h('div', { class: 'wg-todo' });
      const input = h('input', { class: 'wg-input', placeholder: 'Add a task and press Enter', maxlength: 120, 'aria-label': 'New task' });
      const commit = () => patchData(w.id, { items });
      const draw = () => {
        box.replaceChildren(
          ...items.map((it, i) =>
            h(
              'label',
              { class: 'wg-task' + (it.done ? ' done' : '') },
              h('input', { type: 'checkbox', checked: !!it.done, onchange: (e) => ((items[i].done = e.target.checked), commit(), draw()) }),
              h('span', null, it.text),
              h('button', { class: 'wg-btn', type: 'button', 'aria-label': 'Remove task', onclick: (e) => (e.preventDefault(), items.splice(i, 1), commit(), draw()) }, ico('x', 13))
            )
          )
        );
      };
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !input.value.trim() || items.length >= 40) return;
        items.unshift({ text: input.value.trim(), done: false });
        input.value = '';
        commit();
        draw();
      });
      draw();
      return h('div', null, input, box);
    },
  },

  system: {
    title: 'This device',
    icon: 'monitor',
    desc: 'Battery, connection, storage and app count.',
    size: [236, 196],
    build(_w, host) {
      const rows = {
        battery: h('b', null, '—'),
        net: h('b', null, '—'),
        store: h('b', null, '—'),
        apps: h('b', null, '—'),
      };
      const bar = h('i');
      const row = (label, v) => h('div', { class: 'wg-kv' }, h('span', null, label), v);
      const refresh = async () => {
        rows.net.textContent = navigator.onLine ? 'Online' : 'Offline';
        rows.apps.textContent = String(host.apps().length);
        try {
          const e = await navigator.storage.estimate();
          const mb = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.round(n / 1e6) + ' MB');
          rows.store.textContent = `${mb(e.usage || 0)} used`;
          bar.style.width = Math.min(100, ((e.usage || 0) / (e.quota || 1)) * 100) + '%';
        } catch {
          rows.store.textContent = 'Not available';
        }
      };
      navigator.getBattery?.().then((b) => {
        const upd = () => (rows.battery.textContent = `${Math.round(b.level * 100)}%${b.charging ? ' · charging' : ''}`);
        upd();
        b.addEventListener('levelchange', upd);
        b.addEventListener('chargingchange', upd);
      }, () => (rows.battery.textContent = 'Not available'));
      if (!navigator.getBattery) rows.battery.textContent = 'Not available';
      refresh();
      every(refresh, 15000);
      return h('div', null, row('Battery', rows.battery), row('Connection', rows.net), row('Storage', rows.store), h('div', { class: 'wg-bar' }, bar), row('Apps installed', rows.apps));
    },
  },

  weather: {
    title: 'Weather',
    icon: 'sun',
    desc: 'Current weather for a city you choose.',
    size: [240, 188],
    build(w) {
      const box = h('div', { class: 'wg-weather' });
      const CODES = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Thunderstorm' };
      const ask = (msg) => {
        const q = h('input', { class: 'wg-input', placeholder: 'City, e.g. Dhaka', 'aria-label': 'City', maxlength: 60 });
        const go = async () => {
          if (!q.value.trim()) return;
          q.disabled = true;
          try {
            const r = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + encodeURIComponent(q.value.trim()))).json();
            const p = r.results && r.results[0];
            if (!p) throw new Error('not found');
            patchData(w.id, { city: p.name + (p.country_code ? ', ' + p.country_code : ''), lat: p.latitude, lon: p.longitude });
            w.data = { ...(w.data || {}), city: p.name + (p.country_code ? ', ' + p.country_code : ''), lat: p.latitude, lon: p.longitude };
            load();
          } catch {
            q.disabled = false;
            box.querySelector('.wg-msg').textContent = 'Could not find that city. Check the spelling and your connection.';
          }
        };
        q.addEventListener('keydown', (e) => e.key === 'Enter' && go());
        box.replaceChildren(h('div', { class: 'wg-msg' }, msg || 'Which city?'), q, h('button', { class: 'wg-link', type: 'button', onclick: go }, 'Show weather'));
        setTimeout(() => q.focus(), 50);
      };
      const load = async () => {
        const d = w.data || {};
        if (d.lat == null) return ask();
        box.replaceChildren(h('div', { class: 'wg-msg' }, 'Loading…'));
        try {
          const r = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${d.lat}&longitude=${d.lon}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`)).json();
          const c = r.current;
          box.replaceChildren(
            h('div', { class: 'wg-wcity' }, d.city, h('button', { class: 'wg-link', type: 'button', onclick: () => ask() }, 'Change')),
            h('div', { class: 'wg-wtemp' }, Math.round(c.temperature_2m) + '°'),
            h('div', { class: 'wg-msg' }, (CODES[c.weather_code] || 'Weather') + ` · H ${Math.round(r.daily.temperature_2m_max[0])}° L ${Math.round(r.daily.temperature_2m_min[0])}°`),
            h('div', { class: 'wg-msg' }, `Humidity ${c.relative_humidity_2m}% · Wind ${Math.round(c.wind_speed_10m)} km/h`)
          );
        } catch {
          box.replaceChildren(h('div', { class: 'wg-msg' }, 'Weather is not available right now.'), h('button', { class: 'wg-link', type: 'button', onclick: load }, 'Try again'));
        }
      };
      load();
      every(() => (navigator.onLine && (w.data || {}).lat != null ? load() : 0), 30 * 60 * 1000);
      return box;
    },
  },

  apps: {
    title: 'Quick launch',
    icon: 'grid',
    desc: 'Your most used apps, one tap away.',
    size: [248, 206],
    build(_w, host) {
      const box = h('div', { class: 'wg-launch' });
      const draw = () => {
        const mine = [...host.apps()].sort((a, b) => (b.openCount || 0) - (a.openCount || 0)).slice(0, 6);
        const sys = [['store', 'Store', 'store'], ['browser', 'Browser', 'globe'], ['media', 'Media', 'music'], ['settings', 'Settings', 'settings']];
        const items = [...mine.map((a) => ({ name: a.name, run: () => host.openApp(a), tile: host.tileFor?.(a) })), ...sys.slice(0, Math.max(0, 6 - mine.length)).map(([id, n, i]) => ({ name: n, run: () => host.openSystem(id), icon: i }))];
        box.replaceChildren(
          ...items.map((it) => h('button', { class: 'wg-app', type: 'button', onclick: it.run }, h('span', { class: 'wg-app-t' }, it.tile || ico(it.icon || 'package', 22)), h('span', null, it.name)))
        );
      };
      draw();
      const off = host.onAppsChange(draw);
      timers.add({ off }); // cleaned up with the others
      return box;
    },
  },
};

/* --------------------------------------------------------------- layout */
const bounds = () => ({ w: innerWidth, h: innerHeight - 70 });
function clampPos(x, y, el) {
  const b = bounds();
  return [Math.max(pad, Math.min(x, b.w - el.offsetWidth - pad)), Math.max(pad, Math.min(y, b.h - el.offsetHeight - pad))];
}
function place(el, w) {
  const [x, y] = clampPos(w.x, w.y, el);
  el.style.transform = `translate(${x}px, ${y}px)`;
  return [x, y];
}
/** The first free place, filling columns from the right edge, top to bottom. */
function nextSpot(size) {
  const b = bounds();
  const gap = 14;
  const rects = list().map((t) => ({ x: t.x, y: t.y, w: (TYPES[t.type] || { size: [240, 200] }).size[0], h: (TYPES[t.type] || { size: [240, 200] }).size[1] }));
  const free = (x, y) => rects.every((r) => x + size[0] + gap <= r.x || x >= r.x + r.w + gap || y + size[1] + gap <= r.y || y >= r.y + r.h + gap);
  const top = innerWidth > 720 ? 130 : 20;
  for (let x = b.w - size[0] - 24; x >= pad; x -= size[0] + gap) {
    for (let y = top; y + size[1] <= b.h - pad; y += 16) if (free(x, y)) return [x, y];
    if (top > 20) for (let y = 20; y + size[1] <= top + 20 && y + size[1] <= b.h - pad; y += 16) if (free(x, y)) return [x, y];
  }
  return [Math.max(pad, b.w - size[0] - 24), top];
}

function mount(w, host) {
  const t = TYPES[w.type];
  if (!t) return null;
  const el = h(
    'section',
    { class: 'widget wgt-' + w.type, 'data-id': w.id, style: { width: t.size[0] + 'px', height: t.size[1] + 'px' }, 'aria-label': t.title },
    h('header', { class: 'wg-head' }, ico(t.icon, 14), h('span', null, t.title), h('button', { class: 'wg-btn', type: 'button', title: 'Remove widget', 'aria-label': 'Remove ' + t.title }, ico('x', 14))),
    h('div', { class: 'wg-body' })
  );
  el.querySelector('.wg-btn').onclick = () => {
    save(list().filter((x) => x.id !== w.id));
    el.remove();
  };
  el.querySelector('.wg-body').append(t.build(w, host));
  layer.append(el);
  place(el, w);

  // drag by the header (or anywhere that is not a control)
  const head = el.querySelector('.wg-head');
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    head.setPointerCapture(e.pointerId);
    const cur = list().find((x) => x.id === w.id) || w;
    const sx = e.clientX - cur.x;
    const sy = e.clientY - cur.y;
    let pos = [cur.x, cur.y];
    el.classList.add('moving');
    const move = (ev) => {
      pos = clampPos(ev.clientX - sx, ev.clientY - sy, el);
      el.style.transform = `translate(${pos[0]}px, ${pos[1]}px)`;
    };
    const up = () => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', up);
      head.removeEventListener('pointercancel', up);
      el.classList.remove('moving');
      patchWidget(w.id, { x: Math.round(pos[0]), y: Math.round(pos[1]) });
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
  });
  return el;
}

function render(host) {
  timers.forEach((t) => (t.off ? t.off() : clearInterval(t)));
  timers.clear();
  layer.replaceChildren();
  layer.hidden = !settings.get('showWidgets');
  if (layer.hidden) return;
  list().forEach((w) => mount(w, host));
}

/* --------------------------------------------------------------- public */
export function widgetTypes() {
  return Object.entries(TYPES).map(([type, t]) => ({ type, ...t }));
}

export function addWidget(type, host) {
  const t = TYPES[type];
  if (!t) return;
  if (list().length >= 12) return toast('That is plenty of widgets. Remove one before adding another.');
  const [x, y] = nextSpot(t.size);
  settings.patch({ showWidgets: true, [KEY]: [...list(), { id: uid(), type, x, y, data: {} }] });
}

/** A small picker that lists the widget types. */
export function chooseWidget(host) {
  return modal({
    title: 'Add a widget',
    icon: 'grid',
    width: 440,
    actions: [{ label: 'Close', value: null }],
    content: (m) =>
      h(
        'div',
        { class: 'wg-pick' },
        ...widgetTypes().map((t) =>
          h('button', { class: 'wg-pick-item', type: 'button', onclick: () => (addWidget(t.type, host), m.close(t.type)) }, h('span', { class: 'wg-pick-ico' }, ico(t.icon, 22)), h('span', null, h('b', null, t.title), h('small', null, t.desc)))
        )
      ),
  });
}

export function initWidgets(host) {
  layer = document.getElementById('widgets');
  render(host);
  settings.subscribe((keys) => {
    if (keys.includes('showWidgets') || ((keys.includes(KEY) || keys.includes('*')) && !selfWrite)) render(host);
  });
  addEventListener('resize', () => layer.querySelectorAll('.widget').forEach((el) => {
    const w = list().find((x) => x.id === el.dataset.id);
    if (w) place(el, w);
  }));
}
