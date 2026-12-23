/* دفتر نونو ماركت — offline-first debt book.
 * Data lives on the phone (IndexedDB) and syncs to the shop's database whenever there is internet.
 * Balances are never typed: they are computed from the transactions.
 */
(function () {
  'use strict';
  const CFG = window.NONO_CONFIG;
  const CUR = CFG.currency;
  // Light / dark, chosen per phone
  const themePref = () => { try { return localStorage.getItem('nono-theme') || 'light'; } catch (e) { return 'light'; } };
  const darkMq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : { matches: false };
  function applyTheme() {
    const t = themePref(), dark = t === 'dark' || (t === 'auto' && darkMq.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const mc = document.querySelector('meta[name="theme-color"]'); if (mc) mc.content = dark ? '#0b2f2b' : '#0a4f49';
  }
  applyTheme();
  if (darkMq.addEventListener) darkMq.addEventListener('change', applyTheme);
  const $app = document.getElementById('app');
  const $modal = document.getElementById('modal-root');

  // Line icons (Lucide, ISC licence), kept inside this file so an icon can never be missing offline
  const ICONS = {
    book: '<path d="M15 13a3 3 0 1 0-6 0"/><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"/><circle cx="12" cy="8" r="2"/>',
    bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M22 8c0-2.3-.8-4.3-2-6"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/><path d="M4 2C2.8 3.7 2 5.7 2 8"/>',
    store: '<path d="M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5"/><path d="M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244"/><path d="M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05"/>',
    chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    mic: '<path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/>',
    gear: '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/>',
    back: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    search: '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
    adduser: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    minus: '<path d="M5 12h14"/>',
    cash: '<path d="M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17"/><path d="m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"/><path d="m2 16 6 6"/><circle cx="16" cy="9" r="2.9"/><circle cx="6" cy="5" r="3"/>',
    cal: '<path d="M16 2v3"/><path d="M17 15.5v1.7l1 .625"/><path d="M21 8.936V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.935"/><path d="M3 9h9.873"/><path d="M8 2v3"/><circle cx="17" cy="17" r="5"/>',
    chat: '<path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/>',
    file: '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    bksp: '<path d="M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z"/><path d="m12 9 6 6"/><path d="m18 9-6 6"/>',
    finger: '<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/>',
    hour: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
    cart: '<path d="m2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18"/><path d="M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25"/><circle cx="18" cy="20" r="2"/><circle cx="8" cy="20" r="2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    moon: '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>',
    camera: '<path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"/><circle cx="12" cy="13" r="3"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    sync: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="2" ry="2"/><path d="M12 18h.01"/>',
    sliders: '<path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/>',
    key: '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>',
    save: '<path d="M10 18h.01"/><path d="M12 2v8"/><path d="m15 7-3 3-3-3"/><path d="M6 18h.01"/><rect x="2" y="14" width="20" height="8" rx="2"/>',
    up: '<path d="M7 17V7h10"/><path d="M17 17 7 7"/>',
    down: '<path d="m7 7 10 10"/><path d="M17 7v10H7"/>',
    warn: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z"/>',
    thumb: '<path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88"/><path d="M7 10v12"/>',
    unlink: '<path d="m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13"/><path d="m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11"/><path d="M17 20v2"/><path d="M2 7h2"/><path d="M20 17h2"/><path d="M7 2v2"/>',
    pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
    download: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
    late: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/><path d="M6.38 18.7 4 21"/><path d="M17.64 18.67 20 21"/>',
    palette: '<path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"/><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/>',
    cut: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    calc: '<rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6"/><line x1="16" x2="16" y1="14" y2="18"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>',
    auto: '<path d="M12 2v2"/><path d="M14.837 16.385a6 6 0 1 1-7.223-7.222c.624-.147.97.66.715 1.248a4 4 0 0 0 5.26 5.259c.589-.255 1.396.09 1.248.715"/><path d="M16 12a4 4 0 0 0-4-4"/><path d="m19 5-1.256 1.256"/><path d="M20 12h2"/>',
    truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    flag: '<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"/>'
  };
  const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16);
  }));
  const cents = (n) => Math.round(Number(n || 0) * 100);
  const fromCents = (c) => c / 100;
  const fmt = (n) => {
    const v = Math.round(Number(n || 0) * 100) / 100;
    return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  };
  const money = (n, sign) => `<span class="num">${sign || ''}${fmt(n)} ${CUR}</span>`;
  const nowIso = () => new Date().toISOString();
  const pad2 = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  const monthKey = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; };
  const fmtDate = (d) => { d = new Date(d); return `${dayKey(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
  const daysSince = (d) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  const parseAmount = (s) => {
    // accept Arabic-Indic digits and Arabic decimal separator
    s = String(s || '').trim().replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/[٫,]/g, '.').replace(/[^\d.]/g, '');
    const n = Number(s);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
  };
  const parsePhone = (s) => String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\d+]/g, '');
  const normName = (s) => String(s || '').trim().toLowerCase()
    .replace(/[أإآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064B-\u0652ـ]/g, '').replace(/\s+/g, ' ');
  async function sha256(s) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  function toast(msg, ms = 2200, action) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    if (action) {
      const b = document.createElement('button'); b.textContent = action.label;
      b.onclick = () => { t.hidden = true; action.run(); };
      t.appendChild(b);
    }
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, ms);
  }
  const KIND = {
    debt: { label: 'دين', sign: 1 },
    opening: { label: 'رصيد افتتاحي', sign: 1 },
    payment: { label: 'دفعة', sign: -1 },
    adjust: { label: 'خصم / تسوية', sign: -1 }
  };

  // ---------- local storage (IndexedDB) ----------
  const DB = {
    db: null,
    open() {
      return new Promise((res, rej) => {
        const r = indexedDB.open('nono-debt-book', 1);
        r.onupgradeneeded = () => {
          const db = r.result;
          db.createObjectStore('kv');
          db.createObjectStore('customers', { keyPath: 'id' });
          db.createObjectStore('txns', { keyPath: 'id' });
        };
        r.onsuccess = () => { DB.db = r.result; res(); };
        r.onerror = () => rej(r.error);
      });
    },
    tx(store, mode, fn) {
      return new Promise((res, rej) => {
        const t = DB.db.transaction(store, mode);
        const out = fn(t.objectStore(store));
        t.oncomplete = () => res(out && out.result !== undefined ? out.result : undefined);
        t.onerror = () => rej(t.error);
      });
    },
    all(store) {
      return new Promise((res, rej) => {
        const r = DB.db.transaction(store).objectStore(store).getAll();
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
    },
    get(key) {
      return new Promise((res, rej) => {
        const r = DB.db.transaction('kv').objectStore('kv').get(key);
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
    },
    set(key, val) { return DB.tx('kv', 'readwrite', (s) => s.put(val, key)); },
    put(store, rows) { return DB.tx(store, 'readwrite', (s) => { (Array.isArray(rows) ? rows : [rows]).forEach((r) => s.put(r)); }); },
    clearAll() {
      return new Promise((res, rej) => {
        const t = DB.db.transaction(['kv', 'customers', 'txns'], 'readwrite');
        ['kv', 'customers', 'txns'].forEach((s) => t.objectStore(s).clear());
        t.oncomplete = res; t.onerror = () => rej(t.error);
      });
    }
  };

  // Extras (promises, shopping list, expiry, quick items, cash) live in their own database, so the
  // debt book's database keeps its version and an older cached copy of the app can still open it.
  const XDB = {
    db: null,
    open() {
      return new Promise((res, rej) => {
        const r = indexedDB.open('nono-extras', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('rows', { keyPath: 'id' }); };
        r.onsuccess = () => { XDB.db = r.result; res(); };
        r.onerror = () => rej(r.error);
      });
    },
    run(store, mode, fn) {
      return new Promise((res, rej) => {
        const t = XDB.db.transaction(store, mode); const q = fn(t.objectStore(store));
        t.oncomplete = () => res(q ? q.result : undefined); t.onerror = () => rej(t.error);
      });
    }
  };

  // ---------- state ----------
  const S = {
    shop: null,          // {id, name, key, settings}
    device: null,        // {id, userName}
    bio: null,           // fingerprint unlock on this phone: {id, role, pin}
    customers: new Map(),
    txns: new Map(),
    dirty: { customers: new Set(), txns: new Set(), settings: false },
    extras: new Map(),   // id -> {id, type, data, deleted, updated_at}
    xdirty: new Set(), xLastPull: null,
    lastPull: null,
    role: null,          // 'manager' | 'employee' after unlocking
    sync: { state: 'idle', at: null, error: null }
  };
  const defaults = { defaultLimit: 1000, reminderDays: 30, managerPin: null, employeePin: null,
    reminderText: 'السلام عليكم {الاسم}، تذكير لطيف من {المحل}: رصيدك الحالي {الرصيد}. شكراً إلك.' };
  const settings = () => Object.assign({}, defaults, (S.shop && S.shop.settings) || {});

  async function saveMeta() {
    await DB.set('shop', S.shop);
    await DB.set('device', S.device);
    await DB.set('dirty', { customers: [...S.dirty.customers], txns: [...S.dirty.txns], settings: S.dirty.settings });
    await DB.set('lastPull', S.lastPull);
  }
  async function loadAll() {
    S.shop = (await DB.get('shop')) || null;
    S.device = (await DB.get('device')) || null;
    S.lastPull = (await DB.get('lastPull')) || null;
    S.bio = (await DB.get('bio')) || null;
    const d = (await DB.get('dirty')) || {};
    S.dirty.customers = new Set(d.customers || []);
    S.dirty.txns = new Set(d.txns || []);
    S.dirty.settings = !!d.settings;
    (await DB.all('customers')).forEach((c) => S.customers.set(c.id, c));
    (await DB.all('txns')).forEach((t) => S.txns.set(t.id, t));
    (await XDB.run('rows', 'readonly', (s) => s.getAll())).forEach((x) => S.extras.set(x.id, x));
    const xm = (await XDB.run('kv', 'readonly', (s) => s.get('meta'))) || {};
    S.xdirty = new Set(xm.dirty || []); S.xLastPull = xm.lastPull || null;
  }
  const saveXMeta = () => XDB.run('kv', 'readwrite', (s) => { s.put({ dirty: [...S.xdirty], lastPull: S.xLastPull }, 'meta'); });
  async function saveExtra(type, data, old) {
    const x = { id: old ? old.id : uuid(), type, data: Object.assign({ created_at: nowIso(), by: S.device.userName }, old && old.data, data), deleted: false, updated_at: nowIso() };
    return putExtra(x);
  }
  const dropExtra = (x) => putExtra(Object.assign({}, x, { deleted: true, updated_at: nowIso() }));
  async function putExtra(x) {
    S.extras.set(x.id, x); S.xdirty.add(x.id);
    await XDB.run('rows', 'readwrite', (s) => { s.put(x); }); await saveXMeta(); invalidate(); scheduleSync();
    return x;
  }
  const extrasOf = (type) => [...S.extras.values()].filter((x) => x.type === type && !x.deleted);
  const pendingCount = () => S.dirty.customers.size + S.dirty.txns.size + S.xdirty.size;
  async function saveCustomer(c) {
    c.updated_at = nowIso();
    S.customers.set(c.id, c);
    S.dirty.customers.add(c.id);
    await DB.put('customers', c); await saveMeta(); invalidate(); scheduleSync();
  }
  async function saveTxn(t) {
    S.txns.set(t.id, t);
    S.dirty.txns.add(t.id);
    await DB.put('txns', t); await saveMeta(); invalidate(); scheduleSync();
  }
  async function saveSettings(patch) {
    S.shop.settings = Object.assign({}, S.shop.settings || {}, patch);
    S.dirty.settings = true;
    await saveMeta(); scheduleSync();
  }

  // ---------- derived numbers (cached until data changes) ----------
  let cache = null;
  function invalidate() { cache = null; }
  function derived() {
    if (cache) return cache;
    const bal = new Map(), lastPay = new Map(), lastTx = new Map(), byCust = new Map();
    for (const t of S.txns.values()) {
      if (!byCust.has(t.customer_id)) byCust.set(t.customer_id, []);
      byCust.get(t.customer_id).push(t);
      if (t.voided) continue;
      const k = KIND[t.kind]; if (!k) continue;
      bal.set(t.customer_id, (bal.get(t.customer_id) || 0) + k.sign * cents(t.amount));
      if (t.kind === 'payment' && (!lastPay.has(t.customer_id) || t.occurred_at > lastPay.get(t.customer_id).occurred_at)) lastPay.set(t.customer_id, t);
      if (!lastTx.has(t.customer_id) || t.occurred_at > lastTx.get(t.customer_id)) lastTx.set(t.customer_id, t.occurred_at);
    }
    const ord = (a, b) => (a.occurred_at < b.occurred_at ? -1 : a.occurred_at > b.occurred_at ? 1
      : (a.created_at || '') < (b.created_at || '') ? -1 : (a.created_at || '') > (b.created_at || '') ? 1 : 0);
    for (const arr of byCust.values()) arr.sort(ord);
    const promise = new Map(), contact = new Map();
    const newest = (map, x) => { const o = map.get(x.data.customer_id); if (!o || o.data.created_at < x.data.created_at) map.set(x.data.customer_id, x); };
    extrasOf('promise').forEach((x) => newest(promise, x));
    extrasOf('contact').forEach((x) => { const o = contact.get(x.data.customer_id); if (!o || o.data.at < x.data.at) contact.set(x.data.customer_id, x); });
    cache = { bal, lastPay, lastTx, byCust, promise, contact };
    return cache;
  }
  const balanceOf = (id) => fromCents(derived().bal.get(id) || 0);
  const limitOf = (c) => (c.credit_limit != null && c.credit_limit !== '' ? Number(c.credit_limit) : Number(settings().defaultLimit));

  // Oldest unpaid debt for a customer (payments settle the oldest debt first).
  function agingOf(id) {
    const list = (derived().byCust.get(id) || []).filter((t) => !t.voided);
    const open = []; let credit = 0;
    for (const t of list) {
      const c = cents(t.amount);
      if (KIND[t.kind].sign > 0) {
        let left = c;
        if (credit > 0) { const use = Math.min(credit, left); credit -= use; left -= use; }
        if (left > 0) open.push({ at: t.occurred_at, left });
      } else {
        let pay = c;
        while (pay > 0 && open.length) { const o = open[0]; const use = Math.min(o.left, pay); o.left -= use; pay -= use; if (o.left === 0) open.shift(); }
        credit += pay;
      }
    }
    return open; // [{at, left(cents)}]
  }

  // ---------- promises, collection list, trust ----------
  const todayKey = () => dayKey(new Date());
  const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); };
  const dayDiff = (key) => Math.round((new Date(key + 'T12:00') - new Date(todayKey() + 'T12:00')) / 86400000); // + = in the future
  const whenText = (key) => { const n = dayDiff(key); return n === 0 ? 'اليوم' : n === 1 ? 'بكرة' : n === -1 ? 'مبارح' : n > 0 ? `بعد ${n} يوم` : `قبل ${-n} يوم`; };

  // Days since the customer last paid (or since their oldest open debt if they never did)
  function lateDays(id) {
    const lp = derived().lastPay.get(id);
    return daysSince(lp ? lp.occurred_at : (agingOf(id)[0] || {}).at || nowIso());
  }
  // The customer's open promise, or null once it was paid (or nothing is owed any more)
  function promiseOf(id) {
    const d = derived(), p = d.promise.get(id);
    if (!p || (d.bal.get(id) || 0) <= 0) return null;
    const paid = (d.byCust.get(id) || []).filter((t) => !t.voided && t.kind === 'payment' && new Date(t.created_at || t.occurred_at) > new Date(p.data.created_at))
      .reduce((s, t) => s + cents(t.amount), 0);
    if (p.data.amount ? paid >= cents(p.data.amount) : paid > 0) return null;
    return p;
  }
  // Who to ask for money: promises due first, then people who have not paid for a long time.
  function collectList() {
    const d = derived(), st = settings(), today = todayKey();
    const now = [], done = [], later = [];
    for (const c of S.customers.values()) {
      const b = fromCents(d.bal.get(c.id) || 0);
      if (b <= 0 || c.status === 'archived') continue;
      const p = promiseOf(c.id), late = lateDays(c.id);
      const r = { c, b, p, late };
      if (p && p.data.date > today) { later.push(r); continue; }
      if (!p && late < st.reminderDays) continue;
      const k = d.contact.get(c.id);
      (k && dayKey(k.data.at) === today ? done : now).push(r);
    }
    const ord = (x, y) => (x.p ? 0 : 1) - (y.p ? 0 : 1) || (x.p && y.p ? x.p.data.date.localeCompare(y.p.data.date) : 0) || y.b - x.b;
    now.sort(ord); done.sort(ord); later.sort((x, y) => x.p.data.date.localeCompare(y.p.data.date));
    return { now, done, later };
  }
  // How well someone pays, from their own history. Silent until there is enough of it to be fair.
  function trustOf(id) {
    const list = (derived().byCust.get(id) || []).filter((t) => !t.voided);
    if (list.filter((t) => t.kind === 'debt').length < 3 || daysSince(list[0].occurred_at) < 14) return null;
    let score = 100; const why = [];
    const open = agingOf(id)[0], age = open ? daysSince(open.at) : 0;
    if (age > 60) { score -= 45; why.push(`عليه دين من ${age} يوم`); } else if (age > 30) { score -= 25; why.push(`عليه دين من ${age} يوم`); }
    const p = promiseOf(id);
    if (p && p.data.date < todayKey()) { score -= 20; why.push('فات موعد دفعه'); }
    if (balanceOf(id) > limitOf(S.customers.get(id))) { score -= 20; why.push('فوق حده'); }
    const recent = list.filter((t) => daysSince(t.occurred_at) <= 90);
    const sum = (k) => recent.filter((t) => t.kind === k).reduce((s, t) => s + cents(t.amount), 0);
    if (sum('payment') < sum('debt') * 0.5) { score -= 20; why.push('بيدفع أقل من نص اللي بياخده'); }
    return score >= 75 ? { cls: 'good', label: `${ic('star')} دفّيع ممتاز`, why: why.join('، ') } : score >= 45 ? { cls: 'mid', label: `${ic('thumb')} دفعه مقبول`, why: why.join('، ') } : { cls: 'bad', label: `${ic('warn')} انتبه قبل ما تديّنه`, why: why.join('، ') };
  }
  // The cash drawer for one day. Debt payments are counted by themselves.
  function cashDay(day) {
    const rows = extrasOf('cash').filter((x) => x.data.day === day).sort((a, b) => (a.data.created_at < b.data.created_at ? 1 : -1));
    const sum = (k) => rows.filter((x) => x.data.dir === k).reduce((s, x) => s + cents(x.data.amount), 0);
    const last = (k) => rows.find((x) => x.data.dir === k);
    let collected = 0;
    // a prepaid opening balance is stored as a payment, but no cash came in for it
    for (const t of S.txns.values()) if (!t.voided && t.kind === 'payment' && dayKey(t.occurred_at) === day && !/^رصيد افتتاحي/.test(t.note || '')) collected += cents(t.amount);
    const open = last('open') ? cents(last('open').data.amount) : 0;
    const suppliers = extrasOf('supplier_tx').filter((x) => x.data.drawer && x.data.kind === 'pay' && x.data.day === day).reduce((s, x) => s + cents(x.data.amount), 0);
    const expected = open + sum('sale') + collected - sum('out') - suppliers;
    const counted = last('count') ? cents(last('count').data.amount) : null;
    return { rows, open, sales: sum('sale'), out: sum('out'), suppliers, collected, expected, counted, diff: counted == null ? null : counted - expected };
  }

  // ---------- what the shop owes its suppliers ----------
  // Kept apart from customer debts. Like them, the balance is always computed: goods taken minus payments.
  const supplierTxs = (id) => extrasOf('supplier_tx').filter((x) => x.data.supplier_id === id)
    .sort((a, b) => a.data.day.localeCompare(b.data.day) || (a.data.created_at < b.data.created_at ? -1 : 1));
  const supplierBal = (id) => supplierTxs(id).reduce((s, x) => s + (x.data.kind === 'pay' ? -1 : 1) * cents(x.data.amount), 0); // cents, + = we owe
  function supplierList() {
    return extrasOf('supplier').map((x) => ({ x, b: supplierBal(x.id) }))
      .map((r) => Object.assign(r, { due: r.b > 0 && r.x.data.due ? r.x.data.due : null }))
      .sort((p, q) => (p.due || '9').localeCompare(q.due || '9') || q.b - p.b);
  }
  const suppliersDue = () => supplierList().filter((r) => r.due && dayDiff(r.due) <= 1);
  const lossesOf = (month) => extrasOf('loss').filter((x) => x.data.day.slice(0, 7) === month);

  // ---------- sync with the shop database ----------
  async function rpc(name, body) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(`${CFG.supabaseUrl}/rest/v1/rpc/${name}`, {
        method: 'POST', signal: ctl.signal,
        headers: { apikey: CFG.supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const text = await r.text();
      if (!r.ok) {
        let msg = text; try { msg = JSON.parse(text).message || text; } catch (e) { /* keep text */ }
        const err = new Error(msg); err.status = r.status; throw err;
      }
      return text ? JSON.parse(text) : null;
    } finally { clearTimeout(timer); }
  }

  let syncTimer = null, syncing = false, syncAgain = false;
  function scheduleSync(delay = 1200) { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, delay); }
  function setSync(state, error) { S.sync.state = state; S.sync.error = error || null; if (state === 'ok') S.sync.at = new Date(); paintSync(); }

  async function syncNow() {
    if (!S.shop || !S.shop.key) return;
    if (syncing) { syncAgain = true; return; }
    if (!navigator.onLine) { setSync('offline'); return; }
    syncing = true; setSync('busy');
    try {
      // 1) push local changes
      const custIds = [...S.dirty.customers], txnIds = [...S.dirty.txns], pushSettings = S.dirty.settings;
      if (custIds.length || txnIds.length || pushSettings) {
        await rpc('sync_push', {
          p_key: S.shop.key,
          p_customers: custIds.map((id) => S.customers.get(id)).filter(Boolean),
          p_txns: txnIds.map((id) => S.txns.get(id)).filter(Boolean),
          p_settings: pushSettings ? Object.assign({}, S.shop.settings, { shopName: S.shop.name }) : null
        });
        custIds.forEach((id) => S.dirty.customers.delete(id));
        txnIds.forEach((id) => S.dirty.txns.delete(id));
        if (pushSettings) S.dirty.settings = false;
        await saveMeta();
      }
      // 2) pull everything that changed since last time (with a 2 minute overlap so nothing is missed)
      const since = S.lastPull ? new Date(new Date(S.lastPull).getTime() - 120000).toISOString() : null;
      const res = await rpc('sync_pull', { p_key: S.shop.key, p_since: since });
      await mergeRemote(res);
      S.lastPull = res.now;
      await saveMeta();
      await syncExtras();
      setSync('ok');
      refreshLive();
    } catch (e) {
      console.warn('sync failed', e);
      if (e.status && /invalid shop key/.test(e.message)) setSync('error', 'رمز المحل غير صحيح');
      else if (!e.status) setSync('offline'); // no answer at all = no internet (or very weak)
      else setSync('error', 'تعذّر الاتصال');
    } finally {
      syncing = false;
      if (syncAgain) { syncAgain = false; scheduleSync(500); }
    }
  }

  // A redraw must not wipe what someone is typing on the page.
  function refreshLive() {
    if (!currentView || !currentView.live || !S.role) return;
    const el = document.activeElement;
    if (el && $app.contains(el) && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { if (currentView.name === 'home') paintList(); return; }
    render();
  }

  // Extras are a convenience: if this fails the debt book still counts as synced, and the rows stay queued.
  async function syncExtras() {
    try {
      const sent = [...S.xdirty].map((id) => S.extras.get(id)).filter(Boolean);
      const since = S.xLastPull ? new Date(new Date(S.xLastPull).getTime() - 120000).toISOString() : null;
      const res = await rpc('extras_sync', { p_key: S.shop.key, p_rows: sent, p_since: since });
      sent.forEach((x) => { if (S.extras.get(x.id) === x) S.xdirty.delete(x.id); }); // edited meanwhile = still queued
      const rows = [];
      for (const r of res.rows || []) {
        const l = S.extras.get(r.id);
        if (l && S.xdirty.has(r.id) && new Date(l.updated_at) > new Date(r.updated_at)) continue;
        const x = { id: r.id, type: r.type, data: r.data || {}, deleted: r.deleted, updated_at: r.updated_at };
        S.extras.set(x.id, x); rows.push(x);
      }
      if (rows.length) await XDB.run('rows', 'readwrite', (s) => { rows.forEach((x) => s.put(x)); });
      S.xLastPull = res.now; await saveXMeta(); invalidate();
    } catch (e) { console.warn('extras sync failed', e); }
  }

  async function mergeRemote(res) {
    const custRows = [], txnRows = [];
    for (const rc of res.customers || []) {
      const lc = S.customers.get(rc.id);
      if (lc && S.dirty.customers.has(rc.id) && lc.updated_at > rc.updated_at) continue; // our newer edit wins
      const c = { id: rc.id, name: rc.name, nickname: rc.nickname, phone: rc.phone, credit_limit: rc.credit_limit,
        notes: rc.notes, status: rc.status, created_at: rc.created_at, updated_at: rc.updated_at, created_by: rc.created_by };
      S.customers.set(c.id, c); custRows.push(c);
      if (lc && !(lc.updated_at > rc.updated_at)) S.dirty.customers.delete(rc.id);
    }
    for (const rt of res.txns || []) {
      const lt = S.txns.get(rt.id);
      const t = { id: rt.id, customer_id: rt.customer_id, kind: rt.kind, amount: Number(rt.amount), note: rt.note, method: rt.method,
        occurred_at: rt.occurred_at, created_at: rt.created_at, recorded_by: rt.recorded_by, device: rt.device, voided: rt.voided,
        void_reason: rt.void_reason, voided_by: rt.voided_by, voided_at: rt.voided_at };
      if (lt && lt.voided && !t.voided) continue; // a local void not yet pushed
      S.txns.set(t.id, t); txnRows.push(t);
    }
    if (res.shop) {
      S.shop.name = res.shop.name || S.shop.name;
      if (!S.dirty.settings) S.shop.settings = res.shop.settings || {};
    }
    if (custRows.length) await DB.put('customers', custRows);
    if (txnRows.length) await DB.put('txns', txnRows);
    if (custRows.length || txnRows.length) invalidate();
  }

  // ---------- views ----------
  let currentView = null;
  function go(view, params) { currentView = Object.assign({ name: view }, params || {}); history.pushState(currentView, ''); render(); window.scrollTo(0, 0); }
  window.addEventListener('popstate', (e) => {
    if ($modal.firstChild) { closeModal(); history.pushState(currentView, ''); return; }
    currentView = e.state || { name: 'home' }; render();
  });

  function render() {
    if (!S.shop) return renderSetup();
    if (!S.role) return renderLock();
    const v = currentView || { name: 'home' };
    if (v.name === 'customer' && S.customers.has(v.id)) return renderCustomer(v.id);
    if (v.name === 'reports') return renderReports(v.tab || 'debtors');
    if (v.name === 'settings') return renderSettings();
    if (v.name === 'collect') return renderCollect();
    if (v.name === 'supplier' && S.role === 'manager' && S.extras.has(v.id) && !S.extras.get(v.id).deleted) return renderSupplier(v.id);
    if (v.name === 'shop' || v.name === 'supplier') return renderShop(v.tab || 'needs');
    return renderHome();
  }

  function topbar(title, back) {
    const st = S.sync.state;
    const pending = pendingCount();
    const dotCls = st === 'ok' || st === 'busy' ? '' : st === 'error' ? 'err' : 'off';
    const label = st === 'busy' ? 'مزامنة…' : st === 'offline' ? 'بدون نت' : st === 'error' ? 'خطأ بالمزامنة' : pending ? 'بانتظار الرفع' : 'محفوظ';
    return `<header class="topbar">
      ${back ? `<button class="iconbtn" data-act="back" aria-label="رجوع">${ic('back')}</button>` : ''}
      <h1>${esc(title)}</h1>
      <span class="sync" id="syncbadge" data-act="sync"><span class="dot ${dotCls}"></span>${label}${pending ? ` (${pending})` : ''}</span>
      ${back ? '' : `<button class="iconbtn" data-act="settings" aria-label="الإعدادات">${ic('gear')}</button>`}
    </header>`;
  }
  function paintSync() {
    const el = document.getElementById('syncbadge'); if (!el) return;
    const tmp = document.createElement('div'); tmp.innerHTML = topbar('', false);
    el.replaceWith(tmp.querySelector('#syncbadge'));
  }

  function navbar(on) {
    const due = collectList().now.length;
    const b = (act, icon, label, n) => `<button data-act="${act}" class="${on === act ? 'on' : ''}"><span class="ni">${ic(icon)}${n ? `<i>${n}</i>` : ''}</span>${label}</button>`;
    return `<nav class="nav">${b('home', 'book', 'الدفتر')}${b('collect', 'bell', 'المطالبة', due)}
      <button class="navmic" data-act="voice" aria-label="المساعد الصوتي">${ic('mic')}</button>
      ${b('shop', 'store', 'المحل')}${b('reports', 'chart', 'تقارير')}</nav>`;
  }

  // --- first run: create a shop or link this phone to one
  function renderSetup(tab) {
    const join = parseJoinHash();
    tab = tab || (join ? 'join' : 'new');
    $app.innerHTML = `<section class="hero first"><div class="in"><img src="icons/icon-192.png" alt="" width="64" height="64"><div class="value">دفتر نونو ماركت</div><div class="label">ديون المحل بجيبتك، حتى بدون نت</div></div></section>
    <main>
      <div class="tabs"><button data-tab="new" class="${tab === 'new' ? 'on' : ''}">محل جديد</button>
        <button data-tab="join" class="${tab === 'join' ? 'on' : ''}">ربط جوال بمحل موجود</button></div>
      <div class="card">
      ${tab === 'new' ? `
        <p class="hint" style="margin:0 0 12px">أول مرة بس بدك نت. بعدها التطبيق بيشتغل بدون نت.</p>
        <label class="field"><span>اسم المحل</span><input class="input" id="s-name" value="نونو ماركت"></label>
        <label class="field"><span>اسمك (بيبين مين سجّل كل حركة)</span><input class="input" id="s-user" placeholder="مثلاً: أحمد"></label>
        <label class="field"><span>رمز المدير (4 أرقام)</span><input class="input" id="s-pin" inputmode="numeric" maxlength="6" type="password"></label>
        <label class="field"><span>أعد رمز المدير</span><input class="input" id="s-pin2" inputmode="numeric" maxlength="6" type="password"></label>
        <div class="error" id="s-err"></div>
        <button class="btn primary block" id="s-create">إنشاء المحل</button>` : `
        <p class="hint" style="margin:0 0 12px">افتح رابط الربط اللي بعتّه من الجوال الأول (من الإعدادات)، أو الصق رمز الربط هون.</p>
        <label class="field"><span>رمز الربط</span><input class="input" id="j-key" dir="ltr" value="${esc(join ? join.key : '')}"></label>
        <label class="field"><span>اسمك على هاد الجوال</span><input class="input" id="j-user" placeholder="مثلاً: أبو أحمد"></label>
        <div class="error" id="j-err"></div>
        <button class="btn primary block" id="j-go">ربط الجوال</button>`}
      </div>
    </main>`;
    $app.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => renderSetup(b.dataset.tab));
    if (tab === 'new') {
      document.getElementById('s-create').onclick = async (ev) => {
        const name = document.getElementById('s-name').value.trim();
        const user = document.getElementById('s-user').value.trim();
        const pin = document.getElementById('s-pin').value.trim(), pin2 = document.getElementById('s-pin2').value.trim();
        const err = document.getElementById('s-err');
        if (!name || !user) return (err.textContent = 'اكتب اسم المحل واسمك');
        if (!/^\d{4,6}$/.test(pin)) return (err.textContent = 'رمز المدير لازم يكون 4 إلى 6 أرقام');
        if (pin !== pin2) return (err.textContent = 'الرمزين مش متطابقين');
        ev.target.disabled = true; err.textContent = '';
        try {
          const st = Object.assign({}, defaults, { managerPin: await sha256('nono:' + pin) });
          const r = await rpc('create_shop', { p_name: name, p_settings: st });
          S.shop = { id: r.shop_id, key: r.key, name, settings: st };
          S.device = { id: uuid(), userName: user };
          S.role = 'manager';
          await saveMeta();
          currentView = { name: 'home' }; history.replaceState(currentView, '');
          render(); scheduleSync(300);
          showLinkHelp();
        } catch (e) {
          ev.target.disabled = false;
          err.textContent = navigator.onLine ? 'ما زبط، جرّب كمان مرة' : 'بدك نت لأول مرة بس، جرّب لما يرجع النت';
        }
      };
    } else {
      document.getElementById('j-go').onclick = async (ev) => {
        let key = document.getElementById('j-key').value.trim();
        const m = key.match(/join=([0-9a-f]+)/i); if (m) key = m[1];
        const user = document.getElementById('j-user').value.trim();
        const err = document.getElementById('j-err');
        if (!/^[0-9a-f]{20,}$/i.test(key)) return (err.textContent = 'رمز الربط مش صحيح');
        if (!user) return (err.textContent = 'اكتب اسمك');
        ev.target.disabled = true; err.textContent = 'جاري تنزيل الدفتر…';
        try {
          const res = await rpc('sync_pull', { p_key: key.toLowerCase(), p_since: null });
          S.shop = { id: res.shop.id, key: key.toLowerCase(), name: res.shop.name, settings: res.shop.settings || {} };
          S.device = { id: uuid(), userName: user };
          await mergeRemote(res);
          S.lastPull = res.now;
          await saveMeta();
          location.hash = '';
          currentView = { name: 'home' }; history.replaceState(currentView, '');
          render();
        } catch (e) {
          ev.target.disabled = false;
          err.textContent = /invalid shop key/.test(e.message) ? 'الرمز غلط، تأكد منه' : 'بدك نت للربط، جرّب كمان مرة';
        }
      };
    }
  }
  function parseJoinHash() {
    const m = location.hash.match(/join=([0-9a-f]+)/i);
    return m ? { key: m[1].toLowerCase() } : null;
  }

  // --- fingerprint unlock (WebAuthn, the phone's own sensor)
  // It replaces typing the PIN on this phone only. The phone checks the finger and answers yes or no: the
  // fingerprint itself never reaches the app. It is tied to the PIN it was turned on with, so changing or
  // removing that PIN stops it until the new PIN is typed once.
  let bioOk = false, bioAsked = false, bioCtl = null;
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const pinOf = (role) => settings()[role === 'manager' ? 'managerPin' : 'employeePin'] || null;
  const bioUsable = () => !!(S.bio && window.PublicKeyCredential && S.bio.pin && S.bio.pin === pinOf(S.bio.role));
  function bioCheck() {
    const P = window.PublicKeyCredential;
    if (!P || !P.isUserVerifyingPlatformAuthenticatorAvailable) return;
    P.isUserVerifyingPlatformAuthenticatorAvailable().then((ok) => { bioOk = ok; }).catch(() => {});
  }
  async function bioEnable() {
    const role = S.role, pin = pinOf(role);
    if (!pin) { toast('حط رمز أول من الإعدادات'); return false; }
    try {
      const cred = await navigator.credentials.create({ publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: 'دفتر نونو ماركت' },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: S.device.userName, displayName: S.device.userName },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60000, attestation: 'none'
      } });
      if (S.role !== role) return false;
      S.bio = { id: b64(cred.rawId), role, pin };
      await DB.set('bio', S.bio);
      toast('تمام، المرة الجاية افتح ببصمتك');
      return true;
    } catch (e) {
      console.warn('fingerprint setup failed', e);
      toast(e.name === 'NotAllowedError' ? 'ما تفعّلت البصمة، جرّب كمان مرة' : 'الجوال ما قبل البصمة هون، ضل على الرمز', 4000);
      return false;
    }
  }
  async function bioDisable() { S.bio = null; await DB.set('bio', null); toast('توقف الفتح بالبصمة'); }
  // The PIN was just proven (typed, or changed by the manager), so the fingerprint may follow it.
  async function bioRebind() {
    if (!S.bio || S.bio.role !== S.role || S.bio.pin === pinOf(S.role)) return;
    S.bio.pin = pinOf(S.role); await DB.set('bio', S.bio);
  }
  async function bioUnlock(auto) {
    if (bioCtl) bioCtl.abort();
    const ctl = bioCtl = new AbortController(), bio = S.bio;
    const err = (s) => { const el = document.getElementById('pin-err'); if (el) el.textContent = s; };
    err('');
    try {
      const a = await navigator.credentials.get({ signal: ctl.signal, publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: unb64(bio.id), transports: ['internal'] }],
        userVerification: 'required', timeout: 60000
      } });
      const verified = new Uint8Array(a.response.authenticatorData)[32] & 4; // the phone says it checked the person
      if (S.role || S.bio !== bio) return;
      if (!verified || !bioUsable()) return err('ما زبطت البصمة، اكتب الرمز');
      unlocked(bio.role);
    } catch (e) {
      if (e.name === 'AbortError' || S.role || auto) return; // cancelled the automatic prompt: the PIN pad is right there
      err('ما زبطت البصمة. جرّب كمان مرة أو اكتب الرمز');
    } finally { if (bioCtl === ctl) bioCtl = null; }
  }

  // --- PIN lock
  // Locking keeps the open page and any half-written form, hidden until the same person comes back.
  let lockedRole = null;
  function lockNow() {
    if (!S.role || !S.shop) return;
    lockedRole = S.role; S.role = null; stopListening(); $modal.hidden = true;
    document.getElementById('toast').hidden = true; // it may hold a manager-only undo button
    render();
  }
  const lockAfter = () => { try { return Number(localStorage.getItem('nono-autolock')) || 0; } catch (e) { return 0; } };
  let lastTouch = Date.now();
  function checkIdle() {
    const m = lockAfter();
    if (m && S.role && pinOf('manager') && Date.now() - lastTouch >= m * 60000) { bioAsked = false; lockNow(); }
  }
  function unlocked(role) {
    S.role = role; lastTouch = Date.now();
    if (lockedRole && lockedRole !== role) { closeModal(); currentView = { name: 'home' }; }
    lockedRole = null; $modal.hidden = false;
    if (bioCtl) bioCtl.abort();
    currentView = currentView || { name: 'home' }; history.replaceState(currentView, ''); render(); whatsNew();
  }
  function renderLock() {
    let entered = '';
    const st = settings();
    $app.innerHTML = `<div class="lock"><div class="pinwrap">
      <img src="icons/icon-192.png" alt="" width="68" height="68">
      <h2>${esc(S.shop.name)}</h2><div class="who">أهلاً ${esc(S.device.userName)}، اكتب رمزك${bioUsable() ? ' أو افتح ببصمتك' : ''}</div>
      <div class="pindots" id="dots"></div><div class="error" id="pin-err" role="alert"></div>
      <div class="pinpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-n="${n}">${n}</button>`).join('')}
        <button class="k" data-n="del" aria-label="مسح">${ic('bksp')}</button><button data-n="0">0</button><button class="k" data-n="ok" aria-label="دخول">${ic('check')}</button></div>
      ${bioUsable() ? `<button class="biobtn" id="bio-go">${ic('finger')} افتح بالبصمة</button>` : ''}</div></div>`;
    const dots = () => { document.getElementById('dots').innerHTML = Array.from({ length: Math.max(4, entered.length) }, (_, i) => `<span class="${i < entered.length ? 'f' : ''}"></span>`).join(''); };
    dots();
    // silent=true while typing: unlock as soon as the digits match, without complaining about a partial PIN
    const tryPin = async (silent) => {
      const attempt = entered;
      const h = await sha256('nono:' + attempt);
      if (attempt !== entered || S.role) return;
      let role = null;
      if (!st.managerPin || h === st.managerPin) role = 'manager';
      else if (st.employeePin && h === st.employeePin) role = 'employee';
      else { if (!silent || entered.length >= 6) { document.getElementById('pin-err').textContent = 'الرمز غلط'; entered = ''; dots(); } return; }
      unlocked(role); bioRebind();
    };
    $app.querySelectorAll('[data-n]').forEach((b) => b.onclick = () => {
      const n = b.dataset.n;
      document.getElementById('pin-err').textContent = '';
      if (n === 'del') entered = entered.slice(0, -1);
      else if (n === 'ok') return tryPin(false);
      else if (entered.length < 6) entered += n;
      dots();
      if (entered.length >= 4) tryPin(true);
    });
    const bb = document.getElementById('bio-go'); if (bb) bb.onclick = () => bioUnlock(false);
    // Ask for the finger straight away when the app opens, once.
    if (bioUsable() && !bioAsked && !document.hidden) { bioAsked = true; bioUnlock(true); }
  }

  // --- home: totals, search, customer list
  let homeFilter = 'owe', homeSearch = '';
  function renderHome() {
    currentView = { name: 'home', live: true };
    const d = derived();
    const today = dayKey(new Date());
    let marketDebt = 0, creditTotal = 0, debtors = 0, todayDebt = 0, todayPay = 0;
    for (const c of S.customers.values()) {
      const b = d.bal.get(c.id) || 0;
      if (b > 0) { marketDebt += b; debtors++; } else if (b < 0) creditTotal -= b;
    }
    for (const t of S.txns.values()) {
      if (t.voided || dayKey(t.occurred_at) !== today) continue;
      if (t.kind === 'debt') todayDebt += cents(t.amount);
      if (t.kind === 'payment') todayPay += cents(t.amount);
    }
    $app.innerHTML = `${topbar(S.shop.name)}
    <section class="hero"><div class="in">
      <div class="label">إلك على الناس · ${debtors} زبون</div><div class="value">${money(fromCents(marketDebt))}</div>
      <div class="split"><div><span>دين جديد اليوم</span><b class="up">${money(fromCents(todayDebt))}</b></div><div><span>تحصيل اليوم</span><b class="dn">${money(fromCents(todayPay))}</b></div>
        ${creditTotal ? `<div><span>دافعين مقدّم</span><b>${money(fromCents(creditTotal))}</b></div>` : ''}</div>
    </div></section>
    <main>
      ${homeAlerts()}
      <div class="findrow"><label class="find">${ic('search')}<input class="search" id="q" type="search" placeholder="ابحث باسم أو رقم الجوال" value="${esc(homeSearch)}"></label>
        <button class="btn primary addc" data-act="newcust">${ic('adduser')} زبون</button></div>
      <div class="chips">
        ${[['owe', 'عليهم دين'], ['all', 'الكل'], ['over', 'فوق الحد'], ['late', 'متأخرين'], ['credit', 'إلهم رصيد'], ['nophone', 'بدون رقم'], ['archived', 'مؤرشف']]
          .map(([k, l]) => `<button class="chip ${homeFilter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}
      </div>
      <div class="list" id="clist"></div>
      <div style="height:110px"></div>
    </main>${navbar('home')}`;
    const onChip = $app.querySelector('.chips .on'); onChip.parentNode.scrollLeft = onChip.offsetLeft - (onChip.parentNode.clientWidth - onChip.offsetWidth) / 2;
    const q = document.getElementById('q');
    q.oninput = () => { homeSearch = q.value; paintList(); };
    $app.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { homeFilter = b.dataset.f; renderHome(); });
    paintList();
  }
  function paintList() {
    const d = derived(), st = settings();
    const q = normName(homeSearch), qDigits = homeSearch.replace(/\D/g, '');
    let rows = [...S.customers.values()].filter((c) => {
      if (homeFilter === 'archived' ? c.status !== 'archived' : c.status === 'archived') return false;
      if (q && !(normName(c.name).includes(q) || normName(c.nickname).includes(q) || (qDigits.length >= 3 && String(c.phone || '').replace(/\D/g, '').includes(qDigits)))) return false;
      const b = fromCents(d.bal.get(c.id) || 0);
      if (homeFilter === 'owe') return b > 0;
      if (homeFilter === 'credit') return b < 0;
      if (homeFilter === 'nophone') return !c.phone;
      if (homeFilter === 'over') return b > limitOf(c);
      if (homeFilter === 'late') return b > 0 && lateDays(c.id) >= st.reminderDays;
      return true;
    });
    rows.sort((a, b) => (q ? normName(a.name).localeCompare(normName(b.name), 'ar') : (d.bal.get(b.id) || 0) - (d.bal.get(a.id) || 0)));
    const el = document.getElementById('clist');
    if (!rows.length) {
      el.innerHTML = `<div class="empty">${S.customers.size ? 'ما في زبائن هون' : 'لسا ما في زبائن. اضغط زر "زبون" فوق لتضيف أول زبون.'}</div>`;
      return;
    }
    el.innerHTML = rows.slice(0, 300).map((c) => {
      const b = fromCents(d.bal.get(c.id) || 0);
      const lp = d.lastPay.get(c.id);
      const over = b > limitOf(c);
      return `<div class="row" data-cust="${c.id}">${avatar(c)}
        <div class="main"><div class="title">${esc(c.name)}${c.nickname ? ` <span class="badge gray">${esc(c.nickname)}</span>` : ''}${over ? '<span class="badge">فوق الحد</span>' : ''}${c.status === 'blocked' ? '<span class="badge">موقوف</span>' : ''}</div>
        <div class="sub">${lp ? `آخر دفعة ${fmt(lp.amount)} ${CUR} قبل ${daysSince(lp.occurred_at)} يوم` : 'ما في دفعات'}</div></div>
        <div class="amt ${b > 0 ? 'owe' : b < 0 ? 'credit' : 'zero'}">${money(Math.abs(b))}${b < 0 ? '<div class="sub credit" style="font-size:11px">إله</div>' : ''}</div>
        ${homeFilter === 'nophone' && S.role === 'manager' ? `<button class="btn small" data-phone="${c.id}">ضيف رقم</button>` : ''}
      </div>`;
    }).join('');
    el.querySelectorAll('[data-phone]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); phoneForm(b.dataset.phone); });
  }

  // --- customer page
  function renderCustomer(id) {
    currentView = { name: 'customer', id, live: true };
    const c = S.customers.get(id);
    const d = derived();
    const b = balanceOf(id), lim = limitOf(c);
    const list = (d.byCust.get(id) || []).slice();
    let run = 0; const runMap = new Map();
    for (const t of list) { if (!t.voided) run += KIND[t.kind].sign * cents(t.amount); runMap.set(t.id, run); }
    const pct = lim > 0 ? Math.min(100, Math.max(0, (b / lim) * 100)) : 0;
    const isMgr = S.role === 'manager';
    $app.innerHTML = `${topbar(c.name, true)}
    <section class="hero cust"><div class="in">
        <div class="label">${b < 0 ? 'إله رصيد عندك' : 'الرصيد عليه'}</div>
        <div class="value">${money(Math.abs(b))}</div>
        <div class="limitbar"><div class="${b > lim ? 'over' : ''}" style="width:${pct}%"></div></div>
        <div class="sub">الحد: ${money(lim)}${c.phone ? ` · <span class="num">${esc(c.phone)}</span>` : ' · بدون رقم'}${c.status === 'blocked' ? ' · <b class="up">موقوف عن الدين</b>' : ''}</div>
    </div></section>
    <main>
      ${trustHtml(id)}
      ${promiseCard(c)}
      <div class="actions">
        <button class="btn debt" data-act="adddebt">${ic('plus')} دين</button>
        <button class="btn pay" data-act="addpay">${ic('cash')} دفعة</button>
      </div>
      <div class="tiles">
        <button class="btn" data-act="payall" ${b > 0 ? '' : 'disabled'}>${ic('check')}سدّد الكل</button>
        <button class="btn" data-act="promise" ${b > 0 ? '' : 'disabled'}>${ic('cal')}موعد دفع</button>
        <button class="btn" data-act="remind">${ic('chat')}تذكير</button>
        <button class="btn" data-act="statement">${ic('file')}كشف حساب</button>
      </div>
      ${c.notes ? `<div class="card hint" style="margin:0 0 12px">${esc(c.notes)}</div>` : ''}
      <div class="sectiontitle">الحركات (${list.filter((t) => !t.voided).length})</div>
      <div class="list">${list.length ? list.slice().reverse().map((t) => `
        <div class="txn ${t.voided ? 'voided' : ''}" data-txn="${t.id}"><span class="tic ${KIND[t.kind].sign > 0 ? 'd' : 'p'}">${ic(KIND[t.kind].sign > 0 ? 'up' : 'down')}</span>
          <div class="main"><div class="kind">${KIND[t.kind].label}${t.voided ? ' <span class="badge">ملغاة</span>' : ''}</div>
            <div class="meta">${fmtDate(t.occurred_at)}${t.recorded_by ? ' · ' + esc(t.recorded_by) : ''}${t.note ? ' · ' + esc(t.note) : ''}</div></div>
          <div><div class="amt ${KIND[t.kind].sign > 0 ? 'owe' : 'credit'}">${money(t.amount, KIND[t.kind].sign > 0 ? '+' : '−')}</div>
            <div class="run">الرصيد ${money(fromCents(runMap.get(t.id)))}</div></div>
        </div>`).join('') : '<div class="empty">ما في حركات لسا</div>'}</div>
      <div class="actions" style="margin-top:14px">
        <button class="btn" data-act="opening">${ic('flag')} رصيد افتتاحي</button>
        ${isMgr ? `<button class="btn" data-act="editcust">${ic('pencil')} تعديل الزبون</button>` : ''}
      </div>
      ${isMgr ? `<button class="btn block" data-act="adjust" style="margin-bottom:12px">${ic('cut')} خصم / شطب دين</button>` : ''}
      <div style="height:70px"></div>
    </main>
    <button class="fab mic" data-act="voice" aria-label="المساعد الصوتي">${ic('mic')}</button>`;
    $app.querySelectorAll('[data-txn]').forEach((el) => el.onclick = () => txnDetails(S.txns.get(el.dataset.txn)));
  }

  // ---------- modals ----------
  function openModal(html, onMount) {
    $modal.innerHTML = `<div class="modal-bg"><div class="modal">${html}</div></div>`;
    const bg = $modal.firstChild;
    bg.onclick = (e) => { if (e.target === bg) closeModal(); };
    if (onMount) onMount($modal.querySelector('.modal'));
  }
  function closeModal() { stopListening(); $modal.innerHTML = ''; }

  // The phone's own contact chooser (Chrome on Android). The app only gets the one contact that was tapped.
  const canPick = () => !!(navigator.contacts && navigator.contacts.select);
  const pickBtn = () => (canPick() ? `<button type="button" class="btn block pick" data-pick>${ic('phone')} اختار الرقم من جهات الاتصال</button>` : '');
  function bindPick(m, phoneEl, nameEl) {
    const b = m.querySelector('[data-pick]'); if (!b) return;
    b.onclick = async () => {
      try {
        const got = (await navigator.contacts.select(['name', 'tel'], { multiple: false }))[0]; if (!got) return;
        const tels = [...new Set((got.tel || []).map((t) => t.replace(/[^\d+]/g, '')).filter(Boolean))];
        if (!tels.length) return toast('هاد الاسم ما إله رقم');
        phoneEl.value = tels[0];
        if (nameEl && !nameEl.value.trim() && got.name && got.name[0]) { nameEl.value = got.name[0]; nameEl.dispatchEvent(new Event('input')); }
        if (tels.length > 1) toast(`إله ${tels.length} أرقام، حطيت أول واحد. تأكد منه.`, 4000);
      } catch (e) { toast('ما فتحت جهات الاتصال، اكتب الرقم بإيدك'); }
    };
  }
  function phoneForm(id) {
    const c = S.customers.get(id);
    openModal(`<h2>رقم ${esc(c.name)}</h2>${pickBtn()}
      <label class="field"><span>رقم الجوال</span><input class="input" id="ph" inputmode="tel" dir="ltr" value="${esc(c.phone || '')}" placeholder="059xxxxxxx"></label>
      <div class="error" id="ph-err"></div><div class="row2"><button class="btn" data-close>إلغاء</button><button class="btn primary" id="ph-save">حفظ</button></div>`, (m) => {
      const el = m.querySelector('#ph'); bindPick(m, el);
      m.querySelector('[data-close]').onclick = closeModal;
      m.querySelector('#ph-save').onclick = async () => {
        const v = parsePhone(el.value);
        if (v.replace(/\D/g, '').length < 7) return (m.querySelector('#ph-err').textContent = 'الرقم ناقص، تأكد منه');
        await saveCustomer(Object.assign({}, S.customers.get(id), { phone: v })); closeModal(); render(); toast(`انحفظ رقم ${c.name}`);
      };
    });
  }

  function customerForm(c) {
    const isNew = !c;
    c = c || { id: uuid(), name: '', nickname: '', phone: '', credit_limit: null, notes: '', status: 'active', created_at: nowIso(), created_by: S.device.userName };
    openModal(`<h2>${isNew ? 'زبون جديد' : 'تعديل الزبون'}</h2>
      <label class="field"><span>الاسم</span><input class="input" id="c-name" value="${esc(c.name)}" autocomplete="off"></label>
      <div id="c-dup"></div>
      <label class="field"><span>لقب أو تمييز (اختياري)</span><input class="input" id="c-nick" value="${esc(c.nickname || '')}" placeholder="مثلاً: عامل المحل، البناية الزرقا"></label>
      <label class="field"><span>رقم الجوال (اختياري، للواتساب)</span><input class="input" id="c-phone" inputmode="tel" dir="ltr" value="${esc(c.phone || '')}" placeholder="059xxxxxxx"></label>${pickBtn()}
      <label class="field"><span>حد الدين (${CUR})</span><input class="input" id="c-limit" inputmode="decimal" dir="ltr" value="${c.credit_limit != null ? esc(c.credit_limit) : ''}" placeholder="الافتراضي ${settings().defaultLimit}"></label>
      ${isNew ? `<label class="field"><span>عليه دين من قبل؟ (رصيد افتتاحي، اختياري)</span><input class="input" id="c-open" inputmode="decimal" dir="ltr" placeholder="0"></label>` : `
      <label class="field"><span>الحالة</span><select class="input" id="c-status">
        <option value="active" ${c.status === 'active' ? 'selected' : ''}>فعّال</option>
        <option value="blocked" ${c.status === 'blocked' ? 'selected' : ''}>موقوف عن الدين</option>
        <option value="archived" ${c.status === 'archived' ? 'selected' : ''}>مؤرشف (مخفي من القائمة)</option></select></label>`}
      <label class="field"><span>ملاحظات</span><textarea class="input" id="c-notes" rows="2">${esc(c.notes || '')}</textarea></label>
      <div class="error" id="c-err"></div>
      <div class="row2"><button class="btn" data-close>إلغاء</button><button class="btn primary" id="c-save">حفظ</button></div>`, (m) => {
      const nameEl = m.querySelector('#c-name');
      const checkDup = () => {
        const n = normName(nameEl.value); const box = m.querySelector('#c-dup');
        if (n.length < 2) { box.innerHTML = ''; return; }
        const hits = [...S.customers.values()].filter((x) => x.id !== c.id && (normName(x.name) === n || (n.length >= 4 && (normName(x.name).includes(n) || n.includes(normName(x.name))))));
        box.innerHTML = hits.length ? `<div class="warn">في زبون باسم مشابه: ${hits.slice(0, 4).map((h) => esc(h.name) + (h.nickname ? ' (' + esc(h.nickname) + ')' : '')).join('، ')}. تأكد إنه مش نفس الشخص، أو ضيف لقب يميّزه.</div>` : '';
      };
      nameEl.oninput = checkDup; checkDup(); bindPick(m, m.querySelector('#c-phone'), isNew ? nameEl : null);
      if (isNew) setTimeout(() => nameEl.focus(), 50);
      m.querySelector('[data-close]').onclick = closeModal;
      m.querySelector('#c-save').onclick = async () => {
        const name = nameEl.value.trim();
        if (!name) return (m.querySelector('#c-err').textContent = 'اكتب الاسم');
        const lim = m.querySelector('#c-limit').value.trim();
        const limV = lim === '' ? null : parseAmount(lim);
        if (lim !== '' && !(limV >= 0)) return (m.querySelector('#c-err').textContent = 'حد الدين لازم يكون رقم');
        c.name = name.slice(0, 120);
        c.nickname = m.querySelector('#c-nick').value.trim() || null;
        c.phone = parsePhone(m.querySelector('#c-phone').value) || null;
        c.credit_limit = limV;
        c.notes = m.querySelector('#c-notes').value.trim() || null;
        if (!isNew) c.status = m.querySelector('#c-status').value;
        await saveCustomer(c);
        if (isNew) {
          const open = parseAmount(m.querySelector('#c-open').value);
          if (open > 0) await saveTxn(newTxn(c.id, 'opening', open, 'رصيد من الدفتر القديم'));
        }
        closeModal(); toast(isNew ? 'انضاف الزبون' : 'انحفظ التعديل');
        if (isNew) go('customer', { id: c.id }); else render();
      };
    });
  }

  function newTxn(customerId, kind, amount, note, when) {
    return { id: uuid(), customer_id: customerId, kind, amount, note: note || null, method: null,
      occurred_at: when || nowIso(), created_at: nowIso(), recorded_by: S.device.userName, device: S.device.id, voided: false };
  }

  function txnForm(customerId, kind, preset) {
    const c = S.customers.get(customerId);
    const b = balanceOf(customerId);
    const titles = { debt: 'دين جديد', payment: 'دفعة', opening: 'رصيد افتتاحي', adjust: 'خصم / شطب دين' };
    const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    openModal(`<h2>${titles[kind]}: ${esc(c.name)}</h2>
      <div class="hint" style="margin:0 0 10px">الرصيد الحالي: ${money(b)}</div>
      ${kind === 'debt' && c.status === 'blocked' ? '<div class="warn">هاد الزبون موقوف عن الدين.</div>' : ''}
      <label class="field"><input class="input money" id="t-amt" inputmode="decimal" placeholder="0" value="${preset ? esc(preset) : ''}"></label>
      <div id="t-after" class="hint" style="text-align:center"></div>
      ${kind === 'debt' ? '<div class="chips wrap quick" id="t-items"></div>' : ''}
      <label class="field"><span>${kind === 'debt' ? 'شو أخد؟ (اختياري)' : 'ملاحظة (اختياري)'}</span><input class="input" id="t-note" placeholder="${kind === 'debt' ? 'مثلاً: خبز وحليب' : ''}"></label>
      ${kind === 'opening' ? `<label class="field"><span>نوع الرصيد</span><select class="input" id="t-side"><option value="owe">عليه (مدين إلك)</option><option value="credit">إله (دافع مقدّم)</option></select></label>` : ''}
      <details style="margin-bottom:12px"><summary class="hint" style="margin:0">تغيير التاريخ</summary>
        <input class="input" id="t-when" type="datetime-local" value="${local}" style="margin-top:8px"></details>
      <div class="error" id="t-err"></div>
      <div class="row2"><button class="btn" data-close>إلغاء</button><button class="btn ${kind === 'debt' || kind === 'opening' ? 'debt' : 'pay'}" id="t-save">حفظ</button></div>`, (m) => {
      const amtEl = m.querySelector('#t-amt');
      const after = () => {
        const v = parseAmount(amtEl.value); const box = m.querySelector('#t-after');
        if (!(v > 0)) { box.innerHTML = ''; return; }
        let sign = KIND[kind].sign;
        if (kind === 'opening' && m.querySelector('#t-side').value === 'credit') sign = -1;
        const nb = b + sign * v;
        const over = sign > 0 && nb > limitOf(c);
        box.innerHTML = `الرصيد بعدها: <b>${money(nb)}</b>${over ? ` <span class="badge">أكتر من الحد ${fmt(limitOf(c))}</span>` : ''}`;
      };
      amtEl.oninput = after; after();
      const side = m.querySelector('#t-side'); if (side) side.onchange = after;
      if (kind === 'debt') quickItems(m.querySelector('#t-items'), amtEl, m.querySelector('#t-note'), after);
      setTimeout(() => amtEl.focus(), 50);
      m.querySelector('[data-close]').onclick = closeModal;
      m.querySelector('#t-save').onclick = async () => {
        const v = parseAmount(amtEl.value);
        if (!(v > 0)) return (m.querySelector('#t-err').textContent = 'اكتب المبلغ');
        if (v > 1000000) return (m.querySelector('#t-err').textContent = 'المبلغ كبير كتير، تأكد منه');
        let k = kind, note = m.querySelector('#t-note').value.trim();
        if (kind === 'opening' && m.querySelector('#t-side').value === 'credit') { k = 'payment'; note = note || 'رصيد افتتاحي (إله)'; }
        if (KIND[k].sign > 0) {
          if (c.status === 'blocked' && S.role !== 'manager') return (m.querySelector('#t-err').textContent = 'الزبون موقوف، بدها موافقة المدير');
          if (kind === 'debt' && b + v > limitOf(c) && !confirm(`الرصيد رح يصير ${fmt(b + v)} ${CUR}، وهاد أكتر من حد الزبون (${fmt(limitOf(c))}). تكمّل؟`)) return;
        }
        // only use the date box if the user actually changed it (it holds minutes only)
        const whenEl = m.querySelector('#t-when');
        const when = whenEl.value && whenEl.value !== whenEl.defaultValue ? new Date(whenEl.value).toISOString() : nowIso();
        const t = newTxn(customerId, k, v, note, when);
        await saveTxn(t);
        closeModal(); render();
        toast(`انحفظ ${KIND[k].label} ${fmt(v)} ${CUR}`, 6000, undoAction(t));
        if (c.phone && (k === 'debt' || k === 'payment')) offerReceipt(c, t);
      };
    });
  }

  function offerReceipt(c, t) {
    const nb = balanceOf(c.id);
    const msg = `${S.shop.name}\n${t.kind === 'debt' ? 'انضاف عليك' : 'استلمنا منك'} ${fmt(t.amount)} ${CUR}${t.note ? ' (' + t.note + ')' : ''}\nرصيدك الحالي: ${fmt(nb)} ${CUR}`;
    openModal(`<h2>تبعتله إشعار على واتساب؟</h2><div class="card" style="white-space:pre-line">${esc(msg)}</div>
      <div class="row2"><button class="btn" data-close>لا</button><button class="btn pay" id="r-send">بعت</button></div>`, (m) => {
      m.querySelector('[data-close]').onclick = closeModal;
      m.querySelector('#r-send').onclick = () => { closeModal(); openWhatsApp(c.phone, msg); };
    });
  }

  function waNumber(phone) {
    let p = String(phone || '').replace(/[^\d]/g, '');
    if (!p) return '';
    if (p.startsWith('00')) p = p.slice(2);
    else if (p.startsWith('0')) p = '970' + p.slice(1); // Palestinian mobile numbers (059/056)
    return p;
  }
  function openWhatsApp(phone, text) {
    const n = waNumber(phone);
    window.open(`https://wa.me/${n}?text=${encodeURIComponent(text)}`, '_blank');
  }

  function statementText(c) {
    const list = (derived().byCust.get(c.id) || []).filter((t) => !t.voided);
    const recent = list.slice(-15);
    let run = 0; const runs = list.map((t) => (run += KIND[t.kind].sign * cents(t.amount)));
    const startRun = list.length > recent.length ? fromCents(runs[list.length - recent.length - 1]) : 0;
    const lines = [`كشف حساب: ${c.name}`, `${S.shop.name} · ${dayKey(new Date())}`, ''];
    if (startRun) lines.push(`رصيد سابق: ${fmt(startRun)} ${CUR}`);
    recent.forEach((t, i) => {
      lines.push(`${dayKey(t.occurred_at)}  ${KIND[t.kind].label}  ${KIND[t.kind].sign > 0 ? '+' : '-'}${fmt(t.amount)}${t.note ? '  (' + t.note + ')' : ''}  ← ${fmt(fromCents(runs[list.length - recent.length + i]))}`);
    });
    const b = balanceOf(c.id);
    lines.push('', b < 0 ? `رصيدك عندنا: ${fmt(-b)} ${CUR}` : `الرصيد المطلوب: ${fmt(b)} ${CUR}`);
    return lines.join('\n');
  }

  function statementModal(c) {
    const text = statementText(c);
    openModal(`<h2>كشف حساب</h2><div class="card" style="white-space:pre-line;font-size:14px;line-height:1.7">${esc(text)}</div>
      <div class="row2"><button class="btn" data-close>إغلاق</button><button class="btn" id="st-copy">نسخ</button><button class="btn pay" id="st-wa">واتساب</button></div>
      <button class="btn primary block" id="st-img" style="margin-top:10px">${ic('image')} شارك الكشف كصورة مرتبة</button>`, (m) => {
      m.querySelector('[data-close]').onclick = closeModal;
      m.querySelector('#st-copy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(text); toast('انتسخ'); };
      m.querySelector('#st-img').onclick = () => shareStatementImage(c);
      m.querySelector('#st-wa').onclick = () => openWhatsApp(c.phone, text);
    });
  }

  function reminderText(c) {
    const b = balanceOf(c.id);
    return settings().reminderText.replace(/\{الاسم\}/g, c.name).replace(/\{المحل\}/g, S.shop.name).replace(/\{الرصيد\}/g, `${fmt(b)} ${CUR}`);
  }

  function txnDetails(t) {
    const c = S.customers.get(t.customer_id);
    const isMgr = S.role === 'manager';
    openModal(`<h2>${KIND[t.kind].label}: ${money(t.amount)}</h2>
      <div class="card">
        <div class="kv"><span>الزبون</span><b>${esc(c ? c.name : '')}</b></div>
        <div class="kv"><span>التاريخ</span><span class="num">${fmtDate(t.occurred_at)}</span></div>
        <div class="kv"><span>سجّلها</span><span>${esc(t.recorded_by || '—')}</span></div>
        ${t.note ? `<div class="kv"><span>ملاحظة</span><span>${esc(t.note)}</span></div>` : ''}
        ${t.voided ? `<div class="kv"><span>ملغاة</span><span>${esc(t.void_reason || '')} · ${esc(t.voided_by || '')}</span></div>` : ''}
      </div>
      ${!t.voided ? (isMgr ? `<label class="field"><span>سبب الإلغاء</span><input class="input" id="v-reason" placeholder="مثلاً: انسجلت غلط"></label>
        <div class="hint">الإلغاء ما بيمحي الحركة، بتضل ظاهرة مشطوبة بالسجل. لتصحيح المبلغ: ألغِ الحركة وسجّلها من جديد.</div>
        <div class="error" id="v-err"></div>
        <div class="row2"><button class="btn" data-close>إغلاق</button><button class="btn danger" id="v-go">إلغاء الحركة</button></div>`
        : '<div class="hint">إلغاء أو تعديل الحركات للمدير بس.</div><button class="btn block" data-close>إغلاق</button>')
        : '<button class="btn block" data-close>إغلاق</button>'}`, (m) => {
      m.querySelectorAll('[data-close]').forEach((b) => b.onclick = closeModal);
      const go = m.querySelector('#v-go');
      if (go) go.onclick = async () => {
        const reason = m.querySelector('#v-reason').value.trim();
        if (!reason) return (m.querySelector('#v-err').textContent = 'اكتب سبب الإلغاء');
        Object.assign(t, { voided: true, void_reason: reason, voided_by: S.device.userName, voided_at: nowIso() });
        await saveTxn(t); closeModal(); render(); toast('انلغت الحركة');
      };
    });
  }

  // --- reports
  function renderReports(tab) {
    currentView = { name: 'reports', tab, live: true };
    const d = derived(); const st = settings();
    let body = '';
    const custs = [...S.customers.values()];
    if (tab === 'debtors') {
      const rows = custs.map((c) => ({ c, b: fromCents(d.bal.get(c.id) || 0) })).filter((r) => r.b > 0).sort((a, b) => b.b - a.b);
      const total = rows.reduce((s, r) => s + r.b, 0);
      body = `<div class="card"><div class="kv"><span>عدد المديونين</span><b>${rows.length}</b></div><div class="kv"><span>المجموع</span><b class="owe">${money(total)}</b></div></div>
        <div class="card"><table class="tbl"><tr><th>الزبون</th><th>آخر دفعة</th><th class="n">الرصيد</th></tr>
        ${rows.map((r) => { const lp = d.lastPay.get(r.c.id); return `<tr data-cust="${r.c.id}"><td>${esc(r.c.name)}</td><td>${lp ? daysSince(lp.occurred_at) + ' يوم' : '—'}</td><td class="n owe">${fmt(r.b)}</td></tr>`; }).join('')}</table></div>`;
      exportRows = [['الزبون', 'اللقب', 'الجوال', 'الرصيد', 'الحد', 'آخر دفعة']].concat(rows.map((r) => { const lp = d.lastPay.get(r.c.id); return [r.c.name, r.c.nickname || '', r.c.phone || '', r.b, limitOf(r.c), lp ? dayKey(lp.occurred_at) : '']; }));
    } else if (tab === 'aging') {
      const buckets = [[0, 30, 'أقل من 30 يوم'], [30, 60, '30 إلى 60 يوم'], [60, 90, '60 إلى 90 يوم'], [90, 1e9, 'أكتر من 90 يوم']].map(([a, b, l]) => ({ a, b, l, sum: 0 }));
      const perCust = [];
      for (const c of custs) {
        const open = agingOf(c.id); if (!open.length) continue;
        let old = 0;
        for (const o of open) { const age = daysSince(o.at); const bk = buckets.find((x) => age >= x.a && age < x.b); bk.sum += o.left; if (age >= 60) old += o.left; }
        if (old) perCust.push({ c, old, oldest: daysSince(open[0].at) });
      }
      perCust.sort((a, b) => b.old - a.old);
      body = `<div class="card"><table class="tbl"><tr><th>عمر الدين</th><th class="n">المبلغ</th></tr>
        ${buckets.map((x) => `<tr><td>${x.l}</td><td class="n ${x.a >= 60 ? 'owe' : ''}">${fmt(fromCents(x.sum))}</td></tr>`).join('')}</table>
        <div class="hint" style="margin:10px 0 0">الدفعات بتسدّد أقدم دين أول.</div></div>
        <div class="sectiontitle">زبائن عليهم دين أقدم من 60 يوم</div>
        <div class="card">${perCust.length ? `<table class="tbl"><tr><th>الزبون</th><th>أقدم دين</th><th class="n">القديم</th></tr>
        ${perCust.map((r) => `<tr data-cust="${r.c.id}"><td>${esc(r.c.name)}</td><td>${r.oldest} يوم</td><td class="n owe">${fmt(fromCents(r.old))}</td></tr>`).join('')}</table>` : '<div class="empty">ما في</div>'}</div>`;
      exportRows = [['عمر الدين', 'المبلغ']].concat(buckets.map((x) => [x.l, fromCents(x.sum)]));
    } else if (tab === 'daily') {
      const day = reportDay || dayKey(new Date());
      const txs = [...S.txns.values()].filter((t) => dayKey(t.occurred_at) === day).sort((a, b) => (a.occurred_at < b.occurred_at ? 1 : -1));
      const live = txs.filter((t) => !t.voided);
      const sum = (k) => fromCents(live.filter((t) => t.kind === k).reduce((s, t) => s + cents(t.amount), 0));
      const byUser = {};
      live.forEach((t) => { const u = t.recorded_by || '—'; byUser[u] = byUser[u] || { debt: 0, pay: 0 }; if (KIND[t.kind].sign > 0) byUser[u].debt += cents(t.amount); else byUser[u].pay += cents(t.amount); });
      body = `${trendChart()}<input class="input" type="date" id="r-day" value="${day}" style="margin-bottom:12px">
        <div class="stats"><div class="stat"><div class="label">دين جديد</div><div class="value owe">${money(sum('debt'))}</div></div>
        <div class="stat"><div class="label">تحصيل (المفروض بالدرج)</div><div class="value credit">${money(sum('payment'))}</div></div></div>
        ${Object.keys(byUser).length > 1 ? `<div class="card"><table class="tbl"><tr><th>مين سجّل</th><th class="n">دين</th><th class="n">تحصيل</th></tr>
          ${Object.entries(byUser).map(([u, v]) => `<tr><td>${esc(u)}</td><td class="n owe">${fmt(fromCents(v.debt))}</td><td class="n credit">${fmt(fromCents(v.pay))}</td></tr>`).join('')}</table></div>` : ''}
        <div class="list">${txs.length ? txs.map((t) => `<div class="txn ${t.voided ? 'voided' : ''}" data-cust="${t.customer_id}"><div class="main"><div class="kind">${esc((S.customers.get(t.customer_id) || {}).name || '')}</div>
          <div class="meta">${KIND[t.kind].label} · ${fmtDate(t.occurred_at).slice(11)}${t.recorded_by ? ' · ' + esc(t.recorded_by) : ''}</div></div>
          <div class="amt ${KIND[t.kind].sign > 0 ? 'owe' : 'credit'}">${money(t.amount)}</div></div>`).join('') : '<div class="empty">ما في حركات بهاليوم</div>'}</div>`;
      exportRows = [['الوقت', 'الزبون', 'النوع', 'المبلغ', 'ملاحظة', 'سجّلها', 'ملغاة']].concat(txs.map((t) => [fmtDate(t.occurred_at), (S.customers.get(t.customer_id) || {}).name || '', KIND[t.kind].label, t.amount, t.note || '', t.recorded_by || '', t.voided ? 'نعم' : '']));
    } else if (tab === 'monthly') {
      const months = {};
      for (const t of S.txns.values()) {
        if (t.voided) continue;
        const m = monthKey(t.occurred_at); months[m] = months[m] || { debt: 0, pay: 0 };
        if (t.kind === 'debt') months[m].debt += cents(t.amount); else if (t.kind === 'payment') months[m].pay += cents(t.amount);
      }
      const keys = Object.keys(months).sort().reverse().slice(0, 12);
      body = `<div class="card"><table class="tbl"><tr><th>الشهر</th><th class="n">دين جديد</th><th class="n">تحصيل</th><th class="n">الفرق</th></tr>
        ${keys.map((k) => { const v = months[k]; const diff = v.debt - v.pay; return `<tr><td class="num">${k}</td><td class="n owe">${fmt(fromCents(v.debt))}</td><td class="n credit">${fmt(fromCents(v.pay))}</td><td class="n ${diff > 0 ? 'owe' : 'credit'}">${diff > 0 ? '+' : ''}${fmt(fromCents(diff))}</td></tr>`; }).join('')}</table>
        <div class="hint" style="margin:10px 0 0">الفرق الموجب يعني الدين عم يكبر بهاد الشهر.</div></div>`;
      exportRows = [['الشهر', 'دين جديد', 'تحصيل']].concat(keys.map((k) => [k, fromCents(months[k].debt), fromCents(months[k].pay)]));
    }
    $app.innerHTML = `${topbar('التقارير')}<main>
      <div class="tabs">${[['debtors', 'المديونين'], ['aging', 'أعمار الديون'], ['daily', 'يومي'], ['monthly', 'شهري']].map(([k, l]) => `<button data-rt="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${body}
      <button class="btn block" data-act="csv" style="margin-top:12px">${ic('download')} تصدير Excel (CSV)</button><div style="height:90px"></div></main>${navbar('reports')}`;
    $app.querySelectorAll('[data-rt]').forEach((b) => b.onclick = () => { currentView.tab = b.dataset.rt; history.replaceState(currentView, ''); renderReports(b.dataset.rt); });
    const rd = document.getElementById('r-day'); if (rd) rd.onchange = () => { reportDay = rd.value; renderReports('daily'); };
    $app.querySelectorAll('tr[data-cust], .txn[data-cust]').forEach((el) => el.onclick = () => go('customer', { id: el.dataset.cust }));
  }
  let exportRows = [], reportDay = null;
  function download(name, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function exportCsv() {
    const csv = '\ufeff' + exportRows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    download(`nono-${currentView.tab}-${dayKey(new Date())}.csv`, csv, 'text/csv;charset=utf-8');
  }

  // --- settings
  function renderSettings() {
    currentView = { name: 'settings' };
    const st = settings(), isMgr = S.role === 'manager';
    const link = `${location.origin}${location.pathname}#join=${S.shop.key}`;
    $app.innerHTML = `${topbar('الإعدادات', true)}<main>
      <div class="card">
        <div class="kv"><span>المحل</span><b>${esc(S.shop.name)}</b></div>
        <div class="kv"><span>المستخدم على هاد الجوال</span><span>${esc(S.device.userName)} (${S.role === 'manager' ? 'مدير' : 'موظف'})</span></div>
        <div class="kv"><span>آخر مزامنة</span><span class="num">${S.sync.at ? fmtDate(S.sync.at) : (S.lastPull ? fmtDate(S.lastPull) : '—')}</span></div>
        <div class="kv"><span>حركات بانتظار الرفع</span><span>${pendingCount()}</span></div>
        <div class="kv"><span>عدد الزبائن / الحركات</span><span>${S.customers.size} / ${S.txns.size}</span></div>
        <button class="btn block" data-act="syncnow" style="margin-top:10px">${ic('sync')} مزامنة هلأ</button>
      </div>
      <div class="sectiontitle">${ic('lock')} الدخول والقفل (على هاد الجوال)</div>
      <div class="card">
        ${bioOk || S.bio ? `<div class="setrow"><span class="tic p">${ic('finger')}</span><div class="main"><b>الفتح بالبصمة</b><div class="sub">${bioUsable() ? `مفعّل، بيفتح كـ${S.bio.role === 'manager' ? 'مدير' : 'موظف'}` : 'بدل ما تكتب الرمز كل مرة'}</div></div>
          <button class="switch ${bioUsable() ? 'on' : ''}" id="bio-sw" role="switch" aria-checked="${bioUsable()}" aria-label="الفتح بالبصمة"><i></i></button></div>
        <div class="hint" style="margin:10px 0 12px">أي بصمة مسجّلة على هاد الجوال، أو رمز قفل الجوال نفسه، بتفتح الدفتر. فعّلها بس على جوال ما حدا غيرك بيفتحه. ورمزك بيضل شغّال.</div>`
        : '<div class="hint" style="margin:0 0 12px">الفتح بالبصمة مش متاح هون. افتح الدفتر من Chrome أو من أيقونته على الشاشة الرئيسية، وتأكد إنه في بصمة وقفل شاشة على الجوال.</div>'}
        ${pinOf('manager') ? `<label class="field"><span>ينقفل لحاله إذا ما استعملته</span><select class="input" id="al">${[[0, 'لا، ما ينقفل'], [1, 'بعد دقيقة'], [5, 'بعد 5 دقايق'], [15, 'بعد ربع ساعة']].map(([k, l]) => `<option value="${k}" ${lockAfter() === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
        <button class="btn block" data-act="lock">${ic('lock')} قفل الدفتر هلأ</button>
      </div>
      <div class="sectiontitle">${ic('palette')} شكل التطبيق (على هاد الجوال)</div>
      <div class="card"><div class="seg" id="theme">${[['light', 'فاتح', 'sun'], ['dark', 'ليلي', 'moon'], ['auto', 'تلقائي', 'auto']].map(([k, l, i]) => `<button data-th="${k}" class="${themePref() === k ? 'on' : ''}">${ic(i)} ${l}</button>`).join('')}</div></div>
      ${isMgr ? `
      <div class="sectiontitle">${ic('phone')} ربط جوال تاني</div>
      <div class="card">
        <div class="hint" style="margin:0 0 8px">ابعت هاد الرابط للجوال التاني وافتحه هناك. أي حدا معه الرابط بيقدر يفتح الدفتر، فلا تبعته لحدا غريب.</div>
        <div class="code">${esc(link)}</div>
        <div class="row2" style="margin-top:10px"><button class="btn" id="l-copy">نسخ</button><button class="btn pay" id="l-wa">بعت على واتساب</button></div>
      </div>
      <div class="sectiontitle">${ic('sliders')} إعدادات الدفتر</div>
      <div class="card">
        <label class="field"><span>اسم المحل</span><input class="input" id="st-name" value="${esc(S.shop.name)}"></label>
        <label class="field"><span>حد الدين الافتراضي (${CUR})</span><input class="input" id="st-limit" inputmode="decimal" dir="ltr" value="${esc(st.defaultLimit)}"></label>
        <label class="field"><span>الزبون "متأخر" إذا ما دفع من (يوم)</span><input class="input" id="st-days" inputmode="numeric" dir="ltr" value="${esc(st.reminderDays)}"></label>
        <label class="field"><span>رسالة التذكير</span><textarea class="input" id="st-text" rows="3">${esc(st.reminderText)}</textarea></label>
        <div class="hint">{الاسم} و{المحل} و{الرصيد} بيتبدّلوا لحالهم.</div>
        <button class="btn primary block" id="st-save">حفظ</button>
      </div>
      <div class="sectiontitle">${ic('camera')} التعرف على المنتجات بالصورة</div>
      <div class="card">
        <div class="hint" style="margin:0 0 10px">${st.photoAi ? 'مفعّل على كل جوالات المحل. لتغيير المفتاح، حط مفتاح جديد.' : 'مش مفعّل لسا. بدون تفعيل، التطبيق بيعرف بس المنتجات اللي باركودها ظاهر بالصورة.'}</div>
        <button class="btn block" id="ai-setup">${ic('camera')} ${st.photoAi ? 'غيّر المفتاح' : 'فعّل التعرف'}</button>
      </div>
      <div class="sectiontitle">${ic('key')} الرموز</div>
      <div class="card">
        <label class="field"><span>رمز مدير جديد</span><input class="input" id="pin-m" inputmode="numeric" type="password" maxlength="6"></label>
        <label class="field"><span>رمز الموظف (بيسجل دين ودفعات بس، ما بيلغي ولا بيعدّل)</span><input class="input" id="pin-e" inputmode="numeric" type="password" maxlength="6" placeholder="${st.employeePin ? 'موجود، اكتب جديد لتغييره' : 'غير موجود'}"></label>
        <div class="error" id="pin-err"></div>
        <div class="row2"><button class="btn primary" id="pin-save">حفظ الرموز</button>${st.employeePin ? '<button class="btn danger" id="pin-rm">شيل رمز الموظف</button>' : ''}</div>
      </div>
      <div class="sectiontitle">${ic('save')} نسخة احتياطية</div>
      <div class="card">
        <div class="hint" style="margin:0 0 10px">الدفتر بينحفظ أونلاين لحاله كل ما يكون في نت. هون بتقدر تنزّل نسخة على الجوال كمان.</div>
        <div class="row2"><button class="btn" id="b-export">تنزيل نسخة</button><button class="btn" id="b-import">استرجاع من ملف</button></div>
        <input type="file" id="b-file" accept=".json,application/json" hidden>
      </div>` : ''}
      ${isMgr ? `<button class="btn danger block" id="unlink" style="margin-top:20px">${ic('unlink')} فصل هاد الجوال عن الدفتر</button>` : ''}
      <div class="hint" style="text-align:center;margin-top:16px">دفتر نونو ماركت · نسخة 5</div>
    </main>`;
    $app.querySelectorAll('[data-th]').forEach((b) => b.onclick = () => { try { localStorage.setItem('nono-theme', b.dataset.th); } catch (e) { /* private mode */ } applyTheme(); renderSettings(); });
    const al = document.getElementById('al');
    if (al) al.onchange = () => { try { localStorage.setItem('nono-autolock', al.value); } catch (e) { /* private mode */ } toast(al.value === '0' ? 'ما رح ينقفل لحاله' : 'تمام، رح ينقفل لحاله'); };
    const sw = document.getElementById('bio-sw');
    if (sw) sw.onclick = async () => { if (bioUsable()) await bioDisable(); else await bioEnable(); if (currentView.name === 'settings') renderSettings(); };
    if (!isMgr) return;
    document.getElementById('l-copy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(link); toast('انتسخ الرابط'); };
    document.getElementById('l-wa').onclick = () => openWhatsApp('', `رابط دفتر ${S.shop.name}:\n${link}`);
    document.getElementById('ai-setup').onclick = photoSetup;
    document.getElementById('st-save').onclick = async () => {
      const name = document.getElementById('st-name').value.trim();
      const lim = parseAmount(document.getElementById('st-limit').value);
      const days = parseInt(document.getElementById('st-days').value, 10);
      if (name) S.shop.name = name;
      await saveSettings({ defaultLimit: lim >= 0 ? lim : defaults.defaultLimit, reminderDays: days > 0 ? days : defaults.reminderDays,
        reminderText: document.getElementById('st-text').value.trim() || defaults.reminderText, shopName: S.shop.name });
      toast('انحفظ'); renderSettings();
    };
    document.getElementById('pin-save').onclick = async () => {
      const pm = document.getElementById('pin-m').value.trim(), pe = document.getElementById('pin-e').value.trim();
      const err = document.getElementById('pin-err');
      if (pm && !/^\d{4,6}$/.test(pm)) return (err.textContent = 'رمز المدير 4 إلى 6 أرقام');
      if (pe && !/^\d{4,6}$/.test(pe)) return (err.textContent = 'رمز الموظف 4 إلى 6 أرقام');
      if (pm && pe && pm === pe) return (err.textContent = 'لازم الرمزين يكونوا مختلفين');
      const patch = {};
      if (pm) { patch.managerPin = await sha256('nono:' + pm); patch.managerPinLen = pm.length; }
      if (pe) { patch.employeePin = await sha256('nono:' + pe); }
      if ((patch.employeePin && patch.employeePin === settings().managerPin) || (patch.managerPin && patch.managerPin === settings().employeePin)) return (err.textContent = 'لازم الرمزين يكونوا مختلفين');
      if (!pm && !pe) return (err.textContent = 'اكتب رمز');
      await saveSettings(patch); await bioRebind(); toast('انحفظت الرموز'); renderSettings();
    };
    const rm = document.getElementById('pin-rm'); if (rm) rm.onclick = async () => { await saveSettings({ employeePin: null }); toast('انشال رمز الموظف'); renderSettings(); };
    document.getElementById('b-export').onclick = () => {
      const data = { app: 'nono-debt-book', version: 1, exported_at: nowIso(), shop: { id: S.shop.id, name: S.shop.name },
        customers: [...S.customers.values()], txns: [...S.txns.values()], extras: [...S.extras.values()] };
      download(`nono-backup-${dayKey(new Date())}.json`, JSON.stringify(data), 'application/json');
    };
    const fileEl = document.getElementById('b-file');
    document.getElementById('b-import').onclick = () => fileEl.click();
    fileEl.onchange = async () => {
      const f = fileEl.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (data.app !== 'nono-debt-book') throw new Error('bad file');
        let nc = 0, nt = 0;
        for (const c of data.customers || []) if (!S.customers.has(c.id)) { S.customers.set(c.id, c); S.dirty.customers.add(c.id); nc++; }
        for (const t of data.txns || []) if (!S.txns.has(t.id) && (S.customers.has(t.customer_id))) { S.txns.set(t.id, t); S.dirty.txns.add(t.id); nt++; }
        await DB.put('customers', [...S.customers.values()]); await DB.put('txns', [...S.txns.values()]);
        for (const x of data.extras || []) if (x && x.id && !S.extras.has(x.id)) await putExtra(x);
        await saveMeta(); invalidate(); scheduleSync();
        toast(`انضاف ${nc} زبون و${nt} حركة من النسخة`);
      } catch (e) { toast('الملف مش نسخة من الدفتر'); }
    };
    document.getElementById('unlink').onclick = async () => {
      const pending = pendingCount();
      if (pending && !confirm(`في ${pending} حركة لسا ما انرفعت. إذا فصلت الجوال هلأ رح تضيع. متأكد؟`)) return;
      if (!confirm('رح ينمسح الدفتر من هاد الجوال بس (بيضل محفوظ أونلاين وعلى باقي الجوالات). متأكد؟')) return;
      await DB.clearAll(); await XDB.run('rows', 'readwrite', (s) => { s.clear(); }); await XDB.run('kv', 'readwrite', (s) => { s.clear(); }); location.hash = ''; location.reload();
    };
  }

  function showLinkHelp() {
    openModal(`<h2>المحل جاهز</h2>
      <p>الدفتر بينحفظ على الجوال وبيتزامن لحاله مع النت.</p>
      <p>لتضيف جوال تاني: من الإعدادات، ابعت "رابط الربط" للجوال التاني.</p>
      <p>لتنزّل التطبيق على الشاشة الرئيسية: من قائمة المتصفح اختار "إضافة إلى الشاشة الرئيسية" أو "تثبيت التطبيق".</p>
      <button class="btn primary block" data-close>تمام</button>`, (m) => { m.querySelector('[data-close]').onclick = closeModal; });
  }

  // ---------- voice assistant ----------
  // Tap 🎤, say e.g. "سجّل على أبو أحمد عشرين شيكل خبز" or "محمد دفع خمسين".
  // The phone's speech recognition turns it into text, voice.js reads it, and nothing is saved
  // until the user checks the card and presses "تأكيد وحفظ".
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  function stopListening() { if (rec) { const r = rec; rec = null; try { r.abort(); } catch (e) { /* already stopped */ } } }
  const activeCustomers = () => [...S.customers.values()].filter((c) => c.status !== 'archived');

  function speak(text) {
    try {
      if (!window.speechSynthesis) return;
      const voices = speechSynthesis.getVoices();
      const v = voices.find((x) => /^ar/i.test(x.lang));
      if (!v) return; // no Arabic voice on this phone: stay quiet rather than read Arabic badly
      const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = 1.05;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) { /* speaking back is a nicety only */ }
  }

  function voiceModal(presetId) {
    const preset = presetId && S.customers.get(presetId);
    openModal(`<h2>المساعد الصوتي</h2>
      <div class="hint" style="margin:0 0 6px">${preset
        ? `للزبون <b>${esc(preset.name)}</b>. احكي مثلاً: "عشرين شيكل خبز" أو "دفع خمسين"`
        : 'احكي اسم الزبون والمبلغ، مثلاً:<br>"سجّل على أبو أحمد عشرين شيكل خبز"<br>"محمد سالم دفع خمسين"<br>"قديش على أبو أحمد؟" · "ناقص حليب وسكر"'}</div>
      ${SR ? '<button class="micbtn" id="v-mic" aria-label="احكي">' + ic('mic') + '</button>' : '<div class="warn">المتصفح هاد ما بيدعم التعرّف على الصوت. اضغط على الخانة تحت واستعمل زر المايك بكيبورد الجوال.</div>'}
      <div class="vstatus" id="v-status"></div>
      <div class="vheard" id="v-heard"></div>
      <div class="vtype"><input class="input" id="v-text" placeholder="أو اكتب الجملة هون"><button class="btn primary" id="v-go">تمام</button></div>
      <button class="btn block" data-close>إلغاء</button>`, (m) => {
      const $st = m.querySelector('#v-status'), $heard = m.querySelector('#v-heard'), $mic = m.querySelector('#v-mic');
      const $text = m.querySelector('#v-text');
      m.querySelector('[data-close]').onclick = closeModal;
      const understand = (texts) => {
        texts = texts.map((t) => String(t || '').trim()).filter(Boolean);
        if (!texts.length) return;
        stopListening();
        const cmd = NonoVoice.command ? NonoVoice.command(texts[0]) : null;
        if (cmd && cmd.type === 'ask') return voiceAnswer(cmd.rest, presetId);
        if (cmd && cmd.type === 'need') return needsConfirm(cmd.items);
        voiceConfirm(NonoVoice.best(texts, activeCustomers()), presetId);
      };
      m.querySelector('#v-go').onclick = () => understand([$text.value]);
      $text.onkeydown = (e) => { if (e.key === 'Enter') understand([$text.value]); };
      if (!SR) { setTimeout(() => $text.focus(), 50); return; }
      const listen = () => {
        stopListening();
        const r = new SR(); rec = r;
        r.lang = /iPhone|iPad|Macintosh/.test(navigator.userAgent) && !/Chrome|CriOS|Android/.test(navigator.userAgent) ? 'ar-SA' : 'ar-JO'; // Apple only knows Saudi Arabic
        r.interimResults = true; r.maxAlternatives = 4; r.continuous = false;
        let finalTexts = null;
        r.onstart = () => { $mic.classList.add('on'); $st.textContent = 'عم بسمعك… احكي هلأ'; };
        r.onresult = (e) => {
          const res = e.results[e.results.length - 1];
          $heard.textContent = [...e.results].map((x) => x[0].transcript).join(' ');
          if (res.isFinal) finalTexts = [...res].map((a) => a.transcript);
        };
        r.onerror = (e) => {
          if (rec !== r) return;
          $st.textContent = {
            'not-allowed': 'لازم تسمح للتطبيق يستعمل المايك (من إعدادات المتصفح).',
            'service-not-allowed': 'لازم تسمح للتطبيق يستعمل المايك (من إعدادات المتصفح).',
            network: 'التعرّف على الصوت بدّه نت. بدون نت: اضغط الخانة تحت واحكي بمايك الكيبورد، أو اكتب.',
            'no-speech': 'ما سمعت شي. اضغط المايك وجرّب كمان مرة.',
            'audio-capture': 'ما في مايك شغّال.'
          }[e.error] || 'ما زبط، اضغط المايك وجرّب كمان مرة.';
        };
        r.onend = () => {
          $mic.classList.remove('on');
          if (rec !== r) return;
          rec = null;
          if (finalTexts) understand(finalTexts);
          else if (!/[^\s]/.test($st.textContent) || $st.textContent.startsWith('عم بسمعك')) $st.textContent = 'اضغط المايك واحكي';
        };
        try { r.start(); } catch (e) { $st.textContent = 'اضغط المايك واحكي'; }
      };
      $mic.onclick = () => { if (rec) { rec.stop(); } else listen(); };
      listen();
    });
  }

  function voiceConfirm(p, presetId) {
    const st = { kind: p.kind, custId: presetId || (p.candidates[0] && p.candidates[0].id) || null, newName: null };
    const cands = presetId ? [presetId] : p.candidates.map((x) => x.id);
    const tied = !presetId && p.candidates.length > 1 && p.candidates[1].score >= p.candidates[0].score - 0.05;
    const lowConfidence = !presetId && p.candidates[0] && p.candidates[0].score < 0.8;
    if (!st.custId && p.nameGuess) st.newName = p.nameGuess;
    openModal(`<h2>تأكيد قبل الحفظ</h2>
      <div class="vheard small">سمعت: «${esc(p.heard)}»</div>
      <div class="seg" id="v-kind"><button data-k="debt">دين (عليه)</button><button data-k="payment">دفعة (دفع)</button></div>
      <div class="sectiontitle" style="margin-top:10px">الزبون</div>
      <div id="v-warn"></div>
      <div class="chips wrap" id="v-cands"></div>
      <input class="search" id="v-find" type="search" placeholder="مش هاد؟ ابحث عن الزبون…" style="margin:6px 0 10px">
      <label class="field"><span>المبلغ (${CUR})</span><input class="input money" id="v-amt" inputmode="decimal" placeholder="0" value="${p.amount ? esc(p.amount) : ''}"></label>
      <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="v-note" value="${esc(p.note || '')}"></label>
      <div class="vsum" id="v-sum"></div>
      <div class="error" id="v-err"></div>
      <div class="row2"><button class="btn" id="v-again">${ic('mic')} من جديد</button><button class="btn" id="v-save">تأكيد وحفظ</button></div>
      <button class="btn block" data-close style="margin-top:8px">إلغاء</button>`, (m) => {
      const $amt = m.querySelector('#v-amt'), $note = m.querySelector('#v-note'), $find = m.querySelector('#v-find');
      let shown = cands.slice();
      const paint = () => {
        m.querySelectorAll('#v-kind [data-k]').forEach((b) => b.classList.toggle('on', b.dataset.k === st.kind));
        const box = m.querySelector('#v-cands');
        box.innerHTML = shown.map((id) => { const c = S.customers.get(id); if (!c) return '';
          return `<button class="chip ${st.custId === id ? 'on' : ''}" data-c="${id}">${esc(c.name)}${c.nickname ? ' · ' + esc(c.nickname) : ''} <span class="num">(${fmt(balanceOf(id))})</span></button>`; }).join('')
          + (p.nameGuess && !presetId && (!p.candidates.length || p.candidates[0].score < 0.9 || tied) ? `<button class="chip ${st.newName ? 'on' : ''}" data-new="1">+ زبون جديد: ${esc(p.nameGuess)}</button>` : '');
        box.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => { st.custId = b.dataset.c; st.newName = null; paint(); });
        const nb = box.querySelector('[data-new]'); if (nb) nb.onclick = () => { st.newName = p.nameGuess; st.custId = null; paint(); };
        m.querySelector('#v-warn').innerHTML = !st.custId && !st.newName ? '<div class="warn">ما عرفت مين الزبون. اختاره أو ابحث عنه.</div>'
          : st.newName ? '<div class="warn">ما لقيت هالاسم بالدفتر، رح ينضاف زبون جديد. تأكد إنه مش زبون موجود باسم تاني.</div>'
          : tied ? '<div class="warn">في أكتر من زبون بنفس الاسم تقريباً. تأكد إنك مختار الصح.</div>'
          : lowConfidence ? '<div class="warn">مش متأكد من الاسم، تأكد منه.</div>' : '';
        const v = parseAmount($amt.value), c = st.custId && S.customers.get(st.custId);
        const name = c ? c.name : st.newName;
        const save = m.querySelector('#v-save');
        save.className = 'btn ' + (st.kind === 'debt' ? 'debt' : 'pay');
        if (v > 0 && name) {
          const b = c ? balanceOf(c.id) : 0, nb2 = b + (st.kind === 'debt' ? v : -v);
          const over = c && st.kind === 'debt' && nb2 > limitOf(c);
          m.querySelector('#v-sum').innerHTML = `${st.kind === 'debt' ? 'دين' : 'دفعة'} <b>${money(v)}</b> ${st.kind === 'debt' ? 'على' : 'من'} <b>${esc(name)}</b>
            <div class="hint" style="margin:4px 0 0">الرصيد بعدها: ${money(nb2)}${over ? ` <span class="badge">أكتر من الحد ${fmt(limitOf(c))}</span>` : ''}${c && c.status === 'blocked' && st.kind === 'debt' ? ' <span class="badge">موقوف عن الدين</span>' : ''}</div>`;
        } else m.querySelector('#v-sum').innerHTML = '';
      };
      m.querySelectorAll('#v-kind [data-k]').forEach((b) => b.onclick = () => { st.kind = b.dataset.k; paint(); });
      $amt.oninput = paint;
      $find.oninput = () => {
        const q = normName($find.value);
        if (!q) { shown = cands.slice(); return paint(); }
        shown = activeCustomers().filter((c) => normName(c.name).includes(q) || normName(c.nickname).includes(q)).slice(0, 8).map((c) => c.id);
        paint();
      };
      m.querySelector('[data-close]').onclick = closeModal;
      m.querySelector('#v-again').onclick = () => voiceModal(presetId);
      m.querySelector('#v-save').onclick = async () => {
        const err = (s) => { m.querySelector('#v-err').textContent = s; };
        const v = parseAmount($amt.value);
        if (!(v > 0)) return err('اكتب المبلغ');
        if (v > 1000000) return err('المبلغ كبير كتير، تأكد منه');
        let c = st.custId && S.customers.get(st.custId);
        if (!c && !st.newName) return err('اختار الزبون');
        if (c && st.kind === 'debt') {
          const b = balanceOf(c.id);
          if (c.status === 'blocked' && S.role !== 'manager') return err('الزبون موقوف، بدها موافقة المدير');
          if (b + v > limitOf(c) && !confirm(`الرصيد رح يصير ${fmt(b + v)} ${CUR}، وهاد أكتر من حد الزبون (${fmt(limitOf(c))}). تكمّل؟`)) return;
        }
        if (!c) {
          c = { id: uuid(), name: st.newName.slice(0, 120), nickname: null, phone: null, credit_limit: null, notes: null, status: 'active', created_at: nowIso(), created_by: S.device.userName };
          await saveCustomer(c);
        }
        const t = newTxn(c.id, st.kind, v, $note.value.trim());
        await saveTxn(t);
        closeModal(); render();
        const said = `${st.kind === 'debt' ? 'سجّلت' : 'استلمت'} ${fmt(v)} شيكل ${st.kind === 'debt' ? 'على' : 'من'} ${c.name}`;
        toast(`انحفظ: ${said}`, 6000, undoAction(t));
        speak(`تمام. ${said}. رصيده صار ${fmt(balanceOf(c.id))}`);
        if (c.phone) offerReceipt(c, t);
      };
      paint();
    });
  }

  // ---------- small shared pieces ----------
  function avatar(c) {
    const words = c.name.trim().split(/\s+/);
    const w = /^(ابو|أبو|ام|أم)$/.test(words[0]) && words[1] ? words[1] : words[0];
    let h = 0; for (const ch of c.name) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return `<div class="avatar" style="background:hsl(${h} 42% 38%)" aria-hidden="true">${esc([...w][0] || '؟')}</div>`;
  }
  function homeAlerts() {
    const due = collectList().now, exp = extrasOf('expiry').filter((x) => dayDiff(x.data.date) <= 7), needs = extrasOf('need').filter((x) => !x.data.done);
    const box = (act, tab, icon, big, small) => `<button class="alert ${icon}" data-act="${act}" data-tab="${tab}"><span>${ic(icon)}</span><b>${big}</b><small>${small}</small></button>`;
    const out = [];
    if (due.length) out.push(box('collect', '', 'bell', `${due.length} للمطالبة`, `${fmt(due.reduce((s, r) => s + r.b, 0))} ${CUR}`));
    if (exp.length) out.push(box('shop', 'expiry', 'hour', `${exp.length} قرب يخلص`, 'تاريخ الصلاحية'));
    if (needs.length) out.push(box('shop', 'needs', 'cart', `${needs.length} نواقص`, 'لازم تنجاب'));
    const sup = S.role === 'manager' ? suppliersDue() : [];
    if (sup.length) out.push(box('shop', 'suppliers', 'truck', sup.length === 1 ? 'دفعة لتاجر' : `${sup.length} دفعات لتجار`, `${fmt(fromCents(sup.reduce((s, r) => s + r.b, 0)))} ${CUR}`));
    return out.length ? `<div class="alerts">${out.join('')}</div>` : '';
  }
  // Undo right after saving. Same rule as voiding: managers only, and the entry stays crossed out in the log.
  function undoAction(t) {
    if (S.role !== 'manager') return null;
    return { label: 'تراجع', run: async () => {
      if (t.voided) return;
      Object.assign(t, { voided: true, void_reason: 'تراجع مباشر', voided_by: S.device.userName, voided_at: nowIso() });
      await saveTxn(t); closeModal(); render(); toast('انلغت الحركة');
    } };
  }
  function trustHtml(id) {
    const t = trustOf(id);
    return t ? `<div class="trust ${t.cls}">${t.label}${t.why ? `<small>${esc(t.why)}</small>` : ''}</div>` : '';
  }

  // Tap an item to add its price and name to the debt being written.
  function quickItems(box, amtEl, noteEl, after) {
    const items = extrasOf('item').sort((a, b) => a.data.name.localeCompare(b.data.name, 'ar'));
    const cart = new Map(); let text = '';
    const strip = () => { if (text && noteEl.value.includes(text)) noteEl.value = noteEl.value.replace(text, '').replace(/^[،\s]+|[،\s]+$/g, ''); };
    const paint = () => {
      box.innerHTML = items.map((x) => `<button type="button" class="chip ${cart.has(x.id) ? 'on' : ''}" data-i="${x.id}">${x.data.img ? `<img src="${esc(x.data.img)}" alt="">` : ''}${esc(x.data.name)} <span class="num">${fmt(x.data.price)}</span>${cart.has(x.id) ? ` ×${cart.get(x.id)}` : ''}</button>`).join('')
        + (cart.size ? '<button type="button" class="chip" data-clear>مسح</button>' : '')
        + (items.length ? '' : '<span class="hint" style="margin:0">نصيحة: ضيف أصنافك وأسعارها من "المحل" وبتصير تسجّل الدين بكبسة.</span>');
      box.querySelectorAll('[data-i]').forEach((b) => b.onclick = () => change(b.dataset.i));
      const cl = box.querySelector('[data-clear]'); if (cl) cl.onclick = () => change(null);
    };
    const total = () => [...cart].reduce((s, [id, n]) => s + n * cents(S.extras.get(id).data.price), 0);
    const change = (id) => {
      const typed = cents(parseAmount(amtEl.value) || 0) - total();
      strip();
      if (id) cart.set(id, (cart.get(id) || 0) + 1); else cart.clear();
      const sum = Math.max(0, typed) + total();
      amtEl.value = sum ? String(fromCents(sum)) : '';
      text = [...cart].map(([k, n]) => S.extras.get(k).data.name + (n > 1 ? ` ×${n}` : '')).join('، ');
      if (text) noteEl.value = noteEl.value ? `${noteEl.value}، ${text}` : text;
      paint(); after();
    };
    paint();
  }

  // ---------- payment promises ----------
  function promiseCard(c) {
    const p = promiseOf(c.id); if (!p) return '';
    const late = p.data.date < todayKey();
    return `<div class="card promise ${late ? 'late' : ''}"><div><b>${late ? `${ic('late')} فات موعد الدفع` : `${ic('cal')} موعد الدفع`}: ${whenText(p.data.date)}</b>
      <div class="hint" style="margin:3px 0 0"><span class="num">${p.data.date}</span>${p.data.amount ? ` · ${money(p.data.amount)}` : ''}${p.data.note ? ' · ' + esc(p.data.note) : ''}</div></div>
      <button class="btn small" data-act="promise">تعديل</button></div>`;
  }
  function promiseForm(id) {
    const c = S.customers.get(id), old = promiseOf(id);
    const nm = new Date(); nm.setDate(1); nm.setMonth(nm.getMonth() + 1);
    const quick = [[addDays(1), 'بكرة'], [addDays(3), 'بعد 3 أيام'], [addDays(7), 'بعد أسبوع'], [dayKey(nm), 'أول الشهر']];
    openModal(`<h2>موعد دفع: ${esc(c.name)}</h2>
      <div class="hint" style="margin:0 0 10px">إيمتى وعد يدفع؟ بيطلعلك بصفحة "المطالبة" بهاد اليوم.</div>
      <div class="chips wrap">${quick.map(([d, l]) => `<button class="chip" data-d="${d}">${l}</button>`).join('')}</div>
      <label class="field"><span>التاريخ</span><input class="input" type="date" id="p-date" min="${todayKey()}" value="${old ? old.data.date : addDays(7)}"></label>
      <label class="field"><span>كم وعد يدفع؟ (اختياري)</span><input class="input" id="p-amt" inputmode="decimal" dir="ltr" value="${old && old.data.amount ? esc(old.data.amount) : ''}"></label>
      <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="p-note" value="${old ? esc(old.data.note || '') : ''}" placeholder="مثلاً: بس ينزل الراتب"></label>
      <div class="error" id="p-err"></div>
      <div class="row2"><button class="btn" data-close>إلغاء</button>${old ? '<button class="btn danger" id="p-del">شيل الموعد</button>' : ''}<button class="btn primary" id="p-save">حفظ</button></div>`, (m) => {
      const $d = m.querySelector('#p-date');
      const mark = () => m.querySelectorAll('[data-d]').forEach((b) => b.classList.toggle('on', b.dataset.d === $d.value));
      m.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { $d.value = b.dataset.d; mark(); });
      $d.onchange = mark; mark();
      m.querySelector('[data-close]').onclick = closeModal;
      const del = m.querySelector('#p-del'); if (del) del.onclick = async () => { await dropExtra(old); closeModal(); render(); toast('انشال الموعد'); };
      m.querySelector('#p-save').onclick = async () => {
        if (!$d.value) return (m.querySelector('#p-err').textContent = 'اختار التاريخ');
        const raw = m.querySelector('#p-amt').value.trim(), v = raw ? parseAmount(raw) : null;
        if (raw && !(v > 0)) return (m.querySelector('#p-err').textContent = 'المبلغ لازم يكون رقم');
        // a new promise replaces the old one; created_at restarts so only payments from now on count
        await saveExtra('promise', { customer_id: id, date: $d.value, amount: v, note: m.querySelector('#p-note').value.trim() || null, created_at: nowIso() }, derived().promise.get(id));
        closeModal(); render(); toast(`انحفظ الموعد: ${whenText($d.value)}`);
      };
    });
  }
  const markContact = (id, how) => saveExtra('contact', { customer_id: id, at: nowIso(), how }, derived().contact.get(id));

  // --- who to ask today
  function renderCollect() {
    currentView = { name: 'collect', live: true };
    const { now, done, later } = collectList(), d = derived();
    const reason = (r) => r.p ? (r.p.data.date < todayKey() ? `${ic('late')} وعد يدفع ${whenText(r.p.data.date)}` : r.p.data.date === todayKey() ? `${ic('cal')} موعده اليوم` : `${ic('cal')} موعده ${whenText(r.p.data.date)}`) + (r.p.data.amount ? ` (${fmt(r.p.data.amount)} ${CUR})` : '') : `ما دفع من ${r.late} يوم`;
    const item = (r, mode) => { const k = d.contact.get(r.c.id);
      return `<div class="citem"><div class="row" data-cust="${r.c.id}">${avatar(r.c)}<div class="main"><div class="title">${esc(r.c.name)}</div>
        <div class="sub">${reason(r)}${k ? ` · آخر تذكير ${whenText(dayKey(k.data.at))}` : ''}</div></div><div class="amt owe">${money(r.b)}</div></div>
        ${mode === 'later' ? '' : `<div class="cbtns"><button data-act="addpay" data-id="${r.c.id}">${ic('cash')} دفع</button><button data-act="promise" data-id="${r.c.id}">${ic('cal')} موعد</button>
        ${r.c.phone ? `<button data-act="remind" data-id="${r.c.id}">${ic('chat')} واتساب</button>` : ''}${mode === 'now' ? `<button data-spoke="${r.c.id}">${ic('check')} حكيت معه</button>` : ''}</div>`}</div>`; };
    const sec = (t, rows, mode) => rows.length ? `<div class="sectiontitle">${t} (${rows.length})</div><div class="list">${rows.slice(0, 100).map((r) => item(r, mode)).join('')}</div>` : '';
    $app.innerHTML = `${topbar('مين أطالب اليوم؟')}<section class="hero"><div class="in"><div class="label">${now.length ? `${now.length} زبون لازم تحكي معهم` : 'خلصت، ما في حدا تطالبه هلأ'}</div><div class="value">${money(now.reduce((s, r) => s + r.b, 0))}</div></div></section><main>
      ${sec('اليوم', now, 'now')}${sec('حكيت معهم اليوم', done, 'done')}${sec('مواعيد جاية', later, 'later')}
      <div class="hint" style="margin:14px 4px">بيطلع هون كل زبون إجا موعد دفعه، أو ما دفع من ${settings().reminderDays} يوم. بتقدر تغيّر عدد الأيام من الإعدادات.</div>
      <div style="height:100px"></div></main>${navbar('collect')}`;
    $app.querySelectorAll('[data-spoke]').forEach((b) => b.onclick = async () => { await markContact(b.dataset.spoke, 'spoke'); render(); });
  }

  // --- the shop: missing goods, expiry dates, quick items, cash drawer
  let cashDayKey = null;
  function renderShop(tab) {
    const isMgr = S.role === 'manager';
    if (tab === 'suppliers' && !isMgr) tab = 'needs';
    currentView = { name: 'shop', tab, live: true };
    let body = '';
    if (tab === 'needs') {
      const rows = extrasOf('need').sort((a, b) => (a.data.done ? 1 : 0) - (b.data.done ? 1 : 0) || (a.data.created_at < b.data.created_at ? 1 : -1));
      body = `<form class="addrow" id="f-need"><input class="input" id="n-name" placeholder="شو ناقص؟ مثلاً: حليب" autocomplete="off"><input class="input qty" id="n-qty" placeholder="الكمية" autocomplete="off"><button class="btn primary" aria-label="ضيف">${ic('plus')}</button></form>
        <div class="list">${rows.length ? rows.map((x) => `<div class="txn ${x.data.done ? 'gone' : ''}"><button class="check" data-done="${x.id}" aria-label="انجاب">${x.data.done ? ic('check') : ''}</button><div class="main"><div class="kind">${esc(x.data.name)}</div>${x.data.qty ? `<div class="meta">${esc(x.data.qty)}</div>` : ''}</div><button class="x" data-del="${x.id}" aria-label="حذف">${ic('x')}</button></div>`).join('')
          : '<div class="empty">ما في نواقص. اكتب فوق، أو احكي للمساعد: "ناقص حليب وسكر"</div>'}</div>
        ${rows.length ? `<div class="actions" style="margin-top:12px"><button class="btn pay" id="n-wa">${ic('chat')} ابعتها واتساب</button><button class="btn" id="n-clear">شيل اللي انجاب</button></div>` : ''}`;
    } else if (tab === 'expiry') {
      const rows = extrasOf('expiry').sort((a, b) => a.data.date.localeCompare(b.data.date));
      body = `<form class="card" id="f-exp"><label class="field"><span>الصنف</span><input class="input" id="e-name" placeholder="مثلاً: لبن 1 كيلو" autocomplete="off"></label>
        <label class="field"><span>تاريخ الانتهاء</span><input class="input" type="date" id="e-date"></label><button class="btn primary block">ضيف</button></form>
        <div class="list">${rows.length ? rows.map((x) => { const n = dayDiff(x.data.date);
          return `<div class="txn"><div class="main"><div class="kind">${esc(x.data.name)}</div><div class="meta"><span class="num">${x.data.date}</span></div></div><span class="badge ${n < 0 ? '' : n <= 7 ? 'soon' : 'gray'}">${n < 0 ? `منتهي ${whenText(x.data.date)}` : n === 0 ? 'بينتهي اليوم' : `باقي ${n} يوم`}</span><button class="x" data-spoil="${x.id}" aria-label="سجّله تالف">${ic('trash')}</button><button class="x" data-del="${x.id}" aria-label="حذف">${ic('x')}</button></div>`; }).join('')
          : '<div class="empty">سجّل الأصناف اللي إلها تاريخ، والتطبيق بينبهك قبل أسبوع.</div>'}</div>
        ${rows.length ? `<div class="hint" style="margin:10px 4px">${ic('trash')} انتهى وما انباع؟ اكبس السلة وبينتقل للمهالك مع خسارته.</div>` : ''}`;
    } else if (tab === 'suppliers') {
      const rows = supplierList(), owed = rows.reduce((s, r) => s + Math.max(0, r.b), 0);
      body = `<div class="card"><div class="kv total"><span>عليك للتجار</span><b class="owe">${money(fromCents(owed))}</b></div></div>
        <button class="btn primary block" id="sp-new" style="margin-bottom:12px">${ic('plus')} تاجر جديد</button>
        <div class="list">${rows.length ? rows.map((r) => `<div class="row" data-sup="${r.x.id}">${avatar(r.x.data)}<div class="main"><div class="title">${esc(r.x.data.name)}</div>
          <div class="sub">${r.due ? `${ic(dayDiff(r.due) < 0 ? 'late' : 'cal')} موعد الدفع ${whenText(r.due)}` : r.b > 0 ? 'بدون موعد' : r.b < 0 ? 'إلك عنده' : 'حسابه صافي'}</div></div><div class="amt ${r.b > 0 ? 'owe' : r.b < 0 ? 'credit' : 'zero'}">${money(fromCents(Math.abs(r.b)))}</div></div>`).join('')
          : '<div class="empty">سجّل هون التجار اللي بتاخد منهم بضاعة بالدين، وقديش دفعتلهم. هاي الصفحة بتبين للمدير بس.</div>'}</div>`;
    } else if (tab === 'losses') {
      const month = monthKey(new Date()), rows = extrasOf('loss').sort((a, b) => b.data.day.localeCompare(a.data.day) || (a.data.created_at < b.data.created_at ? 1 : -1));
      body = `<div class="card"><div class="kv total"><span>خسارة هالشهر</span><b class="owe">${money(fromCents(lossesOf(month).reduce((s, x) => s + cents(x.data.amount), 0)))}</b></div></div>
        <button class="btn primary block" id="ls-new" style="margin-bottom:12px">${ic('plus')} سجّل بضاعة تالفة</button>
        <div class="list">${rows.length ? rows.slice(0, 200).map((x) => `<div class="txn"><div class="main"><div class="kind">${esc(x.data.name)}</div><div class="meta"><span class="num">${x.data.day}</span>${x.data.reason ? ' · ' + esc(x.data.reason) : ''}${x.data.by ? ' · ' + esc(x.data.by) : ''}</div></div><div class="amt owe">${money(x.data.amount)}</div>${isMgr ? `<button class="x" data-del="${x.id}" aria-label="حذف">${ic('x')}</button>` : ''}</div>`).join('')
          : '<div class="empty">سجّل هون اللي خرب أو انكسر أو انتهى تاريخه، وبتعرف قديش خسرت كل شهر.</div>'}</div>`;
    } else if (tab === 'items') {
      const rows = extrasOf('item').sort((a, b) => a.data.name.localeCompare(b.data.name, 'ar'));
      body = `${isMgr ? `<button class="btn primary block shoot" data-shoot>${ic('camera')} صوّر منتج وضيفه</button><form class="addrow" id="f-item"><input class="input" id="i-name" placeholder="الصنف، مثلاً: ربطة خبز" autocomplete="off"><input class="input qty" id="i-price" inputmode="decimal" placeholder="السعر" autocomplete="off"><button class="btn primary" aria-label="ضيف">${ic('plus')}</button></form>` : ''}
        <div class="list">${rows.length ? rows.map((x) => `<div class="txn">${itemThumb(x)}<div class="main" ${isMgr ? `data-item="${x.id}" role="button" tabindex="0"` : ''}><div class="kind">${esc(x.data.name)}</div></div><div class="amt">${money(x.data.price)}</div>${isMgr ? `<button class="x" data-del="${x.id}" aria-label="حذف">${ic('x')}</button>` : ''}</div>`).join('')
          : '<div class="empty">ضيف أكتر الأصناف اللي بينباعوا دين مع أسعارهم. لما تسجّل دين بتكبس على الصنف وبينحسب لحاله.</div>'}</div>
        <div class="hint" style="margin:10px 4px">${isMgr ? 'لتغيير السعر أو الاسم أو الصورة: اكبس على الصنف.' : ''}</div>`;
    } else {
      const day = cashDayKey || todayKey(), k = cashDay(day);
      const names = { open: 'بداية الدرج', sale: 'بيع كاش', out: 'مصروف', count: 'عدّ الدرج' };
      const line = (l, v, cls, sign) => `<div class="kv"><span>${l}</span><b class="${cls || ''}">${money(fromCents(v), sign)}</b></div>`;
      body = `<input class="input" type="date" id="k-day" max="${todayKey()}" value="${day}" style="margin-bottom:12px">
        <div class="card">${line('بداية الدرج', k.open)}${line('بيع كاش', k.sales, 'credit', '+')}${line('تحصيل ديون (لحاله من الدفتر)', k.collected, 'credit', '+')}${line('مصاريف', k.out, 'owe', '−')}${k.suppliers ? line('دفعات لتجار', k.suppliers, 'owe', '−') : ''}
          <div class="kv total"><span>المفروض بالدرج</span><b>${money(fromCents(k.expected))}</b></div>
          ${k.counted == null ? '' : `${line('اللي عدّيته', k.counted)}<div class="kv"><span>الفرق</span><b class="${k.diff < 0 ? 'owe' : 'credit'}">${k.diff === 0 ? 'مزبوط' : `${k.diff < 0 ? 'ناقص' : 'زايد'} ${money(fromCents(Math.abs(k.diff)))}`}</b></div>`}</div>
        <div class="tiles">${[['open', 'بداية الدرج', 'wallet'], ['sale', 'بيع كاش', 'plus'], ['out', 'مصروف', 'minus'], ['count', 'عدّ وسكّر', 'calc']].map(([d, l, i]) => `<button class="btn" data-cash="${d}">${ic(i)}${l}</button>`).join('')}</div>
        <div class="list">${k.rows.length ? k.rows.map((x) => `<div class="txn"><div class="main"><div class="kind">${names[x.data.dir] || ''}${x.data.note ? ' · ' + esc(x.data.note) : ''}</div><div class="meta">${fmtDate(x.data.created_at).slice(11)} · ${esc(x.data.by || '')}</div></div><div class="amt ${x.data.dir === 'out' ? 'owe' : ''}">${money(x.data.amount)}</div>${isMgr ? `<button class="x" data-del="${x.id}" aria-label="حذف">${ic('x')}</button>` : ''}</div>`).join('') : '<div class="empty">ما في حركات صندوق بهاليوم</div>'}</div>
        ${isMgr ? `<button class="btn block" id="k-sum" style="margin-top:12px">${ic('chat')} ابعت ملخص اليوم واتساب</button>` : ''}`;
    }
    $app.innerHTML = `${topbar('المحل')}<main>
      <div class="tabs">${[['needs', 'النواقص'], ['expiry', 'الصلاحيات'], ['cash', 'الصندوق'], ...(isMgr ? [['suppliers', 'التجار']] : []), ['items', 'الأصناف'], ['losses', 'المهالك']].map(([k, l]) => `<button data-st="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${body}<div style="height:100px"></div></main>${navbar('shop')}`;
    const el = (id) => document.getElementById(id);
    const again = (focus) => { renderShop(tab); if (focus) el(focus).focus(); };
    $app.querySelectorAll('[data-st]').forEach((b) => b.onclick = () => { renderShop(b.dataset.st); history.replaceState(currentView, ''); });
    const onTab = $app.querySelector('.tabs .on'); if (onTab) onTab.parentNode.scrollLeft = onTab.offsetLeft - (onTab.parentNode.clientWidth - onTab.offsetWidth) / 2;
    bindDelete(again);
    $app.querySelectorAll('[data-sup]').forEach((b) => b.onclick = () => go('supplier', { id: b.dataset.sup }));
    $app.querySelectorAll('[data-spoil]').forEach((b) => b.onclick = () => lossForm(S.extras.get(b.dataset.spoil)));
    if (el('sp-new')) el('sp-new').onclick = () => supplierForm();
    if (el('ls-new')) el('ls-new').onclick = () => lossForm();
    if (el('k-sum')) el('k-sum').onclick = () => openWhatsApp('', daySummary(cashDayKey || todayKey()));
    $app.querySelectorAll('[data-done]').forEach((b) => b.onclick = async () => { const x = S.extras.get(b.dataset.done); await saveExtra('need', { done: !x.data.done }, x); again(); });
    $app.querySelectorAll('[data-cash]').forEach((b) => b.onclick = () => cashForm(b.dataset.cash, cashDayKey || todayKey()));
    const form = (id, fn) => { const f = el(id); if (f) f.onsubmit = (e) => { e.preventDefault(); fn(); }; };
    form('f-need', async () => { const n = el('n-name').value.trim(); if (!n) return; await saveExtra('need', { name: n.slice(0, 120), qty: el('n-qty').value.trim().slice(0, 40) || null, done: false }); again('n-name'); });
    form('f-exp', async () => { const n = el('e-name').value.trim(), d = el('e-date').value; if (!n || !d) return toast('اكتب الصنف والتاريخ'); await saveExtra('expiry', { name: n.slice(0, 120), date: d }); again('e-name'); });
    form('f-item', async () => {
      const n = el('i-name').value.trim().slice(0, 80), v = parseAmount(el('i-price').value);
      if (!n || !(v > 0)) return toast('اكتب الصنف والسعر');
      await saveExtra('item', { name: n, price: v }, extrasOf('item').find((x) => normName(x.data.name) === normName(n))); again('i-name');
    });
    $app.querySelectorAll('[data-shoot]').forEach((b) => b.onclick = () => pickPhoto(true, productFromPhoto));
    $app.querySelectorAll('[data-item]').forEach((b) => b.onclick = () => productForm({ item: S.extras.get(b.dataset.item) }));
    if (el('n-wa')) el('n-wa').onclick = () => { const left = extrasOf('need').filter((x) => !x.data.done); if (!left.length) return toast('كل شي انجاب');
      openWhatsApp('', `نواقص ${S.shop.name}:\n${left.map((x) => `- ${x.data.name}${x.data.qty ? ` (${x.data.qty})` : ''}`).join('\n')}`); };
    if (el('n-clear')) el('n-clear').onclick = async () => { for (const x of extrasOf('need').filter((y) => y.data.done)) await dropExtra(x); again(); };
    if (el('k-day')) el('k-day').onchange = () => { cashDayKey = el('k-day').value === todayKey() ? null : el('k-day').value || null; el('k-day').blur(); again(); };
  }
  function bindDelete(after) {
    $app.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      const x = S.extras.get(b.dataset.del); await dropExtra(x); after();
      toast('انحذف', 5000, { label: 'تراجع', run: async () => { await putExtra(Object.assign({}, x, { updated_at: nowIso() })); render(); } });
    });
  }

  // The day in a few lines, to send to a partner or keep in WhatsApp
  function daySummary(day) {
    const k = cashDay(day), sh = (c) => `${fmt(fromCents(c))} ${CUR}`;
    let debt = 0; for (const t of S.txns.values()) if (!t.voided && t.kind === 'debt' && dayKey(t.occurred_at) === day) debt += cents(t.amount);
    const loss = extrasOf('loss').filter((x) => x.data.day === day).reduce((s, x) => s + cents(x.data.amount), 0);
    const market = Math.max(0, [...derived().bal.values()].reduce((s, b) => s + Math.max(0, b), 0));
    const out = [`ملخص ${S.shop.name} · ${day}`, '', `بيع كاش: ${sh(k.sales)}`, `دين جديد: ${sh(debt)}`, `تحصيل ديون: ${sh(k.collected)}`, `مصاريف: ${sh(k.out)}`];
    if (k.suppliers) out.push(`دفعات لتجار من الدرج: ${sh(k.suppliers)}`);
    if (loss) out.push(`بضاعة تالفة: ${sh(loss)}`);
    out.push('', `المفروض بالدرج: ${sh(k.expected)}`);
    if (k.counted != null) out.push(k.diff === 0 ? 'عدّ الدرج: مزبوط' : `عدّ الدرج: ${sh(k.counted)} (${k.diff < 0 ? 'ناقص' : 'زايد'} ${sh(Math.abs(k.diff))})`);
    if (day === todayKey()) out.push(`إلنا على الناس: ${sh(market)}`);
    return out.join('\n');
  }

  // --- suppliers: goods taken on credit, payments, and when the next one is due
  function renderSupplier(id) {
    currentView = { name: 'supplier', id, live: true };
    const x = S.extras.get(id), list = supplierTxs(id), b = supplierBal(id), due = b > 0 ? x.data.due : null;
    let run = 0; const runs = list.map((t) => (run += (t.data.kind === 'pay' ? -1 : 1) * cents(t.data.amount)));
    $app.innerHTML = `${topbar(x.data.name, true)}
    <section class="hero cust"><div class="in"><div class="label">${b < 0 ? 'إلك عنده' : 'عليك إله'}</div><div class="value">${money(fromCents(Math.abs(b)))}</div>
      <div class="sub">${x.data.phone ? `<span class="num">${esc(x.data.phone)}</span>` : 'بدون رقم'}${x.data.note ? ' · ' + esc(x.data.note) : ''}</div></div></section>
    <main>
      ${due ? `<div class="card promise ${dayDiff(due) < 0 ? 'late' : ''}"><div><b>${ic(dayDiff(due) < 0 ? 'late' : 'cal')} ${dayDiff(due) < 0 ? 'فات موعد الدفع' : 'موعد الدفع'}: ${whenText(due)}</b><div class="hint" style="margin:3px 0 0"><span class="num">${due}</span></div></div></div>` : ''}
      <div class="actions"><button class="btn debt" id="su-buy">${ic('plus')} أخدت بضاعة</button><button class="btn pay" id="su-pay">${ic('cash')} دفعتله</button></div>
      <div class="sectiontitle">الحركات (${list.length})</div>
      <div class="list">${list.length ? list.map((t, i) => `<div class="txn"><span class="tic ${t.data.kind === 'pay' ? 'p' : 'd'}">${ic(t.data.kind === 'pay' ? 'down' : 'up')}</span>
        <div class="main"><div class="kind">${t.data.kind === 'pay' ? 'دفعة' : 'بضاعة'}${t.data.drawer ? ' <span class="badge gray">من الدرج</span>' : ''}</div><div class="meta"><span class="num">${t.data.day}</span>${t.data.note ? ' · ' + esc(t.data.note) : ''}</div></div>
        <div><div class="amt ${t.data.kind === 'pay' ? 'credit' : 'owe'}">${money(t.data.amount, t.data.kind === 'pay' ? '−' : '+')}</div><div class="run">الباقي ${money(fromCents(runs[i]))}</div></div><button class="x" data-del="${t.id}" aria-label="حذف">${ic('x')}</button></div>`).reverse().join('') : '<div class="empty">ما في حركات لسا. إذا عليك إله من قبل، سجّله كبضاعة.</div>'}</div>
      <div class="actions" style="margin-top:14px">${x.data.phone ? `<button class="btn" id="su-wa">${ic('chat')} واتساب</button>` : ''}<button class="btn" id="su-edit">${ic('pencil')} تعديل التاجر</button></div>
      <div style="height:70px"></div></main>`;
    const el = (i) => document.getElementById(i);
    bindDelete(render);
    el('su-buy').onclick = () => supplierTxForm(id, 'buy');
    el('su-pay').onclick = () => supplierTxForm(id, 'pay');
    el('su-edit').onclick = () => supplierForm(x);
    if (el('su-wa')) el('su-wa').onclick = () => openWhatsApp(x.data.phone, '');
  }
  function supplierForm(old) {
    const v = old ? old.data : {};
    openModal(`<h2>${old ? 'تعديل التاجر' : 'تاجر جديد'}</h2>
      <label class="field"><span>اسم التاجر أو الشركة</span><input class="input" id="sf-name" value="${esc(v.name || '')}" autocomplete="off"></label>
      <label class="field"><span>رقم الجوال (اختياري)</span><input class="input" id="sf-phone" inputmode="tel" dir="ltr" value="${esc(v.phone || '')}" placeholder="059xxxxxxx"></label>${pickBtn()}
      ${old ? '' : `<label class="field"><span>قديش عليك إله هلأ؟ (اختياري)</span><input class="input" id="sf-open" inputmode="decimal" dir="ltr" placeholder="0"></label>`}
      <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="sf-note" value="${esc(v.note || '')}" placeholder="مثلاً: بيجي كل سبت"></label>
      <div class="error" id="sf-err"></div>
      <div class="row2"><button class="btn" data-close>إلغاء</button>${old ? '<button class="btn danger" id="sf-del">حذف</button>' : ''}<button class="btn primary" id="sf-save">حفظ</button></div>`, (m) => {
      const q = (i) => m.querySelector(i), err = (t) => { q('#sf-err').textContent = t; };
      bindPick(m, q('#sf-phone'), q('#sf-name'));
      q('[data-close]').onclick = closeModal;
      if (old) q('#sf-del').onclick = async () => {
        if (supplierBal(old.id)) return err('حسابه مش صافي. سجّل الدفعة أول، وبعدها احذفه.');
        await dropExtra(S.extras.get(old.id)); closeModal(); history.back(); toast('انحذف التاجر');
      };
      q('#sf-save').onclick = async () => {
        const name = q('#sf-name').value.trim().slice(0, 80); if (!name) return err('اكتب اسم التاجر');
        if (extrasOf('supplier').some((s) => (!old || s.id !== old.id) && normName(s.data.name) === normName(name))) return err('في تاجر بنفس الاسم');
        const raw = old ? '' : q('#sf-open').value.trim(), open = raw ? parseAmount(raw) : 0;
        if (!(open >= 0) || open > 1000000) return err('المبلغ مش مزبوط');
        const x = await saveExtra('supplier', { name, phone: parsePhone(q('#sf-phone').value) || null, note: q('#sf-note').value.trim().slice(0, 200) || null }, old ? S.extras.get(old.id) : null);
        if (open > 0) await saveExtra('supplier_tx', { supplier_id: x.id, kind: 'buy', amount: open, note: 'رصيد من قبل', day: todayKey() });
        closeModal(); toast('انحفظ التاجر');
        if (old) render(); else go('supplier', { id: x.id });
      };
    });
  }
  function supplierTxForm(id, kind) {
    const x = S.extras.get(id), b = supplierBal(id), pay = kind === 'pay', due = x.data.due && dayDiff(x.data.due) > (pay ? 1 : -1) ? x.data.due : '';
    openModal(`<h2>${pay ? 'دفعة إلى' : 'بضاعة من'}: ${esc(x.data.name)}</h2>
      <div class="hint" style="margin:0 0 10px">${b < 0 ? 'إلك عنده' : 'عليك إله هلأ'}: ${money(fromCents(Math.abs(b)))}</div>
      <label class="field"><input class="input money" id="sx-amt" inputmode="decimal" placeholder="0"></label>
      ${pay && b > 0 ? `<div class="chips wrap"><button type="button" class="chip" id="sx-all">كل المبلغ <span class="num">${fmt(fromCents(b))}</span></button></div>` : ''}
      ${pay ? '<label class="checkline"><input type="checkbox" id="sx-drawer" checked> دفعتها من درج المحل</label>' : ''}
      <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="sx-note" placeholder="${pay ? '' : 'مثلاً: فاتورة 120، كرتونة عصير'}"></label>
      <label class="field"><span>التاريخ</span><input class="input" type="date" id="sx-day" max="${todayKey()}" value="${todayKey()}"></label>
      <label class="field"><span>${pay ? 'موعد الدفعة الجاية (اختياري)' : 'إيمتى لازم تدفعله؟ (اختياري)'}</span><input class="input" type="date" id="sx-due" min="${todayKey()}" value="${due}"></label>
      <div class="error" id="sx-err"></div>
      <div class="row2"><button class="btn" data-close>إلغاء</button><button class="btn ${pay ? 'pay' : 'debt'}" id="sx-save">حفظ</button></div>`, (m) => {
      const q = (i) => m.querySelector(i), amt = q('#sx-amt'), err = (t) => { q('#sx-err').textContent = t; };
      setTimeout(() => amt.focus(), 50);
      if (q('#sx-all')) q('#sx-all').onclick = () => { amt.value = String(fromCents(b)); };
      q('[data-close]').onclick = closeModal;
      let busy = false;
      q('#sx-save').onclick = async () => {
        const v = parseAmount(amt.value), day = q('#sx-day').value, next = q('#sx-due').value || null;
        if (!(v > 0)) return err('اكتب المبلغ');
        if (v > 1000000) return err('المبلغ كبير كتير، تأكد منه');
        if (!day || day > todayKey()) return err('التاريخ مش مزبوط');
        if (pay && cents(v) > b && !confirm(`هاد أكتر من اللي عليك (${fmt(Math.max(0, fromCents(b)))} ${CUR}). تكمّل؟`)) return;
        if (busy) return; busy = true;
        await saveExtra('supplier_tx', { supplier_id: id, kind, amount: v, note: q('#sx-note').value.trim().slice(0, 200) || null, day, drawer: pay && q('#sx-drawer').checked });
        const now = S.extras.get(id); if ((now.data.due || null) !== next) await saveExtra('supplier', { due: next }, now);
        closeModal(); render(); toast(pay ? `انحفظت الدفعة ${fmt(v)} ${CUR}` : `انحفظت البضاعة ${fmt(v)} ${CUR}`);
      };
    });
  }

  // --- spoiled goods. From the expiry list, saving the loss also takes the product off that list.
  function lossForm(exp) {
    openModal(`<h2>بضاعة تالفة</h2>
      <label class="field"><span>الصنف</span><input class="input" id="lf-name" value="${exp ? esc(exp.data.name) : ''}" placeholder="مثلاً: 5 علب لبن" autocomplete="off"></label>
      <label class="field"><span>قديش خسرت؟ (${CUR})</span><input class="input" id="lf-amt" inputmode="decimal" dir="ltr" placeholder="0"></label>
      <label class="field"><span>السبب</span><select class="input" id="lf-why">${['انتهى تاريخه', 'خرب', 'انكسر', 'غير هيك'].map((w) => `<option>${w}</option>`).join('')}</select></label>
      <div class="error" id="lf-err"></div>
      <div class="row2"><button class="btn" data-close>إلغاء</button><button class="btn primary" id="lf-save">حفظ</button></div>`, (m) => {
      const q = (i) => m.querySelector(i);
      setTimeout(() => q(exp ? '#lf-amt' : '#lf-name').focus(), 50);
      q('[data-close]').onclick = closeModal;
      let busy = false;
      q('#lf-save').onclick = async () => {
        const name = q('#lf-name').value.trim().slice(0, 120), v = parseAmount(q('#lf-amt').value);
        if (!name || !(v > 0) || v > 1000000) return (q('#lf-err').textContent = 'اكتب الصنف والمبلغ');
        if (busy) return; busy = true;
        await saveExtra('loss', { name, amount: v, reason: q('#lf-why').value, day: todayKey() });
        if (exp) await dropExtra(S.extras.get(exp.id));
        closeModal(); render(); toast('انحفظ بالمهالك');
      };
    });
  }

  function cashForm(dir, day) {
    const t = { open: 'كم في بالدرج أول اليوم؟', sale: 'بيع كاش', out: 'مصروف من الدرج', count: 'عدّ الدرج: كم فيه هلأ؟' };
    openModal(`<h2>${t[dir]}</h2><label class="field"><input class="input money" id="k-amt" inputmode="decimal" placeholder="0"></label>
      ${dir === 'sale' || dir === 'out' ? `<label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="k-note" placeholder="${dir === 'out' ? 'مثلاً: كهربا، بضاعة' : ''}"></label>` : ''}
      <div class="error" id="k-err"></div><div class="row2"><button class="btn" data-close>إلغاء</button><button class="btn primary" id="k-save">حفظ</button></div>`, (m) => {
      const $a = m.querySelector('#k-amt'); setTimeout(() => $a.focus(), 50);
      m.querySelector('[data-close]').onclick = closeModal;
      m.querySelector('#k-save').onclick = async () => {
        const v = $a.value.trim() ? parseAmount($a.value) : NaN;
        if (!(v > 0 || (v === 0 && (dir === 'open' || dir === 'count')))) return (m.querySelector('#k-err').textContent = 'اكتب المبلغ');
        const n = m.querySelector('#k-note');
        await saveExtra('cash', { day, dir, amount: v, note: (n && n.value.trim()) || null }); closeModal(); render(); toast('انحفظ');
      };
    });
  }

  // ---------- products by photo ----------
  // The photo goes to our "product-photo" function, which names the product and looks for a clearer picture.
  // Nothing is saved before the shopkeeper checks the name and types the price, and it still works by hand offline.
  const itemThumb = (x) => (x.data.img ? `<img class="thumb" src="${esc(x.data.img)}" alt="">` : `<span class="thumb">${ic('image')}</span>`);

  async function photoCall(body, ms = 60000) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(`${CFG.supabaseUrl}/functions/v1/product-photo`, { method: 'POST', signal: ctl.signal,
        headers: { apikey: CFG.supabaseKey, 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ key: S.shop.key }, body)) });
      return await r.json();
    } catch (e) { return { error: 'net' }; } finally { clearTimeout(timer); }
  }

  function pickPhoto(camera, done) {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.id = 'photo-input'; i.hidden = true;
    if (camera) i.setAttribute('capture', 'environment');
    const old = document.getElementById('photo-input'); if (old) old.remove();
    i.onchange = () => { const f = i.files[0]; i.remove(); if (f) done(f); };
    document.body.appendChild(i); i.click(); // kept in the page: some phones drop the answer of a loose input
  }

  const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('bad image')); i.src = src; });
  function draw(img, x, y, w, h, max, square) {
    const k = Math.min(1, max / Math.max(w, h)), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    const c = document.createElement('canvas'), side = Math.max(cw, ch);
    c.width = square ? side : cw; c.height = square ? side : ch;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high'; g.drawImage(img, x, y, w, h, (c.width - cw) / 2, (c.height - ch) / 2, cw, ch);
    return c;
  }
  // Pictures travel with the sync, so each one is kept to about 15 KB.
  function small(c) {
    let out = '';
    for (const q of [0.82, 0.7, 0.55, 0.4, 0.25]) { out = c.toDataURL('image/jpeg', q); if (out.length < 20000) break; }
    return out;
  }
  // Stretches the light so a photo taken in a dim shop looks clearer.
  function brighten(c) {
    const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height), p = d.data, hist = new Uint32Array(256);
    for (let i = 0; i < p.length; i += 4) hist[(p[i] * 3 + p[i + 1] * 6 + p[i + 2]) / 10 | 0]++;
    const n = p.length / 4; let lo = 0, hi = 255, a = 0;
    for (a = 0; lo < 40 && (a += hist[lo]) < n * 0.01;) lo++;
    for (a = 0; hi > 170 && (a += hist[hi]) < n * 0.01;) hi--;
    const k = 255 / (hi - lo); for (let i = 0; i < p.length; i += 4) for (let j = 0; j < 3; j++) p[i + j] = (p[i + j] - lo) * k;
    g.putImageData(d, 0, 0); return c;
  }
  // The shop's own photo, cut around the product (or its middle when we do not know where it is).
  function ownPicture(img, box) {
    const W = img.naturalWidth, H = img.naturalHeight; let [t, l, b, r] = (box || []).map((v) => Math.min(1000, Math.max(0, v)) / 1000);
    if (!box || !(b - t > 0.04) || !(r - l > 0.04)) { const s = Math.min(W, H); t = (H - s) / 2 / H; b = 1 - t; l = (W - s) / 2 / W; r = 1 - l; }
    else { const p = 0.03; t = Math.max(0, t - p); l = Math.max(0, l - p); b = Math.min(1, b + p); r = Math.min(1, r + p); }
    const w = (r - l) * W, h = (b - t) * H, s = Math.min(Math.max(w, h), W, H); // widen to a square where the photo allows
    const w2 = Math.max(w, s), h2 = Math.max(h, s), x = Math.min(Math.max(0, l * W - (w2 - w) / 2), W - w2), y = Math.min(Math.max(0, t * H - (h2 - h) / 2), H - h2);
    return small(brighten(draw(img, x, y, w2, h2, 300)));
  }
  async function readBarcode(img) {
    try {
      if (!('BarcodeDetector' in window)) return null;
      const found = await new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] }).detect(img);
      return found.length === 1 ? found[0].rawValue : null; // two products in one photo: do not guess
    } catch (e) { return null; }
  }

  async function productFromPhoto(file) {
    const url = URL.createObjectURL(file);
    let img; try { img = await loadImg(url); } catch (e) { URL.revokeObjectURL(url); return toast('ما قدرت أفتح الصورة، جرّب كمان مرة'); }
    let stopped = false, code = null;
    openModal(`<h2>عم أتعرف على المنتج…</h2><div class="looking"><img src="${url}" alt=""><div class="hint" style="margin:12px 0 0" aria-live="polite">ثواني، بدوّر على اسمه وعلى صورة أوضح إله</div></div>
      <button class="btn block" id="pp-hand">بكتبه بإيدي</button>`, (m) => { m.querySelector('#pp-hand').onclick = () => finish({ error: 'skip' }); });
    const view = $modal.firstChild;
    const finish = (res) => {
      if (stopped) return; stopped = true;
      if ($modal.firstChild !== view) return URL.revokeObjectURL(url); // closed meanwhile
      const mine = ownPicture(img, res.box); URL.revokeObjectURL(url);
      productForm({ name: res.name, barcode: res.barcode || code, own: mine, pictures: res.pictures || [], error: res.error, ai: res.ai });
    };
    code = await readBarcode(img);
    const known = code && extrasOf('item').find((x) => x.data.barcode === code);
    if (known) { if (!stopped && $modal.firstChild === view) { stopped = true; productForm({ item: known, known: true }); } URL.revokeObjectURL(url); return; }
    if (!navigator.onLine) return finish({ error: 'net' });
    const res = await photoCall({ barcode: code, image: draw(img, 0, 0, img.naturalWidth, img.naturalHeight, 1024).toDataURL('image/jpeg', 0.85).split(',')[1] });
    const pics = [];
    for (const p of res.pictures || []) { try { const i = await loadImg(p.src); pics.push(small(draw(i, 0, 0, i.naturalWidth, i.naturalHeight, 300, true))); } catch (e) { /* skip a broken picture */ } }
    finish(Object.assign({}, res, { pictures: pics }));
  }

  // p: {item} to edit one, or what the photo gave: {name, barcode, own, pictures, error, ai}
  function productForm(p) {
    const old = p.item, d = old ? old.data : {}, isMgr = S.role === 'manager';
    if (!isMgr) return;
    const pics = old ? (d.img ? [{ src: d.img, label: 'الصورة' }] : [])
      : [...p.pictures.map((src) => ({ src, label: 'صورة أوضح' })), { src: p.own, label: 'صورتك' }];
    let pick = pics.length ? pics[0].src : null;
    const why = old ? '' : p.error === 'net' ? 'ما في نت، أو النت ضعيف. اكتب الاسم بإيدك وبينحفظ عادي.'
      : p.error === 'quota' ? 'خلصت المرات المجانية من جوجل لهلأ. اكتب الاسم بإيدك أو جرّب بعدين.'
      : p.error === 'key' ? 'مفتاح جوجل ما عاد شغّال. غيّره من الإعدادات.'
      : p.error === 'skip' || p.name ? '' : p.error ? 'ما زبط التعرف هالمرة. اكتب الاسم بإيدك.'
      : p.ai === false ? '' : 'ما عرفت شو هاد المنتج. اكتب اسمه، أو صوّره من قدّام وبضو أحسن.';
    const setup = !old && p.ai === false && !p.name;
    openModal(`<h2>${old ? 'تعديل الصنف' : 'منتج جديد'}</h2>
      ${p.known ? '<div class="warn">هاد الصنف موجود عندك من قبل. بتقدر تغيّر سعره من هون.</div>' : ''}
      ${why ? `<div class="warn">${why}</div>` : ''}
      ${setup ? `<div class="warn">التعرف على الاسم من الصورة لسا مش مفعّل. <button class="btn block" id="p-ai" style="margin-top:8px">فعّله هلأ (مجاني)</button></div>` : ''}
      <div class="pics" id="p-pics"></div>
      <label class="field"><span>اسم الصنف</span><input class="input" id="p-name" value="${esc(old ? d.name : p.name || '')}" maxlength="80" autocomplete="off"></label>
      <div id="p-dup"></div>
      <button class="btn block" id="p-find" style="margin-bottom:12px">${ic('search')} دوّر على صورة بالاسم</button>
      <label class="field"><span>السعر (${CUR})</span><input class="input money" id="p-price" inputmode="decimal" placeholder="0" value="${old ? esc(d.price) : ''}" autocomplete="off"></label>
      <div class="error" id="p-err"></div>
      <div class="row2">${old ? `<button class="btn" id="p-photo">${ic('camera')} صورة جديدة</button>` : `<button class="btn" id="p-next">${ic('camera')} حفظ وصوّر غيره</button>`}<button class="btn primary" id="p-save">حفظ</button></div>
      <button class="btn block" data-close style="margin-top:10px">إلغاء</button>`, (m) => {
      const q = (s) => m.querySelector(s), nameEl = q('#p-name'), priceEl = q('#p-price');
      const paint = () => {
        q('#p-pics').innerHTML = pics.map((x, i) => `<button type="button" data-p="${i}" class="${x.src === pick ? 'on' : ''}" aria-pressed="${x.src === pick}"><img src="${esc(x.src)}" alt="">${x.label}</button>`).join('');
        m.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => { pick = pics[b.dataset.p].src; paint(); });
      };
      paint();
      const twin = () => extrasOf('item').find((x) => (!old || x.id !== old.id) && normName(x.data.name) === normName(nameEl.value));
      const dup = () => { const t = nameEl.value.trim() && twin(); q('#p-dup').innerHTML = t ? `<div class="warn">في صنف بنفس الاسم وسعره ${money(t.data.price)}. ${old ? 'غيّر الاسم عشان ما يختلطوا.' : 'إذا حفظت، بيتحدّث هو بدل ما يتكرر.'}</div>` : ''; };
      nameEl.oninput = dup; dup();
      q('#p-find').onclick = async () => {
        const name = nameEl.value.trim(), b = q('#p-find'); if (!name) { nameEl.focus(); return toast('اكتب الاسم أول'); }
        b.disabled = true; b.textContent = 'عم أدوّر…';
        const r = await photoCall({ action: 'find', name }, 30000), got = [];
        for (const x of r.pictures || []) { try { const i = await loadImg(x.src); got.push({ src: small(draw(i, 0, 0, i.naturalWidth, i.naturalHeight, 300, true)), label: 'من البحث', found: true }); } catch (e) { /* skip */ } }
        b.disabled = false; b.innerHTML = `${ic('search')} دوّر على صورة بالاسم`;
        if (!got.length) return toast(r.error === 'net' ? 'ما في نت، جرّب كمان شوي' : 'ما لقيت صورة. جرّب اسم الماركة بالإنجليزي', 4000);
        pics.splice(0, pics.length, ...pics.filter((x) => !x.found || x.src === pick), ...got); paint(); // the shopkeeper picks: a name can bring look-alikes
      };
      setTimeout(() => (nameEl.value ? priceEl : nameEl).focus(), 50);
      const save = async () => {
        const n = nameEl.value.trim().slice(0, 80), v = parseAmount(priceEl.value), t = twin();
        if (!n) { q('#p-err').textContent = 'اكتب اسم الصنف'; nameEl.focus(); return false; }
        if (!(v > 0)) { q('#p-err').textContent = 'حط السعر'; priceEl.focus(); return false; }
        if (old && t) { q('#p-err').textContent = 'في صنف تاني بنفس الاسم'; return false; }
        const data = { name: n, price: v, img: pick };
        if (!old && p.barcode) data.barcode = p.barcode;
        await saveExtra('item', data, (old && S.extras.get(old.id)) || t);
        closeModal(); render(); toast(`انحفظ ${n}`); return true;
      };
      q('#p-save').onclick = save;
      priceEl.onkeydown = (e) => { if (e.key === 'Enter') save(); };
      q('[data-close]').onclick = closeModal;
      if (q('#p-next')) q('#p-next').onclick = async () => { if (await save()) pickPhoto(true, productFromPhoto); };
      if (q('#p-ai')) q('#p-ai').onclick = photoSetup;
      if (q('#p-photo')) q('#p-photo').onclick = () => pickPhoto(true, async (f) => {
        const u = URL.createObjectURL(f);
        try { const src = ownPicture(await loadImg(u)); pics.splice(0, pics.length, ...pics.filter((x) => x.src === d.img), { src, label: 'الجديدة' }); pick = src; paint(); }
        catch (e) { toast('ما قدرت أفتح الصورة'); } finally { URL.revokeObjectURL(u); }
      });
    });
  }

  // One time per shop: the key is checked and kept on the server, never on the phones.
  function photoSetup() {
    openModal(`<h2>تفعيل التعرف على المنتجات</h2><div class="card">
      <p style="margin-top:0">التعرف بيشتغل بخدمة Gemini من جوجل، وبدها مفتاح مجاني باسمك. مرة وحدة بس، لكل جوالات المحل.</p>
      <ol class="steps"><li>افتح صفحة المفاتيح وادخل بحساب جوجل تبعك.</li><li>اضغط <b dir="ltr">Create API key</b> وانسخ المفتاح.</li><li>ارجع لهون والصقه.</li></ol>
      <a class="btn block" style="text-align:center;text-decoration:none;color:inherit" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">افتح صفحة المفاتيح</a></div>
      <label class="field"><span>المفتاح</span><input class="input" id="ai-key" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <div class="hint">بالخطة المجانية، جوجل ممكن تستعمل صور المنتجات لتحسين خدماتها. صوّر المنتج لحاله، بدون ناس أو أوراق. الديون والزباين ما بينبعتوا.</div>
      <div class="error" id="ai-err" role="alert"></div>
      <div class="row2"><button class="btn" data-close>بعدين</button><button class="btn primary" id="ai-save">فعّل</button></div>`, (m) => {
      const b = m.querySelector('#ai-save'), err = m.querySelector('#ai-err');
      m.querySelector('[data-close]').onclick = closeModal;
      b.onclick = async () => {
        const gemini = m.querySelector('#ai-key').value.trim(); err.textContent = '';
        if (!gemini) return (err.textContent = 'الصق المفتاح أول');
        b.disabled = true; b.textContent = 'عم أفحصه…';
        const r = await photoCall({ action: 'set_key', gemini }, 25000);
        b.disabled = false; b.textContent = 'فعّل';
        if (!r.ok) return (err.textContent = r.error === 'key' ? 'جوجل ما قبلت المفتاح. انسخه كامل وجرّب.' : r.error === 'net' ? 'ما في نت، جرّب كمان شوي.' : 'ما زبطت، جرّب كمان شوي.');
        await saveSettings({ photoAi: true }); closeModal(); render(); toast('تفعّل التعرف، صوّر أول منتج');
      };
    });
  }

  // Last 14 days: new debt next to what was collected
  function trendChart() {
    const days = Array.from({ length: 14 }, (_, i) => addDays(i - 13)), map = new Map(days.map((k) => [k, { d: 0, p: 0 }]));
    for (const t of S.txns.values()) { if (t.voided) continue; const x = map.get(dayKey(t.occurred_at)); if (!x) continue; if (t.kind === 'debt') x.d += cents(t.amount); if (t.kind === 'payment') x.p += cents(t.amount); }
    const max = Math.max(...[...map.values()].map((x) => Math.max(x.d, x.p)));
    if (!max) return '';
    const h = (v) => (v ? Math.max(3, Math.round((v / max) * 100)) : 0);
    return `<div class="card"><div class="legend"><b>آخر 14 يوم</b><span><i class="ld"></i>دين جديد</span><span><i class="lp"></i>تحصيل</span></div>
      <div class="chart">${days.map((k) => { const x = map.get(k); return `<div class="cd" title="${k}: دين ${fmt(fromCents(x.d))}، تحصيل ${fmt(fromCents(x.p))}"><div class="bars"><i class="ld" style="height:${h(x.d)}%"></i><i class="lp" style="height:${h(x.p)}%"></i></div><small>${Number(k.slice(8))}</small></div>`; }).join('')}</div>
      <div class="hint" style="margin:6px 0 0">أعلى يوم: ${money(fromCents(max))}</div></div>`;
  }

  // ---------- statement as a picture ----------
  function statementCanvas(c) {
    const list = (derived().byCust.get(c.id) || []).filter((t) => !t.voided);
    let run = 0; const runs = list.map((t) => (run += KIND[t.kind].sign * cents(t.amount)));
    const from = Math.max(0, list.length - 18), rows = list.slice(from), b = balanceOf(c.id);
    const W = 1080, RH = 84, top = 430, H = top + 70 + Math.max(1, rows.length) * RH + (from ? RH : 0) + 130;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d'), font = (n, w) => { x.font = `${w || 400} ${n}px Cairo, "Segoe UI", Tahoma, "Noto Sans Arabic", system-ui, sans-serif`; };
    const text = (s, px, py, color, align, dir, max) => { x.fillStyle = color; x.textAlign = align; x.direction = dir || 'rtl';
      s = String(s); if (max && x.measureText(s).width > max) { while (s.length > 1 && x.measureText(s + '…').width > max) s = s.slice(0, -1); s += '…'; } x.fillText(s, px, py); };
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#0a4f49'; x.fillRect(0, 0, W, 170);
    font(52, 700); text(S.shop.name, W - 50, 80, '#fff', 'right', 'rtl', 700);
    font(32); text('كشف حساب', W - 50, 134, '#d5efec', 'right'); text(todayKey(), 50, 134, '#d5efec', 'left', 'ltr');
    font(44, 700); text(c.name, W - 50, 240, '#1f2933', 'right', 'rtl', W - 100);
    x.fillStyle = b > 0 ? '#fff7ed' : '#f0fdf4'; x.fillRect(50, 275, W - 100, 120);
    font(36); text(b < 0 ? 'رصيدك عندنا' : 'الرصيد المطلوب', W - 80, 348, '#6b7680', 'right');
    font(60, 800); text(`${fmt(Math.abs(b))} ${CUR}`, 80, 356, b > 0 ? '#c2410c' : '#15803d', 'left', 'ltr');
    font(28, 600); let y = top + 40;
    text('التاريخ', W - 50, y, '#6b7680', 'right'); text('البيان', W - 260, y, '#6b7680', 'right'); text('المبلغ', 330, y, '#6b7680', 'center'); text('الرصيد', 50, y, '#6b7680', 'left');
    y += 30;
    const line = () => { x.fillStyle = '#e3e8e6'; x.fillRect(50, y, W - 100, 2); };
    line();
    if (from) { font(30); text('رصيد سابق', W - 260, y + 53, '#1f2933', 'right'); text(fmt(fromCents(runs[from - 1])), 50, y + 53, '#1f2933', 'left', 'ltr'); y += RH; line(); }
    if (!rows.length) { font(30); text('ما في حركات', W / 2, y + 53, '#6b7680', 'center'); }
    rows.forEach((t, i) => {
      const plus = KIND[t.kind].sign > 0; font(28);
      text(dayKey(t.occurred_at), W - 50, y + 53, '#1f2933', 'right', 'ltr');
      text(KIND[t.kind].label + (t.note ? ` · ${t.note}` : ''), W - 260, y + 53, '#1f2933', 'right', 'rtl', 390);
      font(30, 700); text(`${plus ? '+' : '−'}${fmt(t.amount)}`, 330, y + 53, plus ? '#c2410c' : '#15803d', 'center', 'ltr');
      font(30); text(fmt(fromCents(runs[from + i])), 50, y + 53, '#1f2933', 'left', 'ltr');
      y += RH; line();
    });
    font(28); text(`شكراً لتعاملك مع ${S.shop.name}`, W / 2, H - 45, '#6b7680', 'center', 'rtl', W - 100);
    return cv;
  }
  function shareStatementImage(c) {
    statementCanvas(c).toBlob(async (blob) => {
      if (!blob) return toast('ما زبطت الصورة، جرّب كمان مرة');
      const name = `statement-${todayKey()}.png`, file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      download(name, blob, 'image/png'); toast('نزلت الصورة على الجوال');
    }, 'image/png');
  }

  // ---------- voice: questions and missing goods ----------
  function voiceAnswer(rest, presetId) {
    const p = NonoVoice.best([rest], activeCustomers()) || { candidates: [] };
    const ids = p.candidates.length ? p.candidates.filter((x) => x.score >= p.candidates[0].score - 0.05).map((x) => x.id) : presetId ? [presetId] : [];
    const say = (id) => { const c = S.customers.get(id), b = balanceOf(id); return b > 0 ? `على ${c.name} ${fmt(b)} شيكل` : b < 0 ? `${c.name} إله عندك ${fmt(-b)} شيكل` : `${c.name} حسابه صافي`; };
    openModal(`<h2>${ids.length ? 'الجواب' : 'ما عرفت مين الزبون'}</h2>
      ${ids.length ? `<div class="list">${ids.map((id) => { const c = S.customers.get(id), b = balanceOf(id); return `<div class="row" data-open="${id}">${avatar(c)}<div class="main"><div class="title">${esc(c.name)}</div><div class="sub">${b < 0 ? 'إله عندك' : b > 0 ? 'عليه' : 'حسابه صافي'}</div></div><div class="amt ${b > 0 ? 'owe' : 'credit'}">${money(Math.abs(b))}</div></div>`; }).join('')}</div>` : `<div class="warn">سمعت: «${esc(rest)}». جرّب احكي الاسم متل ما هو بالدفتر.</div>`}
      <div class="row2" style="margin-top:12px"><button class="btn" data-close>إغلاق</button><button class="btn primary" id="a-again">${ic('mic')} سؤال تاني</button></div>`, (m) => {
      m.querySelector('[data-close]').onclick = closeModal;
      m.querySelector('#a-again').onclick = () => voiceModal(presetId);
      m.querySelectorAll('[data-open]').forEach((r) => r.onclick = () => { closeModal(); go('customer', { id: r.dataset.open }); });
    });
    if (ids.length === 1) speak(say(ids[0]));
  }
  function needsConfirm(items) {
    openModal(`<h2>أضيفهم للنواقص؟</h2><label class="field"><span>كل صنف بسطر</span><textarea class="input" id="nd" rows="${Math.min(8, items.length + 1)}">${esc(items.join('\n'))}</textarea></label>
      <div class="row2"><button class="btn" data-close>إلغاء</button><button class="btn primary" id="nd-save">ضيف</button></div>`, (m) => {
      m.querySelector('[data-close]').onclick = closeModal;
      m.querySelector('#nd-save').onclick = async () => {
        const list = m.querySelector('#nd').value.split('\n').map((s) => s.trim()).filter(Boolean);
        for (const n of list) await saveExtra('need', { name: n.slice(0, 120), qty: null, done: false });
        closeModal(); render(); toast(`انضاف ${list.length} للنواقص`);
      };
    });
  }

  // Shown once per phone after the update
  function whatsNew() {
    try { if (localStorage.getItem('nono-news') === '5') return; } catch (e) { return; }
    if ($modal.firstChild || S.role !== 'manager') return;
    localStorage.setItem('nono-news', '5');
    openModal(`<h2>شو الجديد بالدفتر</h2><div class="card news">
      <p><span class="tic d">${ic('truck')}</span><span><b>التجار:</b> قديش عليك لكل تاجر، وتنبيه قبل موعد الدفع بيوم.</span></p>
      <p><span class="tic d">${ic('trash')}</span><span><b>المهالك:</b> اللي خرب أو انتهى تاريخه، وخسارتك كل شهر.</span></p>
      <p><span class="tic p">${ic('phone')}</span><span><b>أرقام الزبائن:</b> بالصفحة الرئيسية، اسحب الأزرار تحت البحث واكبس "بدون رقم".</span></p>
      <p><span class="tic p">${ic('chat')}</span><span><b>ملخص اليوم:</b> بتبعته واتساب من الصندوق.</span></p>
      <p><span class="tic p">${ic('lock')}</span><span><b>قفل تلقائي:</b> بتشغّله من الإعدادات.</span></p></div>
      <button class="btn primary block" id="nw-go">${ic('truck')} وديني على التجار</button><button class="btn block" data-close style="margin-top:8px">بعدين</button>`, (m) => {
      m.querySelector('[data-close]').onclick = closeModal;
      m.querySelector('#nw-go').onclick = () => { closeModal(); go('shop', { tab: 'suppliers' }); };
    });
  }

  // ---------- global clicks ----------
  document.addEventListener('click', (e) => {
    const row = e.target.closest('.row[data-cust]');
    if (row && $app.contains(row)) return go('customer', { id: row.dataset.cust });
    const a = e.target.closest('[data-act]'); if (!a) return;
    const v = currentView || {};
    const c = S.customers.get(a.dataset.id || v.id);
    switch (a.dataset.act) {
      case 'back': history.back(); break;
      case 'reports': go('reports', { tab: 'debtors' }); break;
      case 'settings': go('settings'); break;
      case 'sync': case 'syncnow': syncNow().then(() => { if (v.name === 'settings') renderSettings(); toast(S.sync.state === 'ok' ? 'تمت المزامنة' : S.sync.state === 'offline' ? 'ما في نت، الدفتر محفوظ على الجوال' : 'ما زبطت المزامنة، رح نجرب كمان شوي'); }); break;
      case 'newcust': customerForm(); break;
      case 'voice': voiceModal(v.name === 'customer' && c ? c.id : null); break;
      case 'editcust': customerForm(Object.assign({}, c)); break;
      case 'adddebt': txnForm(c.id, 'debt'); break;
      case 'addpay': txnForm(c.id, 'payment'); break;
      case 'payall': txnForm(c.id, 'payment', String(balanceOf(c.id))); break;
      case 'opening': txnForm(c.id, 'opening'); break;
      case 'adjust': txnForm(c.id, 'adjust'); break;
      case 'statement': statementModal(c); break;
      case 'remind': markContact(c.id, 'whatsapp'); openWhatsApp(c.phone, reminderText(c)); break;
      case 'promise': promiseForm(c.id); break;
      case 'home': homeSearch = ''; go('home'); break;
      case 'collect': go('collect'); break;
      case 'shop': go('shop', { tab: a.dataset.tab || 'needs' }); break;
      case 'csv': exportCsv(); break;
      case 'lock': bioAsked = true; /* locked by hand: wait for a tap */ currentView = { name: 'home' }; history.replaceState(currentView, ''); lockNow(); break;
    }
  });

  // ---------- start ----------
  window.addEventListener('online', () => scheduleSync(300));
  window.addEventListener('offline', () => setSync('offline'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkIdle(); scheduleSync(300); } });
  // Only a real touch counts as use. It must not reset the clock before the idle check has run.
  ['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => { checkIdle(); if (S.role) lastTouch = Date.now(); }, true));
  setInterval(() => { if (!document.hidden) checkIdle(); }, 10000);
  setInterval(() => { if (!document.hidden) syncNow(); }, 30000);

  (async function start() {
    try { await DB.open(); await XDB.open(); await loadAll(); }
    catch (e) { $app.innerHTML = '<div class="boot">المتصفح ما بيسمح بالتخزين. جرّب Chrome.</div>'; return; }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    bioCheck();
    currentView = { name: 'home' }; history.replaceState(currentView, '');
    render();
    if (S.shop) scheduleSync(500);
  })();

  // exposed for automated checks only
  window.__nono = { S, derived, agingOf, balanceOf, waNumber, parseAmount, normName, promiseOf, trustOf, collectList, cashDay, statementCanvas, supplierBal, suppliersDue, daySummary };
})();
