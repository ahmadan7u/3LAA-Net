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
    const mc = document.querySelector('meta[name="theme-color"]'); if (mc) mc.content = dark ? '#0b3b37' : '#0f766e';
  }
  applyTheme();
  if (darkMq.addEventListener) darkMq.addEventListener('change', applyTheme);
  const $app = document.getElementById('app');
  const $modal = document.getElementById('modal-root');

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
    return score >= 75 ? { cls: 'good', label: '⭐ دفّيع ممتاز', why: why.join('، ') } : score >= 45 ? { cls: 'mid', label: '👍 دفعه مقبول', why: why.join('، ') } : { cls: 'bad', label: '⚠️ انتبه قبل ما تديّنه', why: why.join('، ') };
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
    const expected = open + sum('sale') + collected - sum('out');
    const counted = last('count') ? cents(last('count').data.amount) : null;
    return { rows, open, sales: sum('sale'), out: sum('out'), collected, expected, counted, diff: counted == null ? null : counted - expected };
  }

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
  function go(view, params) { currentView = Object.assign({ name: view }, params || {}); history.pushState(currentView, ''); render(); }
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
    if (v.name === 'shop') return renderShop(v.tab || 'needs');
    return renderHome();
  }

  function topbar(title, back) {
    const st = S.sync.state;
    const pending = pendingCount();
    const dotCls = st === 'ok' || st === 'busy' ? '' : st === 'error' ? 'err' : 'off';
    const label = st === 'busy' ? 'مزامنة…' : st === 'offline' ? 'بدون نت' : st === 'error' ? 'خطأ بالمزامنة' : pending ? 'بانتظار الرفع' : 'محفوظ';
    return `<header class="topbar">
      ${back ? '<button class="iconbtn" data-act="back">→</button>' : ''}
      <h1>${esc(title)}</h1>
      <span class="sync" id="syncbadge" data-act="sync"><span class="dot ${dotCls}"></span>${label}${pending ? ` (${pending})` : ''}</span>
      ${back ? '' : '<button class="iconbtn" data-act="settings" aria-label="الإعدادات">⚙</button>'}
    </header>`;
  }
  function paintSync() {
    const el = document.getElementById('syncbadge'); if (!el) return;
    const tmp = document.createElement('div'); tmp.innerHTML = topbar('', false);
    el.replaceWith(tmp.querySelector('#syncbadge'));
  }

  function navbar(on) {
    const due = collectList().now.length;
    const b = (act, icon, label, n) => `<button data-act="${act}" class="${on === act ? 'on' : ''}"><span class="ni">${icon}${n ? `<i>${n}</i>` : ''}</span>${label}</button>`;
    return `<nav class="nav">${b('home', '📒', 'الدفتر')}${b('collect', '🔔', 'المطالبة', due)}
      <button class="navmic" data-act="voice" aria-label="المساعد الصوتي">🎤</button>
      ${b('shop', '🏪', 'المحل')}${b('reports', '📊', 'تقارير')}</nav>`;
  }

  // --- first run: create a shop or link this phone to one
  function renderSetup(tab) {
    const join = parseJoinHash();
    tab = tab || (join ? 'join' : 'new');
    $app.innerHTML = `<header class="topbar"><h1>دفتر نونو ماركت</h1></header>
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

  // --- PIN lock
  function renderLock() {
    let entered = '';
    const st = settings();
    $app.innerHTML = `<div class="pinwrap">
      <h2>${esc(S.shop.name)}</h2><div class="hint">${esc(S.device.userName)}، أدخل رمزك</div>
      <div class="pindots" id="dots"></div><div class="error" id="pin-err"></div>
      <div class="pinpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-n="${n}">${n}</button>`).join('')}
        <button data-n="del">⌫</button><button data-n="0">0</button><button data-n="ok">✓</button></div></div>`;
    const dots = () => { document.getElementById('dots').innerHTML = Array.from({ length: Math.max(4, entered.length) }, (_, i) => `<span class="${i < entered.length ? 'f' : ''}"></span>`).join(''); };
    dots();
    // silent=true while typing: unlock as soon as the digits match, without complaining about a partial PIN
    const tryPin = async (silent) => {
      const attempt = entered;
      const h = await sha256('nono:' + attempt);
      if (attempt !== entered) return;
      if (!st.managerPin || h === st.managerPin) S.role = 'manager';
      else if (st.employeePin && h === st.employeePin) S.role = 'employee';
      else { if (!silent || entered.length >= 6) { document.getElementById('pin-err').textContent = 'الرمز غلط'; entered = ''; dots(); } return; }
      currentView = currentView || { name: 'home' }; history.replaceState(currentView, ''); render(); whatsNew();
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
    <main>
      <div class="stats">
        <div class="stat big"><div class="label">مجموع الديون على الناس (${debtors} زبون)</div><div class="value">${money(fromCents(marketDebt))}</div></div>
        <div class="stat"><div class="label">دين جديد اليوم</div><div class="value owe">${money(fromCents(todayDebt))}</div></div>
        <div class="stat"><div class="label">تحصيل اليوم</div><div class="value credit">${money(fromCents(todayPay))}</div></div>
        ${creditTotal ? `<div class="stat big" style="background:var(--card);color:inherit"><div class="label" style="color:var(--muted)">رصيد للزبائن عندك (دافعين مقدّم)</div><div class="value credit" style="font-size:22px">${money(fromCents(creditTotal))}</div></div>` : ''}
      </div>
      ${homeAlerts()}
      <input class="search" id="q" type="search" placeholder="ابحث باسم الزبون أو رقم الجوال…" value="${esc(homeSearch)}">
      <div class="chips">
        ${[['owe', 'عليهم دين'], ['all', 'الكل'], ['over', 'فوق الحد'], ['late', 'متأخرين'], ['credit', 'إلهم رصيد'], ['archived', 'مؤرشف']]
          .map(([k, l]) => `<button class="chip ${homeFilter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}
      </div>
      <div class="list" id="clist"></div>
      <div style="height:150px"></div>
    </main>
    <button class="fab up" data-act="newcust">+ زبون</button>${navbar('home')}`;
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
      if (homeFilter === 'over') return b > limitOf(c);
      if (homeFilter === 'late') return b > 0 && lateDays(c.id) >= st.reminderDays;
      return true;
    });
    rows.sort((a, b) => (q ? normName(a.name).localeCompare(normName(b.name), 'ar') : (d.bal.get(b.id) || 0) - (d.bal.get(a.id) || 0)));
    const el = document.getElementById('clist');
    if (!rows.length) {
      el.innerHTML = `<div class="empty">${S.customers.size ? 'ما في زبائن هون' : 'لسا ما في زبائن. اضغط "+ زبون" لتضيف أول زبون.'}</div>`;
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
      </div>`;
    }).join('');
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
    <main>
      <div class="card balance">
        <div class="label">${b < 0 ? 'إله رصيد عندك' : 'الرصيد عليه'}</div>
        <div class="value ${b > 0 ? 'owe' : b < 0 ? 'credit' : 'zero'}">${money(Math.abs(b))}</div>
        <div class="hint" style="margin:0">الحد: ${money(lim)}${c.phone ? ` · <span class="num">${esc(c.phone)}</span>` : ' · بدون رقم'}${c.status === 'blocked' ? ' · <b class="owe">موقوف عن الدين</b>' : ''}</div>
        <div class="limitbar"><div class="${b > lim ? 'over' : ''}" style="width:${pct}%"></div></div>
        ${trustHtml(id)}
      </div>
      ${promiseCard(c)}
      <div class="actions">
        <button class="btn debt" data-act="adddebt">+ دين</button>
        <button class="btn pay" data-act="addpay">دفعة</button>
      </div>
      <div class="actions four">
        <button class="btn" data-act="payall" ${b > 0 ? '' : 'disabled'}>سدّد الكل</button>
        <button class="btn" data-act="promise" ${b > 0 ? '' : 'disabled'}>موعد دفع</button>
        <button class="btn" data-act="remind">تذكير واتس</button>
        <button class="btn" data-act="statement">كشف حساب</button>
      </div>
      ${c.notes ? `<div class="card hint" style="margin:0 0 12px">${esc(c.notes)}</div>` : ''}
      <div class="sectiontitle">الحركات (${list.filter((t) => !t.voided).length})</div>
      <div class="list">${list.length ? list.slice().reverse().map((t) => `
        <div class="txn ${t.voided ? 'voided' : ''}" data-txn="${t.id}">
          <div class="main"><div class="kind">${KIND[t.kind].label}${t.voided ? ' <span class="badge">ملغاة</span>' : ''}</div>
            <div class="meta">${fmtDate(t.occurred_at)}${t.recorded_by ? ' · ' + esc(t.recorded_by) : ''}${t.note ? ' · ' + esc(t.note) : ''}</div></div>
          <div><div class="amt ${KIND[t.kind].sign > 0 ? 'owe' : 'credit'}">${money(t.amount, KIND[t.kind].sign > 0 ? '+' : '−')}</div>
            <div class="run">الرصيد ${money(fromCents(runMap.get(t.id)))}</div></div>
        </div>`).join('') : '<div class="empty">ما في حركات لسا</div>'}</div>
      <div class="actions" style="margin-top:14px">
        <button class="btn" data-act="opening">رصيد افتتاحي</button>
        ${isMgr ? '<button class="btn" data-act="editcust">تعديل الزبون</button>' : ''}
      </div>
      ${isMgr ? '<button class="btn block" data-act="adjust" style="margin-bottom:12px">خصم / شطب دين</button>' : ''}
      <div style="height:70px"></div>
    </main>
    <button class="fab mic" data-act="voice" aria-label="المساعد الصوتي">🎤</button>`;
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

  function customerForm(c) {
    const isNew = !c;
    c = c || { id: uuid(), name: '', nickname: '', phone: '', credit_limit: null, notes: '', status: 'active', created_at: nowIso(), created_by: S.device.userName };
    openModal(`<h2>${isNew ? 'زبون جديد' : 'تعديل الزبون'}</h2>
      <label class="field"><span>الاسم</span><input class="input" id="c-name" value="${esc(c.name)}" autocomplete="off"></label>
      <div id="c-dup"></div>
      <label class="field"><span>لقب أو تمييز (اختياري)</span><input class="input" id="c-nick" value="${esc(c.nickname || '')}" placeholder="مثلاً: عامل المحل، البناية الزرقا"></label>
      <label class="field"><span>رقم الجوال (اختياري، للواتساب)</span><input class="input" id="c-phone" inputmode="tel" dir="ltr" value="${esc(c.phone || '')}" placeholder="059xxxxxxx"></label>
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
      nameEl.oninput = checkDup; checkDup();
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
        c.phone = m.querySelector('#c-phone').value.replace(/[^\d+]/g, '') || null;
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
      <button class="btn primary block" id="st-img" style="margin-top:10px">🖼 شارك الكشف كصورة مرتبة</button>`, (m) => {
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
      <button class="btn block" data-act="csv" style="margin-top:12px">تصدير Excel (CSV)</button><div style="height:90px"></div></main>${navbar('reports')}`;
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
        <button class="btn block" data-act="syncnow" style="margin-top:10px">مزامنة هلأ</button>
      </div>
      <div class="sectiontitle">شكل التطبيق (على هاد الجوال)</div>
      <div class="card"><div class="seg" id="theme">${[['light', '☀️ فاتح'], ['dark', '🌙 ليلي'], ['auto', 'حسب الجوال']].map(([k, l]) => `<button data-th="${k}" class="${themePref() === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      ${isMgr ? `
      <div class="sectiontitle">ربط جوال تاني</div>
      <div class="card">
        <div class="hint" style="margin:0 0 8px">ابعت هاد الرابط للجوال التاني وافتحه هناك. أي حدا معه الرابط بيقدر يفتح الدفتر، فلا تبعته لحدا غريب.</div>
        <div class="code">${esc(link)}</div>
        <div class="row2" style="margin-top:10px"><button class="btn" id="l-copy">نسخ</button><button class="btn pay" id="l-wa">بعت على واتساب</button></div>
      </div>
      <div class="sectiontitle">إعدادات الدفتر</div>
      <div class="card">
        <label class="field"><span>اسم المحل</span><input class="input" id="st-name" value="${esc(S.shop.name)}"></label>
        <label class="field"><span>حد الدين الافتراضي (${CUR})</span><input class="input" id="st-limit" inputmode="decimal" dir="ltr" value="${esc(st.defaultLimit)}"></label>
        <label class="field"><span>الزبون "متأخر" إذا ما دفع من (يوم)</span><input class="input" id="st-days" inputmode="numeric" dir="ltr" value="${esc(st.reminderDays)}"></label>
        <label class="field"><span>رسالة التذكير</span><textarea class="input" id="st-text" rows="3">${esc(st.reminderText)}</textarea></label>
        <div class="hint">{الاسم} و{المحل} و{الرصيد} بيتبدّلوا لحالهم.</div>
        <button class="btn primary block" id="st-save">حفظ</button>
      </div>
      <div class="sectiontitle">الرموز</div>
      <div class="card">
        <label class="field"><span>رمز مدير جديد</span><input class="input" id="pin-m" inputmode="numeric" type="password" maxlength="6"></label>
        <label class="field"><span>رمز الموظف (بيسجل دين ودفعات بس، ما بيلغي ولا بيعدّل)</span><input class="input" id="pin-e" inputmode="numeric" type="password" maxlength="6" placeholder="${st.employeePin ? 'موجود، اكتب جديد لتغييره' : 'غير موجود'}"></label>
        <div class="error" id="pin-err"></div>
        <div class="row2"><button class="btn primary" id="pin-save">حفظ الرموز</button>${st.employeePin ? '<button class="btn danger" id="pin-rm">شيل رمز الموظف</button>' : ''}</div>
      </div>
      <div class="sectiontitle">نسخة احتياطية</div>
      <div class="card">
        <div class="hint" style="margin:0 0 10px">الدفتر بينحفظ أونلاين لحاله كل ما يكون في نت. هون بتقدر تنزّل نسخة على الجوال كمان.</div>
        <div class="row2"><button class="btn" id="b-export">تنزيل نسخة</button><button class="btn" id="b-import">استرجاع من ملف</button></div>
        <input type="file" id="b-file" accept=".json,application/json" hidden>
      </div>` : ''}
      <button class="btn block" data-act="lock" style="margin-top:12px">قفل التطبيق</button>
      ${isMgr ? '<button class="btn danger block" id="unlink" style="margin-top:10px">فصل هاد الجوال عن الدفتر</button>' : ''}
      <div class="hint" style="text-align:center;margin-top:16px">دفتر نونو ماركت · نسخة 2</div>
    </main>`;
    $app.querySelectorAll('[data-th]').forEach((b) => b.onclick = () => { try { localStorage.setItem('nono-theme', b.dataset.th); } catch (e) { /* private mode */ } applyTheme(); renderSettings(); });
    if (!isMgr) return;
    document.getElementById('l-copy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(link); toast('انتسخ الرابط'); };
    document.getElementById('l-wa').onclick = () => openWhatsApp('', `رابط دفتر ${S.shop.name}:\n${link}`);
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
      await saveSettings(patch); toast('انحفظت الرموز'); renderSettings();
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
      <p>لتضيف جوال تاني: من ⚙ الإعدادات، ابعت "رابط الربط" للجوال التاني.</p>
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
      ${SR ? '<button class="micbtn" id="v-mic" aria-label="احكي">🎤</button>' : '<div class="warn">المتصفح هاد ما بيدعم التعرّف على الصوت. اضغط على الخانة تحت واستعمل زر المايك 🎤 بكيبورد الجوال.</div>'}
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
            'no-speech': 'ما سمعت شي. اضغط 🎤 وجرّب كمان مرة.',
            'audio-capture': 'ما في مايك شغّال.'
          }[e.error] || 'ما زبط، اضغط 🎤 وجرّب كمان مرة.';
        };
        r.onend = () => {
          $mic.classList.remove('on');
          if (rec !== r) return;
          rec = null;
          if (finalTexts) understand(finalTexts);
          else if (!/[^\s]/.test($st.textContent) || $st.textContent.startsWith('عم بسمعك')) $st.textContent = 'اضغط 🎤 واحكي';
        };
        try { r.start(); } catch (e) { $st.textContent = 'اضغط 🎤 واحكي'; }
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
      <div class="row2"><button class="btn" id="v-again">🎤 من جديد</button><button class="btn" id="v-save">تأكيد وحفظ</button></div>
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
    const box = (act, tab, icon, big, small) => `<button class="alert" data-act="${act}" data-tab="${tab}"><span>${icon}</span><b>${big}</b><small>${small}</small></button>`;
    const out = [];
    if (due.length) out.push(box('collect', '', '🔔', `${due.length} للمطالبة`, `${fmt(due.reduce((s, r) => s + r.b, 0))} ${CUR}`));
    if (exp.length) out.push(box('shop', 'expiry', '⏳', `${exp.length} قرب يخلص`, 'تاريخ الصلاحية'));
    if (needs.length) out.push(box('shop', 'needs', '🛒', `${needs.length} نواقص`, 'لازم تنجاب'));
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
      box.innerHTML = items.map((x) => `<button type="button" class="chip ${cart.has(x.id) ? 'on' : ''}" data-i="${x.id}">${esc(x.data.name)} <span class="num">${fmt(x.data.price)}</span>${cart.has(x.id) ? ` ×${cart.get(x.id)}` : ''}</button>`).join('')
        + (cart.size ? '<button type="button" class="chip" data-clear>✕ مسح</button>' : '')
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
    return `<div class="card promise ${late ? 'late' : ''}"><div><b>${late ? '⏰ فات موعد الدفع' : '🤝 موعد الدفع'}: ${whenText(p.data.date)}</b>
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
    const reason = (r) => r.p ? (r.p.data.date < todayKey() ? `⏰ وعد يدفع ${whenText(r.p.data.date)}` : r.p.data.date === todayKey() ? '🤝 موعده اليوم' : `🤝 موعده ${whenText(r.p.data.date)}`) + (r.p.data.amount ? ` (${fmt(r.p.data.amount)} ${CUR})` : '') : `ما دفع من ${r.late} يوم`;
    const item = (r, mode) => { const k = d.contact.get(r.c.id);
      return `<div class="citem"><div class="row" data-cust="${r.c.id}">${avatar(r.c)}<div class="main"><div class="title">${esc(r.c.name)}</div>
        <div class="sub">${reason(r)}${k ? ` · آخر تذكير ${whenText(dayKey(k.data.at))}` : ''}</div></div><div class="amt owe">${money(r.b)}</div></div>
        ${mode === 'later' ? '' : `<div class="cbtns"><button data-act="addpay" data-id="${r.c.id}">💵 دفع</button><button data-act="promise" data-id="${r.c.id}">🤝 موعد</button>
        ${r.c.phone ? `<button data-act="remind" data-id="${r.c.id}">💬 واتساب</button>` : ''}${mode === 'now' ? `<button data-spoke="${r.c.id}">✓ حكيت معه</button>` : ''}</div>`}</div>`; };
    const sec = (t, rows, mode) => rows.length ? `<div class="sectiontitle">${t} (${rows.length})</div><div class="list">${rows.slice(0, 100).map((r) => item(r, mode)).join('')}</div>` : '';
    $app.innerHTML = `${topbar('مين أطالب اليوم؟')}<main>
      <div class="stat big" style="margin-bottom:12px"><div class="label">${now.length ? `${now.length} زبون لازم تحكي معهم` : 'خلصت، ما في حدا تطالبه هلأ 👌'}</div><div class="value">${money(now.reduce((s, r) => s + r.b, 0))}</div></div>
      ${sec('اليوم', now, 'now')}${sec('حكيت معهم اليوم', done, 'done')}${sec('مواعيد جاية', later, 'later')}
      <div class="hint" style="margin:14px 4px">بيطلع هون كل زبون إجا موعد دفعه، أو ما دفع من ${settings().reminderDays} يوم. بتقدر تغيّر عدد الأيام من الإعدادات.</div>
      <div style="height:100px"></div></main>${navbar('collect')}`;
    $app.querySelectorAll('[data-spoke]').forEach((b) => b.onclick = async () => { await markContact(b.dataset.spoke, 'spoke'); render(); });
  }

  // --- the shop: missing goods, expiry dates, quick items, cash drawer
  let cashDayKey = null;
  function renderShop(tab) {
    currentView = { name: 'shop', tab, live: true };
    const isMgr = S.role === 'manager';
    let body = '';
    if (tab === 'needs') {
      const rows = extrasOf('need').sort((a, b) => (a.data.done ? 1 : 0) - (b.data.done ? 1 : 0) || (a.data.created_at < b.data.created_at ? 1 : -1));
      body = `<form class="addrow" id="f-need"><input class="input" id="n-name" placeholder="شو ناقص؟ مثلاً: حليب" autocomplete="off"><input class="input qty" id="n-qty" placeholder="الكمية" autocomplete="off"><button class="btn primary">+</button></form>
        <div class="list">${rows.length ? rows.map((x) => `<div class="txn ${x.data.done ? 'gone' : ''}"><button class="check" data-done="${x.id}" aria-label="انجاب">${x.data.done ? '✓' : ''}</button><div class="main"><div class="kind">${esc(x.data.name)}</div>${x.data.qty ? `<div class="meta">${esc(x.data.qty)}</div>` : ''}</div><button class="x" data-del="${x.id}" aria-label="حذف">✕</button></div>`).join('')
          : '<div class="empty">ما في نواقص. اكتب فوق، أو احكي للمساعد 🎤: "ناقص حليب وسكر"</div>'}</div>
        ${rows.length ? `<div class="actions" style="margin-top:12px"><button class="btn pay" id="n-wa">ابعت القائمة واتساب</button><button class="btn" id="n-clear">شيل اللي انجاب</button></div>` : ''}`;
    } else if (tab === 'expiry') {
      const rows = extrasOf('expiry').sort((a, b) => a.data.date.localeCompare(b.data.date));
      body = `<form class="card" id="f-exp"><label class="field"><span>الصنف</span><input class="input" id="e-name" placeholder="مثلاً: لبن 1 كيلو" autocomplete="off"></label>
        <label class="field"><span>تاريخ الانتهاء</span><input class="input" type="date" id="e-date"></label><button class="btn primary block">ضيف</button></form>
        <div class="list">${rows.length ? rows.map((x) => { const n = dayDiff(x.data.date);
          return `<div class="txn"><div class="main"><div class="kind">${esc(x.data.name)}</div><div class="meta"><span class="num">${x.data.date}</span></div></div><span class="badge ${n < 0 ? '' : n <= 7 ? 'soon' : 'gray'}">${n < 0 ? `منتهي ${whenText(x.data.date)}` : n === 0 ? 'بينتهي اليوم' : `باقي ${n} يوم`}</span><button class="x" data-del="${x.id}" aria-label="حذف">✕</button></div>`; }).join('')
          : '<div class="empty">سجّل الأصناف اللي إلها تاريخ، والتطبيق بينبهك قبل أسبوع.</div>'}</div>`;
    } else if (tab === 'items') {
      const rows = extrasOf('item').sort((a, b) => a.data.name.localeCompare(b.data.name, 'ar'));
      body = `${isMgr ? '<form class="addrow" id="f-item"><input class="input" id="i-name" placeholder="الصنف، مثلاً: ربطة خبز" autocomplete="off"><input class="input qty" id="i-price" inputmode="decimal" placeholder="السعر" autocomplete="off"><button class="btn primary">+</button></form>' : ''}
        <div class="list">${rows.length ? rows.map((x) => `<div class="txn"><div class="main"><div class="kind">${esc(x.data.name)}</div></div><div class="amt">${money(x.data.price)}</div>${isMgr ? `<button class="x" data-del="${x.id}" aria-label="حذف">✕</button>` : ''}</div>`).join('')
          : '<div class="empty">ضيف أكتر الأصناف اللي بينباعوا دين مع أسعارهم. لما تسجّل دين بتكبس على الصنف وبينحسب لحاله.</div>'}</div>
        <div class="hint" style="margin:10px 4px">لتغيير سعر صنف: اكتبه من جديد بنفس الاسم وبالسعر الجديد.</div>`;
    } else {
      const day = cashDayKey || todayKey(), k = cashDay(day);
      const names = { open: 'بداية الدرج', sale: 'بيع كاش', out: 'مصروف', count: 'عدّ الدرج' };
      const line = (l, v, cls, sign) => `<div class="kv"><span>${l}</span><b class="${cls || ''}">${money(fromCents(v), sign)}</b></div>`;
      body = `<input class="input" type="date" id="k-day" max="${todayKey()}" value="${day}" style="margin-bottom:12px">
        <div class="card">${line('بداية الدرج', k.open)}${line('بيع كاش', k.sales, 'credit', '+')}${line('تحصيل ديون (لحاله من الدفتر)', k.collected, 'credit', '+')}${line('مصاريف', k.out, 'owe', '−')}
          <div class="kv total"><span>المفروض بالدرج</span><b>${money(fromCents(k.expected))}</b></div>
          ${k.counted == null ? '' : `${line('اللي عدّيته', k.counted)}<div class="kv"><span>الفرق</span><b class="${k.diff < 0 ? 'owe' : 'credit'}">${k.diff === 0 ? 'مزبوط 👌' : `${k.diff < 0 ? 'ناقص' : 'زايد'} ${money(fromCents(Math.abs(k.diff)))}`}</b></div>`}</div>
        <div class="actions four">${[['open', 'بداية الدرج'], ['sale', '+ بيع كاش'], ['out', '− مصروف'], ['count', 'عدّ وسكّر']].map(([d, l]) => `<button class="btn" data-cash="${d}">${l}</button>`).join('')}</div>
        <div class="list">${k.rows.length ? k.rows.map((x) => `<div class="txn"><div class="main"><div class="kind">${names[x.data.dir] || ''}${x.data.note ? ' · ' + esc(x.data.note) : ''}</div><div class="meta">${fmtDate(x.data.created_at).slice(11)} · ${esc(x.data.by || '')}</div></div><div class="amt ${x.data.dir === 'out' ? 'owe' : ''}">${money(x.data.amount)}</div>${isMgr ? `<button class="x" data-del="${x.id}" aria-label="حذف">✕</button>` : ''}</div>`).join('') : '<div class="empty">ما في حركات صندوق بهاليوم</div>'}</div>`;
    }
    $app.innerHTML = `${topbar('المحل')}<main>
      <div class="tabs">${[['needs', 'النواقص'], ['expiry', 'الصلاحيات'], ['cash', 'الصندوق'], ['items', 'الأصناف']].map(([k, l]) => `<button data-st="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${body}<div style="height:100px"></div></main>${navbar('shop')}`;
    const el = (id) => document.getElementById(id);
    const again = (focus) => { renderShop(tab); if (focus) el(focus).focus(); };
    $app.querySelectorAll('[data-st]').forEach((b) => b.onclick = () => { renderShop(b.dataset.st); history.replaceState(currentView, ''); });
    $app.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      const x = S.extras.get(b.dataset.del); await dropExtra(x); again();
      toast('انحذف', 5000, { label: 'تراجع', run: async () => { await putExtra(Object.assign({}, x, { updated_at: nowIso() })); render(); } });
    });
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
    if (el('n-wa')) el('n-wa').onclick = () => { const left = extrasOf('need').filter((x) => !x.data.done); if (!left.length) return toast('كل شي انجاب');
      openWhatsApp('', `نواقص ${S.shop.name}:\n${left.map((x) => `- ${x.data.name}${x.data.qty ? ` (${x.data.qty})` : ''}`).join('\n')}`); };
    if (el('n-clear')) el('n-clear').onclick = async () => { for (const x of extrasOf('need').filter((y) => y.data.done)) await dropExtra(x); again(); };
    if (el('k-day')) el('k-day').onchange = () => { cashDayKey = el('k-day').value === todayKey() ? null : el('k-day').value || null; el('k-day').blur(); again(); };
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
    const x = cv.getContext('2d'), font = (n, w) => { x.font = `${w || 400} ${n}px "Segoe UI", Tahoma, "Noto Sans Arabic", system-ui, sans-serif`; };
    const text = (s, px, py, color, align, dir, max) => { x.fillStyle = color; x.textAlign = align; x.direction = dir || 'rtl';
      s = String(s); if (max && x.measureText(s).width > max) { while (s.length > 1 && x.measureText(s + '…').width > max) s = s.slice(0, -1); s += '…'; } x.fillText(s, px, py); };
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#0f766e'; x.fillRect(0, 0, W, 170);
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
      <div class="row2" style="margin-top:12px"><button class="btn" data-close>إغلاق</button><button class="btn primary" id="a-again">🎤 سؤال تاني</button></div>`, (m) => {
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
    try { if (localStorage.getItem('nono-news') === '2') return; localStorage.setItem('nono-news', '2'); } catch (e) { return; }
    if ($modal.firstChild) return;
    openModal(`<h2>شو الجديد بالدفتر؟</h2><div class="card news">
      <p>🔔 <b>المطالبة:</b> مين لازم تطالبه اليوم، ومواعيد الدفع اللي وعدوك فيها.</p>
      <p>🏪 <b>المحل:</b> النواقص، تواريخ الصلاحية، صندوق اليوم، والأصناف السريعة.</p>
      <p>🖼 <b>كشف حساب كصورة</b> مرتبة بتبعتها للزبون.</p>
      <p>🎤 <b>المساعد</b> صار يجاوبك: "قديش على أبو أحمد؟" وبيضيف نواقص: "ناقص حليب وسكر".</p>
      <p>🌙 <b>وضع ليلي</b> من الإعدادات.</p></div><button class="btn primary block" data-close>يلا</button>`, (m) => { m.querySelector('[data-close]').onclick = closeModal; });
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
      case 'lock': S.role = null; currentView = { name: 'home' }; history.replaceState(currentView, ''); render(); break;
    }
  });

  // ---------- start ----------
  window.addEventListener('online', () => scheduleSync(300));
  window.addEventListener('offline', () => setSync('offline'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleSync(300); });
  setInterval(() => { if (!document.hidden) syncNow(); }, 30000);

  (async function start() {
    try { await DB.open(); await XDB.open(); await loadAll(); }
    catch (e) { $app.innerHTML = '<div class="boot">المتصفح ما بيسمح بالتخزين. جرّب Chrome.</div>'; return; }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    currentView = { name: 'home' }; history.replaceState(currentView, '');
    render();
    if (S.shop) scheduleSync(500);
  })();

  // exposed for automated checks only
  window.__nono = { S, derived, agingOf, balanceOf, waNumber, parseAmount, normName, promiseOf, trustOf, collectList, cashDay, statementCanvas };
})();
