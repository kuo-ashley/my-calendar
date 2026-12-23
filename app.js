(() => {
'use strict';

/* ═════════ 設定 ═════════ */
const CFG = window.CAL_CONFIG || {};
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DONE = '✓ ';
const NOTE = '📌 ';                  // 公告 = 標題前加 📌（Google 日曆、AI 都看得到）
const sumOf = (ev, title = ev.title) => (ev.note ? NOTE : ev.done ? DONE : '') + title;                  // 完成 = 標題前加 ✓（Google 日曆、AI 都看得到）
const LS = {
  hidden: 'mycal-hidden', def: 'mycal-default', token: 'mycal-token',
  notify: 'mycal-notify', sent: 'mycal-sent', demo: 'mycal-demo-v1',
};
// Google 日曆的 11 種事件顏色（colorId → 色碼）
const GCOLORS = {
  1: '#7986cb', 2: '#33b679', 3: '#8e24aa', 4: '#e67c73', 5: '#f6bf26', 6: '#f4511e',
  7: '#039be5', 8: '#616161', 9: '#3f51b5', 10: '#0b8043', 11: '#d50000',
};
// 任務狀態 = Google 事件顏色
const STATUSES = [
  { id: null, label: '預設' },
  { id: '7', label: '工作' },
  { id: '2', label: '私人' },
  { id: '5', label: '進行中' },
  { id: '6', label: '重要' },
  { id: '11', label: '緊急' },
  { id: '3', label: '等回覆' },
  { id: '8', label: '暫緩' },
];
const REPEATS = [
  { v: '', label: '不重複' },
  { v: 'DAILY', label: '每天' },
  { v: 'WEEKDAYS', label: '每個工作日（週一到週五）' },
  { v: 'WEEKLY', label: '每週（同一個星期幾）' },
  { v: 'MONTHLY', label: '每月（同一天）' },
  { v: 'YEARLY', label: '每年' },
];
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const WD = ['日', '一', '二', '三', '四', '五', '六'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON3 = MONTHS.map(m => m.slice(0, 3));
const WDE = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const THEMES = [
  { id: 'd', name: '霧藍墨藍', sw: ['#eef1f5', '#dce6f2', '#2f4a6b', '#1f2a3a'] },
  { id: 'b', name: '灰紫深梅', sw: ['#efecf1', '#e8ddeb', '#7a4e7e', '#2a2230'] },
  { id: 'c', name: '燕麥鼠尾草', sw: ['#f3efe8', '#e3eadf', '#5f8069', '#2e2b26'] },
  { id: 'a', name: '霧紫杏桃', sw: ['#f4eef6', '#fce3da', '#e0846f', '#2d2442'] },
];

// 把 Google 給的鮮豔顏色收斂成同一個柔和調性（只換顯示，不改 Google 資料）
const softCache = {};
function soften(hex) {
  if (!hex) return hex;
  if (softCache[hex]) return softCache[hex];
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > .5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  const out = s < .08 ? `hsl(${Math.round(h)} 8% 52%)` : `hsl(${Math.round(h)} ${Math.round(Math.min(s, .5) * 100)}% 52%)`;
  return (softCache[hex] = out);
}

/* ═════════ 小工具 ═════════ */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const compact = d => ymd(d).replace(/-/g, '');
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dayDiff = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 864e5);
const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const md = d => `${d.getMonth() + 1}/${d.getDate()}`;
const withTime = (d, t) => { const [h, m] = t.split(':').map(Number); const x = startOfDay(d); x.setHours(h, m || 0); return x; };
const statusOf = id => STATUSES.find(s => s.id === (id || null)) || { id, label: '自訂色' };

function lastDay(ev) {
  const s = startOfDay(ev.start);
  let e;
  if (ev.allDay) e = addDays(startOfDay(ev.end), -1);
  else {
    e = startOfDay(ev.end);
    if (ev.end.getTime() === e.getTime() && ev.end > ev.start) e = addDays(e, -1);
  }
  return e < s ? s : e;
}

function fromGoogle(g, calendarId) {
  const allDay = !!g.start.date;
  const start = allDay ? parseYmd(g.start.date) : new Date(g.start.dateTime);
  const end = allDay ? parseYmd(g.end.date) : new Date(g.end.dateTime);
  let title = g.summary || '（無標題）';
  let done = false, note = false;
  if (/^📌\s?/.test(title)) { note = true; title = title.replace(/^📌\s?/, ''); }      // 公告：只是提醒，不用打勾
  else if (/^✓\s?/.test(title)) { done = true; title = title.replace(/^✓\s?/, ''); }
  return {
    note,
    key: calendarId + '|' + g.id, id: g.id, calendarId,
    recurringEventId: g.recurringEventId || null,
    title, done, allDay, start, end, colorId: g.colorId || null,
    link: g.htmlLink || null,
    ord: g.extendedProperties?.private?.ord != null ? +g.extendedProperties.private.ord : null,   // 同一天的手動排序
  };
}
function gTimes(allDay, start, end) {
  return allDay
    ? { start: { date: ymd(start) }, end: { date: ymd(end) } }
    : { start: { dateTime: start.toISOString(), timeZone: TZ }, end: { dateTime: end.toISOString(), timeZone: TZ } };
}

function buildRule(kind, start, until, allDay) {
  let r = 'RRULE:';
  switch (kind) {
    case 'DAILY': r += 'FREQ=DAILY'; break;
    case 'WEEKDAYS': r += 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'; break;
    case 'WEEKLY': r += 'FREQ=WEEKLY;BYDAY=' + BYDAY[start.getDay()]; break;
    case 'MONTHLY': r += 'FREQ=MONTHLY;BYMONTHDAY=' + start.getDate(); break;
    case 'YEARLY': r += 'FREQ=YEARLY'; break;
    default: return null;
  }
  if (until) { const u = parseYmd(until); r += ';UNTIL=' + compact(u) + (allDay ? '' : 'T235959Z'); }
  return r;
}
function parseRule(rec) {
  const line = (rec || []).find(l => l.startsWith('RRULE:'));
  if (!line) return { kind: '', until: '', p: null };
  const p = Object.fromEntries(line.slice(6).split(';').map(kv => kv.split('=')));
  let kind = 'CUSTOM';
  const simple = !p.INTERVAL && !p.COUNT;
  if (simple && p.FREQ === 'DAILY' && !p.BYDAY) kind = 'DAILY';
  else if (simple && p.FREQ === 'WEEKLY' && p.BYDAY === 'MO,TU,WE,TH,FR') kind = 'WEEKDAYS';
  else if (simple && p.FREQ === 'WEEKLY' && (!p.BYDAY || !p.BYDAY.includes(','))) kind = 'WEEKLY';
  else if (simple && p.FREQ === 'MONTHLY' && !p.BYDAY) kind = 'MONTHLY';
  else if (simple && p.FREQ === 'YEARLY') kind = 'YEARLY';
  const until = p.UNTIL ? `${p.UNTIL.slice(0, 4)}-${p.UNTIL.slice(4, 6)}-${p.UNTIL.slice(6, 8)}` : '';
  return { kind, until, p, line };
}
// 重複方式沒改時，保留原本的規則（只更新「重複到」），避免把每週五改成別天
function ruleFor(kind, rule, start, until, allDay) {
  if (rule && rule.line && kind === rule.kind) {
    const parts = rule.line.slice(6).split(';').filter(x => !x.startsWith('UNTIL='));
    if (until) parts.push('UNTIL=' + compact(parseYmd(until)) + (allDay ? '' : 'T235959Z'));
    return 'RRULE:' + parts.join(';');
  }
  return buildRule(kind, start, until, allDay);
}

/* ═════════ 資料層：Google 日曆 ═════════ */
class AuthError extends Error {}
// 所有視窗（Chrome 分頁、Dock App、Today 小視窗）共用同一份憑證：一律拿最新的那份
function sharedToken() {
  try { const t = JSON.parse(localStorage.getItem(LS.token)); return t && t.exp > Date.now() ? t.t : null; } catch { return null; }
}
class GoogleStore {
  constructor() { this.token = null; }
  setToken(t) { this.token = t; }
  async api(path, opts = {}, retried = false) {
    const fresh = sharedToken();
    if (fresh) this.token = fresh;
    const used = this.token;
    const res = await fetch('https://www.googleapis.com/calendar/v3' + path, {
      ...opts,
      headers: { Authorization: 'Bearer ' + used, 'Content-Type': 'application/json' },
    });
    if (res.status === 401) {
      const now = sharedToken();
      if (!retried && now && now !== used) { this.token = now; return this.api(path, opts, true); }   // 別的視窗剛續期 → 用新的再試一次
      const err = new AuthError('expired');
      err.token = used;
      throw err;
    }
    if (!res.ok) {
      let msg = res.status + '';
      try { msg = (await res.json()).error.message; } catch {}
      throw new Error(msg);
    }
    return res.status === 204 ? null : res.json();
  }
  async listCalendars() {
    const r = await this.api('/users/me/calendarList?minAccessRole=reader&maxResults=250');
    return r.items.map(c => ({
      id: c.id, name: c.summaryOverride || c.summary, color: c.backgroundColor,
      writable: c.accessRole === 'owner' || c.accessRole === 'writer', primary: !!c.primary,
    }));
  }
  async listEvents(calIds, min, max, query = '') {
    const all = await Promise.all(calIds.map(async id => {
      const out = [];
      let pageToken = '';
      do {
        const q = new URLSearchParams({
          timeMin: min.toISOString(), timeMax: max.toISOString(),
          singleEvents: 'true', orderBy: 'startTime', maxResults: '2500',
        });
        if (pageToken) q.set('pageToken', pageToken);
        if (query) q.set('q', query);
        const r = await this.api(`/calendars/${encodeURIComponent(id)}/events?${q}`);
        for (const g of r.items || []) if (g.status !== 'cancelled' && g.start) out.push(fromGoogle(g, id));
        pageToken = r.nextPageToken || '';
      } while (pageToken);
      return out;
    }));
    return all.flat();
  }
  get(cal, id) { return this.api(`/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(id)}`); }
  create(cal, body) { return this.api(`/calendars/${encodeURIComponent(cal)}/events`, { method: 'POST', body: JSON.stringify(body) }); }
  patch(cal, id, body) { return this.api(`/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }); }
  remove(cal, id) { return this.api(`/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
}

/* ═════════ 資料層：Apps Script 小幫手（不會過期，不用登入） ═════════ */
class ScriptStore extends GoogleStore {
  constructor(url, key) { super(); this.url = url; this.key = key; }
  async send(payload) {
    let j = null, lastErr = null;
    for (let i = 0; i < 3 && !j; i++) {             // 小幫手偶爾會回應失敗：最多再試兩次
      if (i) await new Promise(r => setTimeout(r, 700 * i));
      try {
        const res = await fetch(this.url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // text/plain 不會觸發跨網域預檢
          body: JSON.stringify({ key: this.key, ...payload }),
        });
        j = await res.json();
      } catch (err) { lastErr = err; }
    }
    if (!j) { console.warn(lastErr); throw new Error('連不到小幫手，檢查網路'); }
    if (j.status === 403 && !Array.isArray(j.body)) throw new Error('通行碼不對，請重新貼上連線碼');
    return j;
  }
  unwrap(j) {
    if (j.status >= 400) throw new Error(j.body?.error?.message || ('錯誤 ' + j.status));
    return j.status === 204 ? null : j.body;
  }
  async api(path, opts = {}) {
    return this.unwrap(await this.send({ path, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : undefined }));
  }
  // 好幾個日曆一次查完（只等一次小幫手啟動）
  async listEvents(calIds, min, max, query = '') {
    const batch = calIds.map(id => {
      const q = new URLSearchParams({ timeMin: min.toISOString(), timeMax: max.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '2500' });
      if (query) q.set('q', query);
      return { path: `/calendars/${encodeURIComponent(id)}/events?${q}`, method: 'GET' };
    });
    const j = await this.send({ batch });
    if (!Array.isArray(j.body)) return super.listEvents(calIds, min, max, query);   // 舊版小幫手：退回一個一個查
    const out = [];
    j.body.forEach((r, i) => {
      if (r.status >= 400) return;                  // 某個日曆讀不到就略過，不影響其他
      for (const g of (r.body && r.body.items) || []) if (g.status !== 'cancelled' && g.start) out.push(fromGoogle(g, calIds[i]));
    });
    return out;
  }
}
const SCRIPT_LS = 'mycal-script';
// 只認 Google Apps Script 的網址：別人傳來的假連結不能把日曆改連到他的伺服器
const okScriptUrl = u => /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(String(u || ''));
function scriptConn() { try { const c = JSON.parse(localStorage.getItem(SCRIPT_LS)); return c && okScriptUrl(c.u) && c.k ? c : null; } catch { return null; } }
// 連線連結：…/my-calendar/#connect=<代碼>，打開一次就記住
function takeConnectLink() {
  const m = location.hash.match(/^#connect=([A-Za-z0-9_-]+)$/);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + location.search);   // 先把代碼從網址拿掉
  let c;
  try { c = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch { c = null; }
  if (!c || !c.k || !okScriptUrl(c.u)) { S.connMsg = '這個連線碼不是你的日曆小幫手，已忽略'; return false; }
  const cur = scriptConn();
  if (cur && cur.u === c.u && cur.k === c.k) return false;              // 一樣的，不用動
  if (cur && !confirm('要換掉目前的日曆連線嗎？\n\n只有在你自己重設過小幫手、拿到新連線碼時才按「確定」。\n如果這個連結是別人傳給你的，請按「取消」。')) {
    S.connMsg = '已保留原本的連線'; return false;
  }
  localStorage.setItem(SCRIPT_LS, JSON.stringify({ u: c.u, k: c.k }));
  return true;
}

/* ═════════ 資料層：示範模式（存在瀏覽器裡，行為模仿 Google） ═════════ */
class DemoStore {
  constructor() {
    try { this.d = JSON.parse(localStorage.getItem(LS.demo)); } catch { this.d = null; }
    if (!this.d) { this.d = this.seed(); this.save(); }
  }
  save() { localStorage.setItem(LS.demo, JSON.stringify(this.d)); }
  uid() { return 'd' + Math.random().toString(36).slice(2, 10); }
  seed() {
    const t = startOfDay(new Date());
    const day = (off, title, cal, x = {}) => ({ id: this.uid(), calendarId: cal, summary: title, start: { date: ymd(addDays(t, off)) }, end: { date: ymd(addDays(t, off + 1)) }, ...x });
    const at = (off, h, title, cal, x = {}) => {
      const s = addDays(t, off); s.setHours(h, 0);
      return { id: this.uid(), calendarId: cal, summary: title, start: { dateTime: s.toISOString() }, end: { dateTime: new Date(+s + 36e5).toISOString() }, ...x };
    };
    return {
      overrides: {},
      events: [
        day(0, '整理月報', 'work', { colorId: '5' }),
        at(0, 14, '週會', 'life'),
        at(0, 10, 'Daily Stand-Up', 'life'),
        at(0, 11, '行銷排程', 'life'),
        at(1, 10, '產品週會', 'life'),
        at(2, 19, '晚餐', 'work'),
        day(0, '✓ 回覆廠商信', 'work'),
        day(1, 'IP 提案初稿', 'work', { colorId: '11' }),
        { ...day(-2, '線上課程', 'life'), end: { date: ymd(addDays(t, 1)) } },
        day(2, '買牛奶', 'work', { colorId: '2' }),
        day(-1, '繳房租', 'life', { colorId: '6' }),
        at(3, 19, '瑜伽課', 'life', { recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=' + BYDAY[addDays(t, 3).getDay()]] }),
        day(-6, '寫週報', 'work', { colorId: '7', recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=FR'] }),
        day(5, '設計素材', 'work', { colorId: '3' }),
        day(-4, '家庭聚餐', 'life', { colorId: '2' }),
        day(4, '示範節日', 'holiday'),
        { ...day(-1, '📌 每週一 10:00 站會、記得帶週報', 'work'), recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'] },
      ],
    };
  }
  async listCalendars() {
    return [
      { id: 'work', name: '工作', color: '#5b7fa6', writable: true, primary: true },
      { id: 'life', name: 'me@company.com', color: '#8e6fc0', writable: true, primary: false },
      { id: 'holiday', name: '節日', color: '#2e8b57', writable: false, primary: false },
    ];
  }
  async listEvents(calIds, min, max, query = '') {
    const all = await this.listAll(calIds, min, max);
    return query ? all.filter(e => e.title.toLowerCase().includes(query.toLowerCase())) : all;
  }
  async listAll(calIds, min, max) {
    const out = [];
    for (const g of this.d.events) {
      if (!calIds.includes(g.calendarId)) continue;
      if (!g.recurrence || !g.recurrence.length) {
        const e = fromGoogle(g, g.calendarId);
        if (e.end > min && e.start < max) out.push(e);
        continue;
      }
      const { p } = parseRule(g.recurrence);
      if (!p) continue;
      const base = fromGoogle(g, g.calendarId);
      const durMs = base.end - base.start;
      const durDays = dayDiff(base.start, base.end);
      const until = p.UNTIL ? parseYmd(`${p.UNTIL.slice(0, 4)}-${p.UNTIL.slice(4, 6)}-${p.UNTIL.slice(6, 8)}`) : null;
      const days = p.BYDAY ? p.BYDAY.split(',').map(x => BYDAY.indexOf(x)) : null;
      const first = startOfDay(base.start);
      let d = addDays(startOfDay(min), -durDays - 1);
      if (d < first) d = first;
      for (; d < max; d = addDays(d, 1)) {
        if (until && d > until) break;
        let ok = false;
        if (p.FREQ === 'DAILY') ok = true;
        else if (p.FREQ === 'WEEKLY') ok = days ? days.includes(d.getDay()) : d.getDay() === first.getDay();
        else if (p.FREQ === 'MONTHLY') ok = d.getDate() === (+p.BYMONTHDAY || first.getDate());
        else if (p.FREQ === 'YEARLY') ok = d.getDate() === first.getDate() && d.getMonth() === first.getMonth();
        if (!ok) continue;
        const instId = g.id + '_' + compact(d);
        const ov = this.d.overrides[instId];
        if (ov && ov.deleted) continue;
        let s = new Date(d), e;
        if (base.allDay) e = addDays(s, durDays);
        else { s.setHours(base.start.getHours(), base.start.getMinutes()); e = new Date(+s + durMs); }
        let inst = { ...g, id: instId, recurringEventId: g.id, recurrence: undefined, ...gTimes(base.allDay, s, e) };
        if (ov) inst = { ...inst, ...ov };
        const ev = fromGoogle(inst, g.calendarId);
        if (ev.end > min && ev.start < max) out.push(ev);
      }
    }
    return out;
  }
  async get(cal, id) {
    const m = this.d.events.find(e => e.id === id);
    if (m) return JSON.parse(JSON.stringify(m));
    throw new Error('找不到這筆資料');
  }
  async create(cal, body) {
    const ev = { ...JSON.parse(JSON.stringify(body)), id: this.uid(), calendarId: cal };
    this.d.events.push(ev); this.save(); return ev;
  }
  async patch(cal, id, body) {
    const m = this.d.events.find(e => e.id === id);
    if (m) {
      for (const [k, v] of Object.entries(body)) {
        if (v === null || (k === 'recurrence' && Array.isArray(v) && !v.length)) delete m[k]; else m[k] = v;
      }
    } else {
      this.d.overrides[id] = { ...(this.d.overrides[id] || {}), ...body };
    }
    this.save();
  }
  async remove(cal, id) {
    if (this.d.events.some(e => e.id === id)) {
      this.d.events = this.d.events.filter(e => e.id !== id);
      for (const k of Object.keys(this.d.overrides)) if (k.startsWith(id + '_')) delete this.d.overrides[k];
    } else {
      this.d.overrides[id] = { deleted: true };
    }
    this.save();
  }
}

/* ═════════ 狀態 ═════════ */
const now0 = new Date();
const WIDGET = document.body.classList.contains('widget');   // today.html：只顯示今天
const S = {
  mode: CFG.googleClientId ? 'google' : 'demo',
  store: null,
  cursor: new Date(now0.getFullYear(), now0.getMonth(), 1),
  view: WIDGET || localStorage.getItem('mycal-view') === 'week' ? 'week' : 'month',
  weekStart: addDays(startOfDay(now0), -now0.getDay()),
  calendars: [],
  hidden: new Set(JSON.parse(localStorage.getItem(LS.hidden) || '[]')),
  defaultCal: localStorage.getItem(LS.def),
  events: [],
  upcoming: [],
  openDay: null,
  seq: 0,
};
const calById = id => S.calendars.find(c => c.id === id);
const calColor = ev => soften(calById(ev.calendarId)?.color || '#5b7fa6');
// 顏色邏輯：一般工作待辦＝主題主色（安靜）；有狀態的才用各自的顏色（跳出來）
const ACCENT = 'var(--accent)';
// 顯示用的狀態色：私人＝橘、重要＝玫瑰粉（只改畫面，不動 Google 的 colorId）
const SHOW_COLOR = { '2': 'hsl(28 80% 54%)', '6': 'hsl(338 52% 56%)' };   // '2' = 私人
const statusColor = id => !id || id === WORK ? ACCENT : SHOW_COLOR[id] || soften(GCOLORS[id]) || ACCENT;
function colorOf(ev) {
  if (isMeeting(ev) || isRO(ev)) return calColor(ev);                       // 會議、節日：用日曆本身的顏色
  if (!ev.colorId && !calById(ev.calendarId)?.primary) return calColor(ev);  // 公司日曆的請假、全天活動：維持公司的顏色
  return statusColor(ev.colorId);                                           // 一般工作＝主色；其他照狀態
}
const findEv = key => S.events.find(e => e.key === key);
const writableCals = () => S.calendars.filter(c => c.writable);
const isRO = ev => calById(ev.calendarId)?.writable === false;   // 唯讀（例如節日）
// 工作／私人：私人 = Google 顏色 2（Sage），其他都算工作；新增預設是工作（顏色 7）
const WORK = '7', PERSONAL = '2';
const isPersonal = ev => ev.colorId === PERSONAL;
const isNote = ev => !!ev.note;
const isTask = ev => !isMeeting(ev) && !isRO(ev) && !ev.note;      // 要打勾的才算待辦
// 會議 = 非主日曆（公司）裡、有時間、當天結束的行程 → 月曆上收成一行
const isMeeting = ev => !ev.allDay && !calById(ev.calendarId)?.primary && dayDiff(ev.start, lastDay(ev)) === 0;
// 標題列按鈕的短名稱：自己的主日曆 = 私人；公司網域的信箱 = 公司
function shortName(c) {
  if (c.primary) return '我的';
  if (c.name.includes('@') && !/@gmail\.com$/i.test(c.name)) return '公司';
  return c.name.length > 6 ? c.name.slice(0, 6) + '…' : c.name;
}
function renderChips() {
  $('#chips').innerHTML = writableCals().length < 2 ? '' : writableCals().map(c =>
    `<button class="chip ${S.hidden.has(c.id) ? 'off' : ''}" data-chip="${esc(c.id)}" style="--c:${soften(c.color)}" title="${esc(c.name)}（點一下開／關）">${esc(shortName(c))}</button>`).join('');
}
function toggleCal(id) {
  S.hidden.has(id) ? S.hidden.delete(id) : S.hidden.add(id);
  localStorage.setItem(LS.hidden, JSON.stringify([...S.hidden]));
  renderChips(); renderGrid();
  if (S.openDay) renderDrawer();
  const c = calById(id);
  toast(`${shortName(c)}日曆已${S.hidden.has(id) ? '隱藏' : '顯示'}`);
}

/* ═════════ 月曆畫面 ═════════ */
function weeksOf(cursor) {
  const gs = addDays(cursor, -cursor.getDay());
  const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const ge = addDays(last, 6 - last.getDay());
  return { gs, n: (dayDiff(gs, ge) + 1) / 7 };
}

function rangeOf() {             // 目前畫面要抓的日期範圍
  if (S.view === 'week') return { from: S.weekStart, to: addDays(S.weekStart, 7) };
  const { gs, n } = weeksOf(S.cursor);
  return { from: gs, to: addDays(gs, n * 7) };
}
function renderTitle() {
  const ref = S.view === 'week' ? addDays(S.weekStart, 3) : S.cursor;
  let rg = '';
  if (S.view === 'week') {
    const a = S.weekStart, b = addDays(S.weekStart, 6);
    rg = `<span class="rg">${MON3[a.getMonth()]} ${a.getDate()} – ${a.getMonth() === b.getMonth() ? '' : MON3[b.getMonth()] + ' '}${b.getDate()}</span>`;
  }
  $('#title').innerHTML = `<span class="m">${MONTHS[ref.getMonth()]}</span><span class="y">${ref.getFullYear()}</span>${rg}`;
  document.title = WIDGET ? 'Today' : `${MONTHS[ref.getMonth()]} ${ref.getFullYear()} · 我的日曆`;
  document.querySelectorAll('.vseg .btn').forEach(b => b.classList.toggle('on', b.dataset.act === 'view-' + S.view));
  document.body.dataset.view = S.view;
  const t = new Date();
  $('#logo').innerHTML = `<small>${MON3[t.getMonth()].toUpperCase()}</small><b>${t.getDate()}</b>`;
}

function sortKey(a, b) {
  return (b.c1 - b.c0) - (a.c1 - a.c0)
    || (!!a.meet - !!b.meet)
    || ((a.e.note ? 1 : 0) - (b.e.note ? 1 : 0))      // 格子空間有限：待辦優先，公告排後面
    || (a.e.done - b.e.done)
    || ((a.e.ord ?? 1e9) - (b.e.ord ?? 1e9))
    || (b.e.allDay - a.e.allDay)
    || (a.e.start - b.e.start)
    || a.e.title.localeCompare(b.e.title);
}

function renderGrid(animate = false) {
  if (S.view === 'week') return renderWeek(animate);
  renderMonth(animate);
}
function renderMonth(animate = false) {
  renderTitle();
  renderSummary();                              // 先畫摘要，格子高度才算得準
  const grid = $('#grid');
  const { gs, n } = weeksOf(S.cursor);
  grid.style.setProperty('--weeks', n);
  const cs = getComputedStyle(grid);
  const laneH = parseFloat(cs.getPropertyValue('--lane')) || 25;
  const headH = parseFloat(cs.getPropertyValue('--head')) || 36;
  const rowH = grid.clientHeight / n;
  const maxLanes = Math.max(1, Math.floor((rowH - headH - 6) / laneH));
  const today = startOfDay(new Date());
  const month = S.cursor.getMonth();
  const narrow = window.innerWidth <= 720;
  const shown = S.events.filter(e => !S.hidden.has(e.calendarId));
  if (useInline()) return renderMonthDots(gs, n, today, month, shown, animate);

  let html = '';
  for (let w = 0; w < n; w++) {
    const ws = addDays(gs, w * 7);
    const we = addDays(ws, 7);
    const inWeek = shown.filter(e => startOfDay(e.start) < we && lastDay(e) >= ws);
    const items = inWeek
      .filter(e => !isMeeting(e))
      .map(e => ({ e, c0: Math.max(0, dayDiff(ws, e.start)), c1: Math.min(6, dayDiff(ws, lastDay(e))) }));
    for (let c = 0; c < 7; c++) {                 // 每天的會議合成一個項目
      const d = addDays(ws, c);
      const meet = inWeek.filter(e => isMeeting(e) && +startOfDay(e.start) === +d).sort((a, b) => a.start - b.start);
      if (meet.length) items.push({ meet, c0: c, c1: c, e: { allDay: false, done: false, start: meet[0].start, title: '' } });
    }
    items.sort(sortKey);
    const lanes = [];
    for (const it of items) {
      let l = 0;
      for (;;) {
        lanes[l] = lanes[l] || Array(7).fill(false);
        let free = true;
        for (let c = it.c0; c <= it.c1; c++) if (lanes[l][c]) { free = false; break; }
        if (free) { for (let c = it.c0; c <= it.c1; c++) lanes[l][c] = true; it.lane = l; break; }
        l++;
      }
    }
    const visible = lanes.length <= maxLanes ? lanes.length : Math.max(1, maxLanes - 1);
    const moreInHead = lanes.length > maxLanes && visible + 1 > maxLanes;   // 空間太小 → 「+N」放在日期旁
    const hiddenPerDay = Array(7).fill(0);
    for (const it of items) if (it.lane >= visible) for (let c = it.c0; c <= it.c1; c++) hiddenPerDay[c]++;
    const hasMore = hiddenPerDay.some(Boolean);

    let cells = '';
    for (let c = 0; c < 7; c++) {
      const d = addDays(ws, c);
      const cls = ['cell', 'c' + c];
      if (d.getMonth() !== month) cls.push('out');
      if (+d === +today) cls.push('today');
      if (c === 0 || c === 6) cls.push('we');
      const label = d.getDate() === 1 && !narrow ? `${MON3[d.getMonth()]} 1` : d.getDate();
      const tasks = inWeek.filter(e => isTask(e) && startOfDay(e.start) <= d && lastDay(e) >= d);
      const cnt = tasks.length && !narrow ? `<span class="cnt ${tasks.every(e => e.done) ? 'all' : ''} ${S.cheer === ymd(d) ? 'celebrate' : ''}">${tasks.filter(e => e.done).length}/${tasks.length}</span>` : '';
      cells += `<div class="${cls.join(' ')}" data-date="${ymd(d)}" style="grid-column:${c + 1};grid-row:1/-1"><span class="num">${label}</span>${cnt}</div>`;
    }
    let bars = '';
    for (const it of items) {
      if (it.lane >= visible) continue;
      if (it.meet) {
        const m = it.meet, d = addDays(ws, it.c0);
        const label = narrow ? `${m.length} 會議`
          : m.length === 1 ? `${hm(m[0].start)} ${m[0].title}` : `${m.length} 場會議 · ${hm(m[0].start)} 起`;
        bars += `<button class="mt" data-date="${ymd(d)}" title="${esc(m.map(x => hm(x.start) + ' ' + x.title).join('\n'))}" style="grid-column:${it.c0 + 1};grid-row:${it.lane + 2};--c:${calColor(m[0])}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span class="t">${esc(label)}</span></button>`;
        continue;
      }
      const e = it.e;
      const ro = isRO(e);
      const cls = ['bar'];
      if (ro) cls.push('ro');
      if (e.note) cls.push('note');
      if (isPersonal(e)) cls.push('pv');
      if (e.done) cls.push('done');
      if (S.just === e.key) cls.push('just');
      if (startOfDay(e.start) < ws) cls.push('cl');
      if (lastDay(e) >= we) cls.push('cr');
      const tm = !e.allDay && it.c0 === it.c1 ? `<span class="tm">${hm(e.start)}</span>` : '';
      const src = e.colorId ? `;--src:${calColor(e)}` : '';
      const chk = ro ? '' : e.note ? '<svg class="pin" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5M9 3h6l-1 6 3 3H7l3-3z"/></svg>' : '<button class="chk" data-act="toggle" aria-label="完成"></button>';
      bars += `<div class="${cls.join(' ')}" draggable="${!ro}" data-key="${esc(e.key)}" title="${esc(e.title)}" style="grid-column:${it.c0 + 1}/${it.c1 + 2};grid-row:${it.lane + 2};--c:${colorOf(e)}${src}">${chk}<span class="t">${esc(e.title)}</span>${tm}</div>`;
    }
    for (let c = 0; c < 7; c++) {
      if (hiddenPerDay[c]) bars += moreInHead
        ? `<button class="more head" data-date="${ymd(addDays(ws, c))}" style="grid-column:${c + 1};grid-row:1">+${hiddenPerDay[c]}</button>`
        : `<button class="more" data-date="${ymd(addDays(ws, c))}" style="grid-column:${c + 1};grid-row:${visible + 2}">還有 ${hiddenPerDay[c]} 項</button>`;
    }
    const rows = visible + (hasMore && !moreInHead ? 1 : 0);
    const delay = animate ? `animation-delay:${w * 40}ms` : 'animation:none';
    const dirCls = animate && S.dir ? (S.dir > 0 ? 'from-r' : 'from-l') : '';
    html += `<div class="week ${dirCls}" data-ws="${ymd(ws)}" style="grid-template-rows:var(--head) repeat(${rows},var(--lane)) 1fr;${delay}">${cells}${bars}</div>`;
  }
  grid.innerHTML = html;
}

/* ═════════ 手機月曆：日期＋小圓點，下方顯示選取那天 ═════════ */
function renderMonthDots(gs, n, today, month, shown, animate) {
  ensureInlineDay();
  const grid = $('#grid');
  let html = '';
  for (let w = 0; w < n; w++) {
    let cells = '';
    for (let c = 0; c < 7; c++) {
      const d = addDays(gs, w * 7 + c);
      const list = shown.filter(e => startOfDay(e.start) <= d && lastDay(e) >= d);
      const cls = ['dcell'];
      if (d.getMonth() !== month) cls.push('out');
      if (+d === +today) cls.push('today');
      if (ymd(d) === S.openDay) cls.push('sel');
      if (c === 0 || c === 6) cls.push('we');
      const allDone = list.length && list.filter(e => isTask(e)).every(e => e.done);
      const dots = list.slice(0, 3).map(e => `<i style="--c:${colorOf(e)}" class="${e.done ? 'dn' : ''} ${e.note ? 'nt' : ''}"></i>`).join('')
        + (list.length > 3 ? '<i class="plus"></i>' : '');
      cells += `<button class="${cls.join(' ')}" data-date="${ymd(d)}"><b>${d.getDate()}</b><span class="dots ${allDone ? 'alld' : ''}">${dots}</span></button>`;
    }
    html += `<div class="drow" style="${animate ? `animation-delay:${w * 35}ms` : 'animation:none'}">${cells}</div>`;
  }
  grid.style.setProperty('--weeks', n);
  grid.innerHTML = html;
  renderDrawer();
}

/* ═════════ 週檢視 ═════════ */
const HOUR = 56;                      // 一小時的高度（px）
const DOW3 = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

// 同一天重疊的行程：分群後並排
function layoutDay(list) {
  list.sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  let group = [], groupEnd = 0;
  const flush = () => {
    const cols = [];
    const placed = group.map(e => {
      let c = cols.findIndex(end => end <= +e.start);
      if (c < 0) { c = cols.length; cols.push(0); }
      cols[c] = Math.max(+e.end, +e.start + 20 * 6e4);
      return { e, col: c };
    });
    placed.forEach(p => { p.n = cols.length; out.push(p); });
    group = []; groupEnd = 0;
  };
  for (const e of list) {
    if (group.length && +e.start >= groupEnd) flush();
    group.push(e);
    groupEnd = Math.max(groupEnd, +e.end, +e.start + 20 * 6e4);
  }
  if (group.length) flush();
  return out;
}

function renderWeek(animate = false) {
  renderTitle();
  renderSummary();
  const grid = $('#grid');
  const prevBody = $('#wvbody');
  const keepScroll = prevBody && S.scrolled === ymd(S.weekStart) ? prevBody.scrollTop : null;
  const ws = S.weekStart, we = addDays(ws, 7);
  const today = startOfDay(new Date());
  const days = [...Array(7)].map((_, i) => addDays(ws, i));
  const shown = S.events.filter(e => !S.hidden.has(e.calendarId));
  const narrow = window.innerWidth <= 720;

  // 全天／跨天：上方一條
  const top = shown
    .filter(e => (e.allDay || dayDiff(e.start, lastDay(e)) > 0) && startOfDay(e.start) < we && lastDay(e) >= ws)
    .map(e => ({ e, c0: Math.max(0, dayDiff(ws, e.start)), c1: Math.min(6, dayDiff(ws, lastDay(e))) }))
    .sort(sortKey);
  const lanes = [];
  for (const it of top) {
    let l = 0;
    for (;;) {
      lanes[l] = lanes[l] || Array(7).fill(false);
      let free = true;
      for (let c = it.c0; c <= it.c1; c++) if (lanes[l][c]) { free = false; break; }
      if (free) { for (let c = it.c0; c <= it.c1; c++) lanes[l][c] = true; it.lane = l; break; }
      l++;
    }
  }
  const allRows = Math.max(1, lanes.length);
  let allBars = '';
  for (const it of top) {
    const e = it.e, ro = isRO(e);
    const cls = ['bar'];
    if (ro) cls.push('ro');
    if (isPersonal(e)) cls.push('pv');
    if (e.done) cls.push('done');
    if (S.just === e.key) cls.push('just');
    if (startOfDay(e.start) < ws) cls.push('cl');
    if (lastDay(e) >= we) cls.push('cr');
    const chk = ro ? '' : e.note ? '<svg class="pin" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5M9 3h6l-1 6 3 3H7l3-3z"/></svg>' : '<button class="chk" data-act="toggle" aria-label="完成"></button>';
    if (e.note) cls.push('note');
    allBars += `<div class="${cls.join(' ')}" data-key="${esc(e.key)}" title="${esc(e.title)}" style="grid-column:${it.c0 + 1}/${it.c1 + 2};grid-row:${it.lane + 1};--c:${colorOf(e)}">${chk}<span class="t">${esc(e.title)}</span></div>`;
  }

  // 有時間的：時間軸卡片
  let cols = '';
  days.forEach((d, i) => {
    const list = shown.filter(e => !e.allDay && dayDiff(e.start, lastDay(e)) === 0 && +startOfDay(e.start) === +d);
    let cards = '';
    for (const p of layoutDay(list)) {
      const e = p.e, meet = isMeeting(e), ro = isRO(e);
      const m0 = e.start.getHours() * 60 + e.start.getMinutes();
      const dur = Math.max(20, (e.end - e.start) / 6e4);
      const h = Math.max(22, dur / 60 * HOUR - 3);
      const cls = ['ev'];
      if (meet) cls.push('meet');
      if (isPersonal(e)) cls.push('pv');
      if (e.done) cls.push('done');
      if (S.just === e.key) cls.push('just');
      if (h < 44) cls.push('short');
      const tm = h >= 44 && !narrow
        ? `<div class="ev-tm"><span>${hm(e.start)}</span><span>${hm(e.end)}</span></div>`
        : `<span class="ev-in">${hm(e.start)}</span>`;
      const chk = meet || ro || e.note ? '' : '<button class="chk" data-act="toggle" aria-label="完成"></button>';
      if (e.note) cls.push('note');
      const rs = meet || ro ? '' : '<div class="ev-rs" title="拖這裡改長度"></div>';
      if (!meet && !ro) cls.push('dg');
      cards += `<div class="${cls.join(' ')}" data-key="${esc(e.key)}" title="${esc(hm(e.start) + '–' + hm(e.end) + ' ' + e.title)}"
        style="top:${m0 / 60 * HOUR + 1}px;height:${h}px;left:calc(${p.col / p.n * 100}% + 3px);width:calc(${100 / p.n}% - 6px);--c:${colorOf(e)}">
        ${chk}<div class="ev-t">${esc(e.title)}</div>${tm}${rs}</div>`;
    }
    const isToday = +d === +today;
    const now = new Date();
    const nowLine = isToday ? `<div class="now" style="top:${(now.getHours() * 60 + now.getMinutes()) / 60 * HOUR}px"></div>` : '';
    cols += `<div class="wv-col ${isToday ? 'today' : ''} ${i === 0 || i === 6 ? 'we' : ''}" data-date="${ymd(d)}">${cards}${nowLine}</div>`;
  });

  const heads = days.map((d, i) => `<div class="wh ${+d === +today ? 'today' : ''} ${i === 0 || i === 6 ? 'we' : ''}" data-date="${ymd(d)}"><span>${DOW3[d.getDay()]}</span><b>${d.getDate()}</b></div>`).join('');
  const hours = [...Array(24)].map((_, h) => `<span style="top:${h * HOUR}px">${h ? pad(h) + ':00' : ''}</span>`).join('');
  const dirCls = animate && S.dir ? (S.dir > 0 ? 'from-r' : 'from-l') : '';

  grid.style.removeProperty('--weeks');
  grid.innerHTML = `<div class="wv ${dirCls}" style="${animate ? '' : 'animation:none'}">
    <div class="wv-head"><div class="gut"></div>${heads}</div>
    <div class="wv-all"><div class="gut">全天</div><div class="wv-allgrid" style="grid-template-rows:repeat(${allRows}, var(--lane))">${allBars}</div></div>
    <div class="wv-body" id="wvbody"><div class="wv-inner" style="height:${24 * HOUR}px">
      <div class="wv-times">${hours}</div>
      <div class="wv-cols">${cols}</div>
    </div></div>
  </div>`;

  const body = $('#wvbody');
  if (keepScroll != null) body.scrollTop = keepScroll;
  else {
    // 第一次打開這週：捲到最早的行程或早上 8 點（取較早）
    const firstH = Math.min(8, ...shown.filter(e => !e.allDay && e.start >= ws && e.start < we).map(e => e.start.getHours()));
    body.scrollTop = Math.max(0, firstH * HOUR - 12);
    S.scrolled = ymd(S.weekStart);
  }
}

/* ═════════ 手機：長按清單裡的待辦 → 點日期搬過去 ═════════ */
let pressT = null, pressAt = null;
document.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch' || !useInline()) return;
  const row = e.target.closest('#inline .ag');
  if (!row || row.classList.contains('meet') || row.classList.contains('ro') || e.target.closest('.chk, .del')) return;
  pressAt = { x: e.clientX, y: e.clientY };
  clearTimeout(pressT);
  pressT = setTimeout(() => startMoveMode(row.dataset.key), 450);
});
document.addEventListener('pointermove', e => {
  if (pressAt && Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > 8) { clearTimeout(pressT); pressAt = null; }
});
['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, () => { clearTimeout(pressT); pressAt = null; }));
function startMoveMode(key) {
  const ev = findEv(key);
  if (!ev) return;
  S.moveKey = key;
  S.suppressClick = true;
  setTimeout(() => { S.suppressClick = false; }, 500);
  navigator.vibrate?.(12);
  document.body.classList.add('moving');
  let bar = $('#movebar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'movebar'; document.body.appendChild(bar); }
  bar.innerHTML = `<span>點月曆上的日期，把「<b>${esc(ev.title)}</b>」移過去</span><button>取消</button>`;
  bar.hidden = false;
}
function endMoveMode() {
  S.moveKey = null;
  document.body.classList.remove('moving');
  const bar = $('#movebar');
  if (bar) bar.hidden = true;
}

/* ═════════ 當天清單：上下拖曳排優先順序（存在事件的 extendedProperties.private.ord） ═════════ */
let reKey = null;
document.addEventListener('dragstart', e => {
  const row = e.target.closest?.('.ag.rd');
  if (!row) return;
  reKey = row.dataset.key;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', reKey);
  requestAnimationFrame(() => row.classList.add('re-drag'));
});
document.addEventListener('dragover', e => {
  if (!reKey) return;
  const row = e.target.closest?.('.ag.rd');
  document.querySelectorAll('.ins-b, .ins-a').forEach(x => x.classList.remove('ins-b', 'ins-a'));
  if (!row || row.dataset.key === reKey) return;
  e.preventDefault();
  const r = row.getBoundingClientRect();
  row.classList.add(e.clientY < r.top + r.height / 2 ? 'ins-b' : 'ins-a');
});
document.addEventListener('dragend', () => {
  reKey = null;
  document.querySelectorAll('.re-drag, .ins-b, .ins-a').forEach(x => x.classList.remove('re-drag', 'ins-b', 'ins-a'));
});
document.addEventListener('drop', async e => {
  if (!reKey) return;
  const row = e.target.closest?.('.ag.rd');
  if (!row) return;
  e.preventDefault();
  const before = row.classList.contains('ins-b');
  const keys = [...row.parentElement.querySelectorAll('.ag.rd')].map(r => r.dataset.key).filter(k => k !== reKey);
  let idx = keys.indexOf(row.dataset.key) + (before ? 0 : 1);
  keys.splice(idx, 0, reKey);
  reKey = null;
  const changed = [];
  keys.forEach((k, i) => { const ev = findEv(k); if (ev && ev.ord !== (i + 1) * 10) { ev.ord = (i + 1) * 10; changed.push(ev); } });
  renderGrid(); if (S.openDay) renderDrawer();
  await run(async () => {
    for (const ev of changed) await S.store.patch(ev.calendarId, ev.id, { extendedProperties: { private: { ord: String(ev.ord) } } });
  }, '順序已更新');
});

/* ═════════ 週檢視拖曳：拖卡片改時間／換天，拖下緣改長度（滑鼠；手機用點開編輯） ═════════ */
let wdrag = null;
function dragLabel(card, text) {
  let l = card.querySelector('.ev-drag');
  if (!l) { l = document.createElement('div'); l.className = 'ev-drag'; card.appendChild(l); }
  l.textContent = text;
}
function wdragTimes(d) {
  const ev = d.ev;
  if (d.mode === 'move') {
    const s = addDays(new Date(+ev.start + d.dMin * 6e4), d.dCol);
    return { s, e: new Date(+s + (ev.end - ev.start)) };
  }
  return { s: ev.start, e: new Date(+ev.end + d.dMin * 6e4) };
}
$('#grid').addEventListener('pointerdown', e => {
  if (S.view !== 'week' || e.button !== 0 || e.pointerType === 'touch') return;
  const card = e.target.closest('.ev.dg');
  if (!card || e.target.closest('.chk')) return;
  const ev = findEv(card.dataset.key);
  if (!ev) return;
  const col = card.closest('.wv-col');
  const cols = [...$('#grid').querySelectorAll('.wv-col')];
  const startMin = (ev.start - startOfDay(ev.start)) / 6e4;
  const endMin = (ev.end - startOfDay(ev.start)) / 6e4;
  wdrag = {
    card, ev, mode: e.target.closest('.ev-rs') ? 'resize' : 'move',
    x0: e.clientX, y0: e.clientY, colW: col.getBoundingClientRect().width, colIdx: cols.indexOf(col),
    h0: parseFloat(card.style.height), dCol: 0, dMin: 0, moved: false,
    minMin: -startMin, maxMin: 1440 - endMin, durMin: endMin - startMin,
  };
  card.setPointerCapture(e.pointerId);
  e.preventDefault();
});
$('#grid').addEventListener('pointermove', e => {
  const d = wdrag;
  if (!d) return;
  const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
  if (!d.moved && Math.hypot(dx, dy) < 5) return;
  d.moved = true;
  d.card.classList.add('ev-dragging');
  let dMin = Math.round(dy / (HOUR / 4)) * 15;
  if (d.mode === 'move') {
    dMin = Math.max(d.minMin, Math.min(d.maxMin, dMin));          // 不跑出當天
    d.dCol = Math.max(-d.colIdx, Math.min(6 - d.colIdx, Math.round(dx / d.colW)));
    d.dMin = dMin;
    d.card.style.transform = `translate(${d.dCol * d.colW}px, ${dMin / 60 * HOUR}px)`;
  } else {
    dMin = Math.max(15 - d.durMin, Math.min(d.maxMin, dMin));     // 至少 15 分鐘
    d.dMin = dMin;
    d.card.style.height = Math.max(22, (d.durMin + dMin) / 60 * HOUR - 3) + 'px';
  }
  const t = wdragTimes(d);
  dragLabel(d.card, `${d.dCol ? `${md(t.s)} ` : ''}${hm(t.s)}–${hm(t.e)}`);
});
async function endWdrag(cancel) {
  const d = wdrag;
  wdrag = null;
  if (!d || !d.moved) return;
  S.suppressClick = true;
  setTimeout(() => { S.suppressClick = false; }, 300);
  if (cancel || (!d.dCol && !d.dMin)) return renderGrid();
  const { s, e } = wdragTimes(d);
  const ev = d.ev;
  ev.start = s; ev.end = e;                     // 先畫在新位置，手感即時
  renderGrid();
  await run(() => S.store.patch(ev.calendarId, ev.id, gTimes(false, s, e)), `已改到 ${md(s)}（${WD[s.getDay()]}）${hm(s)}–${hm(e)}`);
}
$('#grid').addEventListener('pointerup', () => endWdrag(false));
$('#grid').addEventListener('pointercancel', () => endWdrag(true));

/* ═════════ 讀取 ═════════ */
async function reload({ animate = false } = {}) {
  if (S.needAuth) return;                 // 等續期完成再抓
  const seq = ++S.seq;
  const { from, to } = rangeOf();
  setSyncing(true);
  try {
    const evs = await S.store.listEvents(S.calendars.map(c => c.id), from, to);
    if (seq !== S.seq) return;
    S.events = evs;
    saveCache();
    syncOverdue();                        // 畫面範圍內的改動立刻反映到逾期清單
    if (S.odDirty || !S.odAt || Date.now() - S.odAt > 12e4) { S.odDirty = false; S.odAt = Date.now(); fetchOverdue(); }
    renderGrid(animate);
    if (S.openDay) renderDrawer();
  } catch (err) {
    handleErr(err);
  } finally {
    if (seq === S.seq) setSyncing(false);
  }
}
function setSyncing(on) { $('[data-act=sync]').classList.toggle('spin', on); }

function handleErr(err) {
  console.error(err);
  if (err instanceof AuthError) {        // 憑證過期：不擋畫面，下次點畫面時自動續期
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(LS.token)); } catch {}
    if (saved && saved.t !== err.token && saved.exp > Date.now()) {   // 共用的已經是新的了：別清掉它，直接改用
      S.store.setToken(saved.t);
      S.needAuth = false; hideAuthPill();
      reload();
      return;
    }
    localStorage.removeItem(LS.token);
    S.needAuth = true;
    showAuthPill();
    return;
  }
  toast('出錯了：' + err.message);
}

/* ═════════ 動作 ═════════ */
async function run(fn, okMsg) {
  S.odDirty = true;
  try { await fn(); if (okMsg) toast(okMsg); } catch (err) { handleErr(err); }
  await reload();
}

async function toggleDone(ev) {
  ev.done = !ev.done;                       // 先畫，讓手感即時
  S.just = ev.key;
  if (ev.done) {   // 那天全部完成 → 計數閃一下
    const d = startOfDay(ev.start);
    const day = S.events.filter(e => isTask(e) && !S.hidden.has(e.calendarId) && startOfDay(e.start) <= d && lastDay(e) >= d);
    if (day.length && day.every(e => e.done)) S.cheer = ymd(d);
  }
  renderGrid(); if (S.openDay) renderDrawer();
  S.just = S.cheer = null;
  S.odDirty = true; syncOverdue();
  try {
    await S.store.patch(ev.calendarId, ev.id, { summary: sumOf(ev) });
  } catch (err) { handleErr(err); }
  setTimeout(reload, 1200);                  // 讓打勾、劃線動畫播完再同步
}

function copyBody(ev, s, e) {
  const b = { summary: ev.note ? NOTE + ev.title : ev.title, ...gTimes(ev.allDay, s, e) };
  if (ev.colorId) b.colorId = ev.colorId;
  return b;
}

async function moveOrCopy(ev, target, copy) {
  const delta = dayDiff(ev.start, target);
  if (!delta && !copy) return;
  const s = addDays(ev.start, delta), e = addDays(ev.end, delta);
  if (copy) await run(() => S.store.create(ev.calendarId, copyBody(ev, s, e)), `已複製到 ${md(target)}`);
  else await run(() => S.store.patch(ev.calendarId, ev.id, gTimes(ev.allDay, s, e)), `已移到 ${md(target)}`);
}

async function deleteEv(ev) {
  if (ev.recurringEventId) {
    const c = await choose('刪除重複的待辦', `「${ev.title}」是重複的待辦，要刪哪些？Google 日曆裡也會一起刪掉。`, [
      { v: 'this', label: '只刪這一天' },
      { v: 'all', label: '整個系列都刪', cls: 'danger' },
      { v: null, label: '取消', cls: 'ghost' },
    ]);
    if (!c) return false;
    await run(() => S.store.remove(ev.calendarId, c === 'all' ? ev.recurringEventId : ev.id), '已刪除');
    return true;
  }
  const body = { summary: sumOf(ev), ...gTimes(ev.allDay, ev.start, ev.end) };
  if (ev.colorId) body.colorId = ev.colorId;
  S.events = S.events.filter(e => e.key !== ev.key);
  renderGrid(); if (S.openDay) renderDrawer();
  try { await S.store.remove(ev.calendarId, ev.id); } catch (err) { handleErr(err); }
  toast(`已刪除「${ev.title}」`, '復原', () => run(() => S.store.create(ev.calendarId, body), '已復原'));
  reload();
  return true;
}

/* ═════════ 自然語言新增：「明天下午三點 開會」「下週五 交週報」「12/20 10:00-11:30 面試」 ═════════ */
const CN_NUM = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function cnToNum(t) {                       // 「十二」「二十」「三」→ 數字；阿拉伯數字照用
  if (/^\d+$/.test(t)) return +t;
  if (t === '十') return 10;
  if (t.length === 2 && t[0] === '十') return 10 + CN_NUM[t[1]];
  if (t.length === 2 && t[1] === '十') return CN_NUM[t[0]] * 10;
  if (t.length === 3 && t[1] === '十') return CN_NUM[t[0]] * 10 + CN_NUM[t[2]];
  return CN_NUM[t] ?? NaN;
}
const WD_MAP = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
const NUM = '(\\d{1,2}|[零〇一二兩三四五六七八九十]{1,3})';

function parseNL(text, base) {
  let t = ' ' + text.trim() + ' ';
  const today = startOfDay(new Date());
  let date = null, time = null, endTime = null;
  const take = (re, fn) => { const m = t.match(re); if (!m) return false; fn(m); t = t.replace(m[0], ' '); return true; };

  // ── 日期 ──
  take(/大後天/, () => { date = addDays(today, 3); }) ||
  take(/後天/, () => { date = addDays(today, 2); }) ||
  take(/明天|明日/, () => { date = addDays(today, 1); }) ||
  take(/今天|今日|今晚/, () => { date = today; }) ||
  take(new RegExp(NUM + '\\s*天後'), m => { date = addDays(today, cnToNum(m[1])); }) ||
  take(/(下下|下|這|本)?\s*(?:週|周|星期|禮拜)([一二三四五六日天])/, m => {
    const target = WD_MAP[m[2]];
    const ws = addDays(today, -today.getDay());          // 本週日
    const weekShift = m[1] === '下下' ? 14 : m[1] === '下' ? 7 : 0;
    let d = addDays(ws, target + weekShift);
    if (!m[1] && d < today) d = addDays(d, 7);           // 只說「週五」且已過 → 下週五
    date = d;
  }) ||
  take(/(\d{1,2})\s*[\/月]\s*(\d{1,2})\s*[日號]?/, m => {
    let d = new Date(today.getFullYear(), +m[1] - 1, +m[2]);
    if (d < addDays(today, -60)) d = new Date(today.getFullYear() + 1, +m[1] - 1, +m[2]);   // 已過很久 → 明年
    date = d;
  }) ||
  take(new RegExp(NUM + '\\s*[號日](?![本])'), m => {
    const n = cnToNum(m[1]);
    if (n >= 1 && n <= 31) {
      let d = new Date(today.getFullYear(), today.getMonth(), n);
      if (d < today) d = new Date(today.getFullYear(), today.getMonth() + 1, n);
      date = d;
    }
  });

  // ── 時間（可含結束時間：3點到5點、10:00-11:30）──
  const period = '(早上|上午|中午|下午|晚上|傍晚|凌晨)?';
  const clock = NUM + '\\s*(?:[:：]\\s*(\\d{2})|點\\s*(半|' + NUM + '\\s*分?)?)';
  const toHM = (p, h, mm, half, mm2) => {
    let H = cnToNum(h);
    let M = mm ? +mm : half === '半' ? 30 : mm2 ? cnToNum(mm2) : 0;
    if (isNaN(H) || H > 24 || isNaN(M) || M > 59) return null;
    if ((p === '下午' || p === '晚上' || p === '傍晚') && H < 12) H += 12;
    else if (!p && H >= 1 && H <= 7) H += 12;              // 沒說上午下午：1–7 點當作下午（工作時間）
    if (p === '中午' && H < 6) H += 12;
    if (p === '凌晨' && H === 12) H = 0;
    return `${pad(H % 24)}:${pad(M)}`;
  };
  take(new RegExp(period + '\\s*' + clock + '(?:\\s*(?:到|至|~|-|–|—)\\s*' + period + '\\s*' + clock + ')?'), m => {
    time = toHM(m[1], m[2], m[3], m[4], m[5]);
    if (m[7]) {
      endTime = toHM(m[6] || m[1], m[7], m[8], m[9], m[10]);
      if (endTime && time && endTime <= time && !m[6] && +endTime.slice(0, 2) < 12) {   // 「下午3點到5點」→ 17:00
        endTime = `${pad(+endTime.slice(0, 2) + 12)}${endTime.slice(2)}`;
      }
    }
  });

  const title = t.replace(/\s+/g, ' ').trim();
  return { date: date || base, explicitDate: !!date, time, endTime, title };
}

function describeNL(r) {                     // 給輸入框下方的預覽用
  const d = r.date;
  const parts = [`${md(d)}（${WD[d.getDay()]}）`];
  parts.push(r.time ? (r.endTime ? `${r.time}–${r.endTime}` : r.time) : '全天');
  return parts.join(' · ');
}

async function quickAdd(dateStr, text, kind = 'work') {
  const r = parseNL(text, parseYmd(dateStr));
  if (!r.title) return;
  if (kind === 'note') r.title = NOTE + r.title;
  let body;
  if (r.time) {
    const s = withTime(r.date, r.time);
    let e = r.endTime ? withTime(r.date, r.endTime) : new Date(+s + 36e5);
    if (e <= s) e = new Date(+s + 36e5);
    body = { summary: r.title, ...gTimes(false, s, e) };
  } else body = { summary: r.title, ...gTimes(true, r.date, addDays(r.date, 1)) };
  if (kind !== 'note') body.colorId = kind === 'pv' ? PERSONAL : WORK;
  const other = ymd(r.date) !== dateStr;
  await run(() => S.store.create(S.defaultCal, body), other ? `已新增到 ${md(r.date)}（${WD[r.date.getDay()]}）` : null);
}

const KINDS = { work: ['工作', '新增工作待辦，例：明天下午3點 開會'], pv: ['私人', '新增私人待辦，例：週六早上10點 瑜伽'], note: ['公告', '新增公告（不用打勾），例：每天 10:00 站會'] };
/* ═════════ 當日抽屜 ═════════ */
function eventsOn(d) {
  return S.events
    .filter(e => !S.hidden.has(e.calendarId) && startOfDay(e.start) <= d && lastDay(e) >= d)
    .sort((a, b) => (a.done - b.done) || (b.allDay - a.allDay) || (a.start - b.start));
}
// 手機的月檢視：不開側邊抽屜，那天的清單直接顯示在月曆下方
const useInline = () => !WIDGET && S.view === 'month' && window.innerWidth <= 720;
function openDay(dateStr) {
  S.openDay = dateStr;
  if (useInline()) { renderGrid(); renderDrawer(); return; }
  renderDrawer();
  $('#drawer').classList.add('open');
  setTimeout(() => $('#sheet .quick input')?.focus(), 250);
}
/* 手機：當天清單整頁展開／收回月曆 */
function setDayFull(on, dateStr) {
  S.dayFull = on;
  document.body.classList.toggle('day-full', on);
  $('[data-act=today-panel]')?.classList.toggle('on', on);
  if (dateStr) S.openDay = dateStr;
  renderGrid(); renderDrawer();
  $('#inline').scrollTop = 0;
}
function closeDrawer() { if (WIDGET || useInline()) return; $('#drawer').classList.remove('open'); S.openDay = null; document.activeElement?.blur?.(); }
function ensureInlineDay() {                   // 手機月檢視一定有選一天：本月就選今天，不然選 1 號
  if (!useInline()) return;
  const t = new Date(), c = S.cursor;
  const inMonth = (d) => d && d.getMonth() === c.getMonth() && d.getFullYear() === c.getFullYear();
  if (!S.openDay || !inMonth(parseYmd(S.openDay))) S.openDay = inMonth(t) ? ymd(t) : ymd(c);
}
function showToday() {                         // 小視窗：永遠顯示今天
  const t = new Date();
  S.weekStart = addDays(startOfDay(t), -t.getDay());
  S.openDay = ymd(t);
  $('#drawer').classList.add('open');
  renderDrawer();
}

function renderDrawer() {
  const d = parseYmd(S.openDay);
  const all = eventsOn(d);
  const notes = all.filter(e => isNote(e) && !isMeeting(e)).sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start));
  const tasks = all.filter(e => !isMeeting(e) && !isNote(e));
  const todo = tasks.filter(e => !e.done);
  const finished = tasks.filter(e => e.done);
  const meets = all.filter(isMeeting).sort((a, b) => a.start - b.start);
  const inline = useInline();
  const host = inline ? $('#inline') : $('#sheet');
  const keep = document.activeElement?.name === 'q' ? host.querySelector('.quick input')?.value || '' : '';
  const delBtn = '<button class="del" data-act="del" title="刪除" aria-label="刪除"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>';

  // 議程列：左時間｜彩色直線｜分類小字＋標題｜右側圓圈
  const when = e => {
    if (!e.allDay) return `<b>${hm(e.start)}</b><small>${hm(e.end)}</small>`;
    const span = dayDiff(e.start, lastDay(e));
    return span ? `<b>${md(e.start)}</b><small>→ ${md(lastDay(e))}</small>` : '<b class="ad">全天</b>';
  };
  const label = e => {
    const cal = calById(e.calendarId);
    if (isRO(e)) return cal?.name || '節日';
    const parts = [isPersonal(e) ? '私人' : '工作'];
    const st = statusOf(e.colorId);
    if (e.colorId && e.colorId !== WORK && e.colorId !== PERSONAL) parts.push(st.label);
    if (cal && !cal.primary) parts.push(shortName(cal));
    if (e.recurringEventId) parts.push('↻ 重複');
    return parts.join(' · ');
  };
  let n = 0;
  const row = e => {
    const ro = isRO(e);
    const canSort = !ro && !e.done;
    return `<li class="ag ${e.done ? 'done' : ''} ${ro ? 'ro' : ''} ${isPersonal(e) ? 'pv' : ''} ${canSort ? 'rd' : ''} ${S.just === e.key ? 'just' : ''}" data-key="${esc(e.key)}" draggable="${canSort}" style="--c:${colorOf(e)};animation-delay:${n++ * 35}ms">
      <div class="when">${when(e)}</div>
      <span class="line"></span>
      <div class="what"><small>${esc(label(e))}</small><span class="t">${esc(e.title)}</span></div>
      ${ro ? '' : delBtn + '<button class="chk" data-act="toggle" aria-label="完成"></button>'}
    </li>`;
  };
  const noteRow = e => `<li class="ag note" data-key="${esc(e.key)}" style="--c:${colorOf(e)};animation-delay:${n++ * 35}ms">
      <div class="when">${e.allDay ? '<svg class="pin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5M9 3h6l-1 6 3 3H7l3-3z"/></svg>' : `<b>${hm(e.start)}</b>`}</div>
      <span class="line"></span>
      <div class="what"><small>公告${e.recurringEventId ? ' · ↻ 重複' : ''}</small><span class="t">${esc(e.title)}</span></div>
    </li>`;
  const meetRow = e => `<li class="ag meet" data-key="${esc(e.key)}" style="--c:${colorOf(e)};animation-delay:${n++ * 35}ms" title="在 Google 日曆打開">
      <div class="when"><b>${hm(e.start)}</b><small>${hm(e.end)}</small></div>
      <span class="line"></span>
      <div class="what"><small>${esc(shortName(calById(e.calendarId) || { name: '' }))} · 會議</small><span class="t">${esc(e.title)}</span></div>
      <span class="go">↗</span>
    </li>`;
  const sortT = (a, b) => ((a.ord ?? 1e9) - (b.ord ?? 1e9)) || (b.allDay - a.allDay) || (a.start - b.start);

  const total = tasks.length, doneN = finished.length;
  const C = 2 * Math.PI * 17, pct = total ? doneN / total : 0;
  const ring = `<div class="ring" title="完成 ${doneN} / ${total}"><svg width="46" height="46" viewBox="0 0 46 46"><circle cx="23" cy="23" r="17" class="trk"/><circle cx="23" cy="23" r="17" class="val" style="stroke-dasharray:${C};stroke-dashoffset:${C * (1 - pct)}"/></svg><span>${doneN}<i>/${total}</i></span></div>`;

  let list = '';
  if (notes.length) list += `<li class="sec">公告 <em>${notes.length}</em></li>` + notes.map(noteRow).join('');
  list += todo.length ? `<li class="sec">待辦 <em>${todo.length}</em></li>` + todo.sort(sortT).map(row).join('')
    : `<li class="empty">${total ? '今天的待辦都完成了 ✦' : '這天還沒有待辦。<br>在上面打一行、按 Enter 就新增了。'}</li>`;
  if (finished.length) {
    list += `<li class="sec fold" data-act="fold-done">已完成 <em>${finished.length}</em><span class="car ${S.showDone ? 'open' : ''}">›</span></li>`;
    if (S.showDone) list += finished.sort(sortT).map(row).join('');
  }
  if (meets.length) list += `<li class="sec">會議 <em>${meets.length}</em></li>` + meets.map(meetRow).join('');

  const pv = S.quickKind === 'pv';
  host.innerHTML = inline ? `
    <header class="ih">
      <div><span class="wd">${WDE[d.getDay()]}</span><span class="dm">${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}</span></div>
      <div class="ihr">${total ? ring : ''}<button class="ifull" data-act="day-full" aria-label="${S.dayFull ? '收合回月曆' : '展開整頁'}" title="${S.dayFull ? '收合回月曆' : '展開整頁'}">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${S.dayFull ? '<path d="m6 9 6 6 6-6"/>' : '<path d="m6 15 6-6 6 6"/>'}</svg></button></div>
    </header>
    <form class="quick" data-date="${S.openDay}">
      <button type="button" class="kt ${S.quickKind || 'work'}" data-kind-toggle title="點一下切換：工作 → 私人 → 公告">${KINDS[S.quickKind || 'work'][0]}</button>
      <input name="q" placeholder="${KINDS[S.quickKind || 'work'][1]}" autocomplete="off" enterkeyhint="done" value="${esc(keep)}">
      <kbd>↵</kbd>
      <div class="nlp" hidden></div>
    </form>
    <ul class="list">${list}</ul>` : `
    <header>
      <div class="hd">
        <div class="wd">${WDE[d.getDay()]}</div>
        <div class="dd">${d.getDate()}</div>
        <div class="dm">${MONTHS[d.getMonth()]} ${d.getFullYear()}</div>
      </div>
      <div class="hr">${total ? ring : ''}${WIDGET
        ? '<a class="x" href="./" target="_blank" rel="noopener" title="打開完整日曆" aria-label="打開完整日曆">↗</a>'
        : '<button class="x" data-act="close-drawer" aria-label="關閉">✕</button>'}</div>
    </header>
    <form class="quick" data-date="${S.openDay}">
      <button type="button" class="kt ${S.quickKind || 'work'}" data-kind-toggle title="點一下切換：工作 → 私人 → 公告">${KINDS[S.quickKind || 'work'][0]}</button>
      <input name="q" placeholder="${KINDS[S.quickKind || 'work'][1]}" autocomplete="off" enterkeyhint="done" value="${esc(keep)}">
      <kbd>↵</kbd>
      <div class="nlp" hidden></div>
    </form>
    <ul class="list">${list}</ul>`;
  if (keep) host.querySelector('.quick input')?.focus();
}

/* ═════════ 編輯視窗 ═════════ */
function openModal(html) {
  $('#modal').innerHTML = `<div class="wrap" data-act="close-modal">${html}</div>`;
  return $('#modal .modal');
}
function closeModal() { $('#modal').innerHTML = ''; }

async function openEditor({ ev = null, date = null, time = null } = {}) {
  let master = null, rule = { kind: '', until: '' };
  if (ev?.recurringEventId) {
    try { master = await S.store.get(ev.calendarId, ev.recurringEventId); rule = parseRule(master.recurrence); } catch (err) { console.warn(err); }
  }
  const base = ev || (() => {
    const d = date ? parseYmd(date) : startOfDay(new Date());
    if (time) { const s = withTime(d, time); return { title: '', allDay: false, start: s, end: new Date(+s + 36e5), colorId: WORK }; }
    return { title: '', allDay: true, start: d, end: addDays(d, 1), colorId: WORK };
  })();
  const sd = startOfDay(base.start), ed = lastDay(base);
  const st = base.allDay ? '09:00' : hm(base.start);
  const et = base.allDay ? '10:00' : hm(base.end);
  const repeatOpts = REPEATS.map(r => `<option value="${r.v}" ${r.v === rule.kind ? 'selected' : ''}>${r.label}</option>`).join('')
    + (rule.kind === 'CUSTOM' ? '<option value="CUSTOM" selected>自訂（保留原本的設定）</option>' : '');
  const pills = STATUSES.map(s => `<label class="pill"><input type="radio" name="status" value="${s.id || ''}" ${(base.colorId || null) === s.id ? 'checked' : ''}><span style="--c:${statusColor(s.id)}">${s.label}</span></label>`).join('')
    + (base.colorId && !STATUSES.some(s => s.id === base.colorId) ? `<label class="pill"><input type="radio" name="status" value="${base.colorId}" checked><span style="--c:${soften(GCOLORS[base.colorId])}">自訂色</span></label>` : '');
  const calSel = !ev && writableCals().length > 1
    ? `<label class="f"><span>放在哪個日曆</span><select name="cal">${writableCals().map(c => `<option value="${esc(c.id)}" ${c.id === S.defaultCal ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : '';

  const m = openModal(`<form class="modal" autocomplete="off">
    <h2>${ev ? '編輯待辦' : '新增待辦'}</h2>
    <label class="f"><input class="big" type="text" name="title" placeholder="要做什麼？" value="${esc(base.title)}" required></label>
    <label class="f inline"><input type="checkbox" name="note" ${base.note ? 'checked' : ''}>📌 這是公告（只是提醒，不用打勾、不算進完成率）</label>
    ${ev?.recurringEventId ? `<div class="scope"><label class="inline"><input type="radio" name="scope" value="this" checked>只改這一天</label><label class="inline"><input type="radio" name="scope" value="all">整個重複系列</label></div>` : ''}
    <label class="f inline"><input type="checkbox" name="allDay" ${base.allDay ? 'checked' : ''}>全天（不指定時間）</label>
    <div class="two">
      <label class="f"><span>開始日期</span><input type="date" name="sd" value="${ymd(sd)}"></label>
      <label class="f"><span>結束日期</span><input type="date" name="ed" value="${ymd(ed)}"></label>
    </div>
    <div class="two times" ${base.allDay ? 'hidden' : ''}>
      <label class="f"><span>開始時間</span><input type="time" name="st" value="${st}"></label>
      <label class="f"><span>結束時間</span><input type="time" name="et" value="${et}"></label>
    </div>
    <div class="f"><span>狀態顏色</span><div class="pills">${pills}</div></div>
    <div class="two">
      <label class="f"><span>重複</span><select name="repeat">${repeatOpts}</select></label>
      <label class="f until" ${rule.kind ? '' : 'hidden'}><span>重複到（可不填）</span><input type="date" name="until" value="${rule.until}"></label>
    </div>
    ${calSel}
    <div class="actions">
      ${ev ? '<button type="button" class="btn danger" data-act="m-del">刪除</button><button type="button" class="btn" data-act="m-copy">複製到其他天</button>' : ''}
      <span class="grow"></span>
      <button type="button" class="btn ghost" data-act="close-modal-btn">取消</button>
      <button type="submit" class="btn primary">儲存</button>
    </div>
  </form>`);

  const form = m;
  form.allDay.addEventListener('change', () => { $('.times', form).hidden = form.allDay.checked; });
  form.repeat.addEventListener('change', () => { $('.until', form).hidden = !form.repeat.value; });
  form.sd.addEventListener('change', () => { if (form.ed.value < form.sd.value) form.ed.value = form.sd.value; });
  if (!ev) setTimeout(() => form.title.focus(), 50);

  $('[data-act=m-del]', form)?.addEventListener('click', async () => { if (await deleteEv(ev)) closeModal(); });
  $('[data-act=m-copy]', form)?.addEventListener('click', () => openCopy(ev));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(form);
    const title = (f.get('title') || '').trim();
    if (!title) return;
    const allDay = form.allDay.checked;
    const sdv = parseYmd(f.get('sd'));
    let edv = parseYmd(f.get('ed') || f.get('sd'));
    if (edv < sdv) edv = sdv;
    let s, en;
    if (allDay) { s = sdv; en = addDays(edv, 1); }
    else {
      s = withTime(sdv, f.get('st') || '09:00');
      en = withTime(edv, f.get('et') || '10:00');
      if (en <= s) en = new Date(+s + 36e5);
    }
    const asNote = form.note.checked;
    let colorId = f.get('status') || null;
    if (asNote && colorId === WORK) colorId = null;            // 公告不需要「工作」標記
    const pre = asNote ? NOTE : (ev?.done ? DONE : '');
    const repeat = f.get('repeat');
    const until = f.get('until');
    closeModal();

    if (!ev) {
      const body = { summary: pre + title, ...gTimes(allDay, s, en) };
      if (colorId) body.colorId = colorId;
      const r = buildRule(repeat, s, until, allDay);
      if (r) body.recurrence = [r];
      return run(() => S.store.create(f.get('cal') || S.defaultCal, body), '已新增');
    }
    if (ev.recurringEventId && f.get('scope') === 'all' && master) {
      const mb = fromGoogle(master, ev.calendarId);
      const ms = startOfDay(mb.start);
      const body = { summary: (asNote ? NOTE : '') + title, colorId };
      const ns = allDay ? ms : withTime(ms, f.get('st') || '09:00');
      const ne = allDay ? addDays(ms, dayDiff(sdv, edv) + 1) : new Date(+ns + (en - s));
      Object.assign(body, gTimes(allDay, ns, ne));
      if (repeat === '') body.recurrence = [];
      else if (repeat !== 'CUSTOM' || until !== rule.until) body.recurrence = [ruleFor(repeat, rule, ms, until, allDay)];
      return run(() => S.store.patch(ev.calendarId, ev.recurringEventId, body), '整個系列已更新');
    }
    const body = { summary: pre + title, colorId, ...gTimes(allDay, s, en) };
    if (!ev.recurringEventId && repeat && repeat !== 'CUSTOM') body.recurrence = [buildRule(repeat, s, until, allDay)];
    return run(() => S.store.patch(ev.calendarId, ev.id, body), '已儲存');
  });
}

/* ═════════ 複製到其他天 ═════════ */
function openCopy(ev) {
  let view = new Date(ev.start.getFullYear(), ev.start.getMonth(), 1);
  const picked = new Set();
  const m = openModal(`<div class="modal">
    <h2>複製「${esc(ev.title)}」</h2>
    <p>點選要複製過去的日子，可以選很多天。想固定每週或每月都出現，用編輯裡的「重複」比較快。</p>
    <div class="mini"></div>
    <div class="actions" style="margin-top:16px">
      <span class="grow"></span>
      <button type="button" class="btn ghost" data-act="close-modal-btn">取消</button>
      <button type="button" class="btn primary" data-act="c-go" disabled>選日子</button>
    </div></div>`);
  const draw = () => {
    const gs = addDays(view, -view.getDay());
    let cells = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(w => `<span>${w}</span>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = addDays(gs, i), k = ymd(d);
      const cls = [d.getMonth() !== view.getMonth() && 'out', +d === +startOfDay(ev.start) && 'src', picked.has(k) && 'on'].filter(Boolean).join(' ');
      cells += `<button type="button" class="${cls}" data-d="${k}">${d.getDate()}</button>`;
    }
    $('.mini', m).innerHTML = `<div class="mh"><button type="button" class="btn" data-nav="-1">‹</button><b>${MONTHS[view.getMonth()]} ${view.getFullYear()}</b><button type="button" class="btn" data-nav="1">›</button></div><div class="mg">${cells}</div>`;
    const go = $('[data-act=c-go]', m);
    go.disabled = !picked.size;
    go.textContent = picked.size ? `複製到 ${picked.size} 天` : '選日子';
  };
  m.addEventListener('click', async e => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { view = new Date(view.getFullYear(), view.getMonth() + +nav.dataset.nav, 1); return draw(); }
    const b = e.target.closest('[data-d]');
    if (b) { const k = b.dataset.d; picked.has(k) ? picked.delete(k) : picked.add(k); return draw(); }
    if (e.target.closest('[data-act=c-go]')) {
      const dates = [...picked].sort();
      closeModal();
      await run(async () => {
        for (const k of dates) {
          const delta = dayDiff(ev.start, parseYmd(k));
          await S.store.create(ev.calendarId, copyBody(ev, addDays(ev.start, delta), addDays(ev.end, delta)));
        }
      }, `已複製到 ${dates.length} 天`);
    }
  });
  draw();
}

/* ═════════ 確認框 ═════════ */
function choose(title, msg, buttons) {
  return new Promise(resolve => {
    $('#confirm').innerHTML = `<div class="wrap"><div class="modal"><h2>${esc(title)}</h2><p>${esc(msg)}</p>
      <div class="actions"><span class="grow"></span>${buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div></div>`;
    $('#confirm').onclick = e => {
      const b = e.target.closest('[data-i]');
      if (!b && e.target.closest('.modal')) return;
      $('#confirm').innerHTML = ''; $('#confirm').onclick = null;
      resolve(b ? buttons[+b.dataset.i].v : null);
    };
  });
}

/* ═════════ 日曆清單 ═════════ */
/* ═════════ 月度摘要列 ═════════ */
function renderSummary() {
  const el = $('#summary');
  if (!S.calendars.length) { el.innerHTML = ''; return; }
  const wk = S.view === 'week';
  const m0 = wk ? S.weekStart : S.cursor, m1 = wk ? addDays(S.weekStart, 7) : new Date(m0.getFullYear(), m0.getMonth() + 1, 1);
  const today = startOfDay(new Date());
  const vis = S.events.filter(e => !S.hidden.has(e.calendarId) && !isRO(e));
  const inMonth = e => e.start >= m0 && e.start < m1;
  const tasks = vis.filter(e => isTask(e) && inMonth(e));
  const done = tasks.filter(e => e.done).length;
  const todayLeft = vis.filter(e => isTask(e) && !e.done && startOfDay(e.start) <= today && lastDay(e) >= today).length;
  const isNow = today >= m0 && today < m1;
  const pct = tasks.length ? Math.round(done / tasks.length * 100) : 0;
  el.innerHTML = `
    <div class="s"><div class="k">${wk ? '本週完成' : '本月完成'}</div><div class="v">${done}<small>/ ${tasks.length}</small></div><div class="sub">完成率 ${pct}%</div></div>
    <div class="s"><div class="k">${isNow ? '今天還剩' : wk ? '本週未完成' : '本月未完成'}</div><div class="v ${isNow && !todayLeft ? 'good' : ''}">${isNow ? todayLeft : tasks.length - done}<small>項</small></div><div class="sub">${isNow ? (todayLeft ? '加油' : '今天都做完了') : '不含已完成'}</div></div>
    <div class="meter" title="完成 ${done}・未完成 ${tasks.length - done}">
      <i class="m-done" style="flex-grow:${done}"></i><i class="m-left" style="flex-grow:${tasks.length - done || (tasks.length ? 0 : 1)}"></i>
    </div>
    ${(renderOdBadge(), '')}${S.overdue?.length ? `<button class="od" data-act="overdue-list" title="過去 30 天沒做完的待辦">逾期 ${S.overdue.length} 項 ›</button>` : ''}`;
}

/* ═════════ 逾期待辦：過去 30 天沒做完的，一鍵移到今天 ═════════ */
async function fetchOverdue() {
  if (!S.store || !S.calendars.length || WIDGET) return;
  const t = startOfDay(new Date());
  try {
    const ids = writableCals().map(c => c.id);
    const list = await S.store.listEvents(ids, addDays(t, -30), t);
    S.overdue = list.filter(e => isOverdue(e, t)).sort((a, b) => a.start - b.start);
  } catch { return; }
  renderSummary(); renderOverdueList();
}
const isOverdue = (e, t) => isTask(e) && !e.done && !S.hidden.has(e.calendarId) && lastDay(e) < t && e.start >= addDays(t, -30);
/* 用剛抓到的畫面資料更新逾期清單：在別處打勾、改期、刪除，清單馬上跟著變 */
function syncOverdue() {
  if (!S.overdue || WIDGET) return;
  const t = startOfDay(new Date());
  const { from, to } = rangeOf();
  const inRange = e => e.start >= from && e.start < to;
  const fresh = S.events.filter(e => isOverdue(e, t));
  const keys = new Set(fresh.map(e => e.key));
  const next = S.overdue.filter(e => !inRange(e) && !keys.has(e.key)).concat(fresh)
    .sort((a, b) => a.start - b.start);
  const sig = l => l.map(e => e.key + e.title + +e.start).join();
  if (sig(next) === sig(S.overdue)) return;
  S.overdue = next;
  renderSummary(); renderOverdueList();
}
/* 逾期清單：一項一項處理，或全部移到今天 */
function openOverdue() {                       // 從左側欄滑出
  const lp = $('#lpanel');
  if (lp.classList.contains('open')) return closeLeft();
  $('.lp-sheet', lp).innerHTML = `<header class="rv-h"><div><div class="rv-t">Overdue</div><div class="rv-r">過去 30 天沒做完的待辦</div></div>
    <button class="x" data-act="close-left" aria-label="關閉">✕</button></header><div class="odlist"></div>`;
  lp.classList.add('open');
  $('[data-act=overdue-list]').classList.add('on');
  renderOverdueList();
}
function closeLeft() { $('#lpanel').classList.remove('open'); $('[data-act=overdue-list]')?.classList.remove('on'); }
function renderOdBadge() {
  const b = $('#odBadge'), n = (S.overdue || []).length;
  if (!b) return;
  b.hidden = !n;
  b.textContent = n > 99 ? '99+' : n;
}
function renderOverdueList() {
  renderOdBadge();
  const box = $('#lpanel.open .odlist');
  if (!box) return;
  const t = startOfDay(new Date());
  const list = S.overdue || [];
  if (!list.length) { box.innerHTML = '<div class="shint">沒有逾期的待辦了，太棒了 ✦</div>'; return; }
  box.innerHTML = list.map(e => `<div class="odr" data-od="${esc(e.key)}" style="--c:${colorOf(e)}">
      <button class="chk" data-od-act="done" title="標成完成" aria-label="完成"></button>
      <button class="odt" data-goto="${ymd(startOfDay(e.start))}"><span>${esc(e.title)}</span><small>${md(e.start)}（${WD[e.start.getDay()]}）· 拖了 ${dayDiff(e.start, t)} 天</small></button>
      <button class="btn odm" data-od-act="today">移到今天</button>
    </div>`).join('') + `<div class="actions" style="padding:12px 8px 4px"><span class="grow"></span><button class="btn primary" data-act="overdue">全部移到今天</button></div>`;
}
async function overdueOne(key, kind) {
  const e = (S.overdue || []).find(x => x.key === key);
  if (!e) return;
  S.overdue = S.overdue.filter(x => x.key !== key);       // 先從清單拿掉，手感即時
  renderOverdueList(); renderSummary();
  const t = startOfDay(new Date());
  try {
    if (kind === 'done') {
      await S.store.patch(e.calendarId, e.id, { summary: DONE + e.title });
      toast(`「${e.title}」標成完成 ✓`);
    } else {
      let s, en;
      if (e.allDay) { s = t; en = addDays(t, Math.max(1, dayDiff(e.start, e.end))); }
      else { s = withTime(t, hm(e.start)); en = new Date(+s + (e.end - e.start)); }
      await S.store.patch(e.calendarId, e.id, gTimes(e.allDay, s, en));
      toast(`「${e.title}」移到今天`);
    }
  } catch (err) { handleErr(err); S.overdue.push(e); renderOverdueList(); renderSummary(); }
  reload();
}

async function moveOverdue() {
  const list = S.overdue || [];
  if (!list.length) return;
  const names = list.slice(0, 6).map(e => `・${md(e.start)} ${e.title}`).join('\n') + (list.length > 6 ? `\n…還有 ${list.length - 6} 項` : '');
  const ok = await choose(`把 ${list.length} 項逾期待辦移到今天？`, names, [
    { v: 'go', label: '全部移到今天', cls: 'primary' }, { v: null, label: '取消', cls: 'ghost' }]);
  if (!ok) return;
  const t = startOfDay(new Date());
  let n = 0, fail = 0;
  for (const e of list) {
    let s, en;
    if (e.allDay) { s = t; en = addDays(t, Math.max(1, dayDiff(e.start, e.end))); }
    else { s = withTime(t, hm(e.start)); en = new Date(+s + (e.end - e.start)); }
    try { await S.store.patch(e.calendarId, e.id, gTimes(e.allDay, s, en)); n++; } catch { fail++; }
    toast(`移動中 ${n + fail} / ${list.length}`);
  }
  S.overdue = [];
  toast(fail ? `移好 ${n} 項，${fail} 項失敗` : `已把 ${n} 項移到今天 ✦`);
  await reload();
  fetchOverdue();
}

/* ═════════ 色系與深淺色 ═════════ */
const mq = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = localStorage.getItem('mycal-theme') || 'd';
  let m = localStorage.getItem('mycal-mode') || 'auto';
  if (m === 'auto') m = mq.matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.mode = m;
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg);
}
mq.addEventListener?.('change', () => { if ((localStorage.getItem('mycal-mode') || 'auto') === 'auto') applyTheme(); });
function toggleThemePanel() {
  const pop = $('#pop');
  if (pop.dataset.kind === 'theme' && pop.innerHTML) { pop.innerHTML = ''; return; }
  pop.dataset.kind = 'theme';
  const t = localStorage.getItem('mycal-theme') || 'd';
  const m = localStorage.getItem('mycal-mode') || 'auto';
  pop.innerHTML = `<div class="popover"><h3>色系</h3>
    <div class="themes">${THEMES.map(x => `<button class="th ${x.id === t ? 'on' : ''}" data-theme-pick="${x.id}"><span class="sws">${x.sw.map(c => `<i style="background:${c}"></i>`).join('')}</span><b>${x.name}</b></button>`).join('')}</div>
    <h3>深淺色</h3>
    <div class="modes">${[['light', '淺色'], ['dark', '深色'], ['auto', '跟隨系統']].map(([v, l]) => `<button class="${v === m ? 'on' : ''}" data-mode-pick="${v}">${l}</button>`).join('')}</div>
    <h3 style="margin-top:16px">Google 連線</h3>
    ${scriptConn()
      ? '<div class="conn ok">已連上小幫手 ✓　不用再登入</div>'
      : `<div class="conn"><input id="conncode" placeholder="貼上連線碼" autocomplete="off"><button class="btn primary" data-act="save-conn">連線</button></div>`}
    </div>`;
}

function toggleCalendars() {
  const pop = $('#pop');
  if (pop.dataset.kind === 'cal' && pop.innerHTML) { pop.innerHTML = ''; return; }
  pop.dataset.kind = 'cal';
  const rows = S.calendars.map(c => `<div class="cal-row" style="--c:${soften(c.color)}">
      <input type="checkbox" data-vis="${esc(c.id)}" ${S.hidden.has(c.id) ? '' : 'checked'}>
      <span class="sw"></span><span class="n">${esc(c.name)}</span>
      ${c.writable ? `<label class="def"><input type="radio" name="defcal" data-def="${esc(c.id)}" ${c.id === S.defaultCal ? 'checked' : ''}>預設</label>` : '<span class="def">唯讀</span>'}
    </div>`).join('');
  pop.innerHTML = `<div class="popover"><h3>顯示哪些日曆 · 新增時放在「預設」</h3>${rows}</div>`;
}
$('#pop').addEventListener('change', e => {
  const v = e.target.dataset.vis, d = e.target.dataset.def;
  if (v) { e.target.checked ? S.hidden.delete(v) : S.hidden.add(v); localStorage.setItem(LS.hidden, JSON.stringify([...S.hidden])); renderGrid(); renderChips(); }
  if (d) { S.defaultCal = d; localStorage.setItem(LS.def, d); }
});

/* ═════════ 通知（網頁開著時） ═════════ */
const notifyOn = () => localStorage.getItem(LS.notify) === '1' && 'Notification' in window && Notification.permission === 'granted';
function paintBell() { $('[data-act=notify]').classList.toggle('on', notifyOn()); }
async function toggleNotify() {
  if (!('Notification' in window)) return toast('這個瀏覽器不支援通知');
  if (notifyOn()) { localStorage.setItem(LS.notify, '0'); paintBell(); return toast('已關閉通知'); }
  const p = await Notification.requestPermission();
  if (p !== 'granted') return toast('瀏覽器沒有允許通知，要到瀏覽器設定打開');
  localStorage.setItem(LS.notify, '1'); paintBell();
  toast('已開啟：有時間的行程，開始前 10 分鐘會通知你');
  fetchUpcoming();
}
async function fetchUpcoming() {
  if (!notifyOn() || !S.store) return;
  try { S.upcoming = await S.store.listEvents(S.calendars.map(c => c.id), new Date(), new Date(Date.now() + 36e5)); } catch {}
}
function checkNotify() {
  if (!notifyOn()) return;
  const sent = new Set(JSON.parse(localStorage.getItem(LS.sent) || '[]'));
  const now = Date.now();
  for (const e of S.upcoming) {
    if (e.allDay || e.done || S.hidden.has(e.calendarId)) continue;
    const k = e.key + '@' + +e.start;
    const left = e.start - now;
    if (left <= 10 * 6e4 && left > -6e4 && !sent.has(k)) {
      new Notification(e.title, { body: `${hm(e.start)} 開始`, tag: k, icon: 'icon.svg' });
      sent.add(k);
    }
  }
  localStorage.setItem(LS.sent, JSON.stringify([...sent].slice(-200)));
}

/* ═════════ 提示 ═════════ */
let toastT;
function toast(msg, actionLabel, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ''}`;
  if (actionLabel) t.querySelector('button').onclick = () => { t.classList.remove('show'); action(); };
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), actionLabel ? 6000 : 2600);
}

/* ═════════ 事件綁定 ═════════ */
function go(delta) {
  const t = new Date();
  if (S.view === 'week') {
    S.weekStart = delta === 0 ? addDays(startOfDay(t), -t.getDay()) : addDays(S.weekStart, 7 * delta);
    const mid = addDays(S.weekStart, 3);
    S.cursor = new Date(mid.getFullYear(), mid.getMonth(), 1);
    S.scrolled = null;
  } else {
    S.cursor = delta === 0 ? new Date(t.getFullYear(), t.getMonth(), 1)
      : new Date(S.cursor.getFullYear(), S.cursor.getMonth() + delta, 1);
  }
  S.dir = delta;
  S.events = [];
  if (useInline()) S.openDay = null;           // 讓 ensureInlineDay 重選
  renderGrid(true);
  reload({ animate: true });
}

document.addEventListener('click', e => {
  if (S.suppressClick) { S.suppressClick = false; return; }   // 剛拖完，不要當成點擊
  if (S.moveKey) {                              // 手機「搬移模式」：點日期就搬過去
    const dc = e.target.closest('.dcell');
    const ev = findEv(S.moveKey);
    if (dc && ev) { endMoveMode(); moveOrCopy(ev, parseYmd(dc.dataset.date), false); return; }
    if (e.target.closest('#movebar') || !e.target.closest('#grid')) { endMoveMode(); return; }
    return;
  }
  const act = e.target.closest('[data-act]')?.dataset.act;
  // 彈窗：點背景或取消才關
  if (act === 'close-modal' && e.target === e.target.closest('.wrap')) return closeModal();
  if (act === 'close-modal-btn') return closeModal();
  const gt = e.target.closest('[data-goto]');
  if (gt) return gotoDate(gt.dataset.goto);
  if (act === 'overdue' && e.target.closest('#modal')) { closeModal(); return moveOverdue(); }
  if (act === 'close-left') return closeLeft();
  if (act === 'overdue' && e.target.closest('#lpanel')) { closeLeft(); return moveOverdue(); }
  const oa = e.target.closest('[data-od-act]');
  if (oa) return overdueOne(oa.closest('[data-od]').dataset.od, oa.dataset.odAct);
  if (e.target.closest('#modal, #confirm')) return;
  if (!e.target.closest('#pop, [data-act=calendars], [data-act=theme]')) $('#pop').innerHTML = '';
  const tp = e.target.closest('[data-theme-pick]'), mp = e.target.closest('[data-mode-pick]');
  if (tp || mp) {
    if (tp) localStorage.setItem('mycal-theme', tp.dataset.themePick);
    if (mp) localStorage.setItem('mycal-mode', mp.dataset.modePick);
    applyTheme(); $('#pop').innerHTML = ''; toggleThemePanel();
    return;
  }

  switch (act) {
    case 'prev': return go(-1);
    case 'next': return go(1);
    case 'today': return go(0);
    case 'view-month': case 'view-week': return setView(act.slice(5));
    case 'add': return openEditor({ date: S.openDay || ymd(new Date()) });
    case 'sync': reload(); fetchUpcoming(); return toast('已重新同步');
    case 'notify': return toggleNotify();
    case 'calendars': return toggleCalendars();
    case 'theme': return toggleThemePanel();
    case 'overdue': closeModal(); return moveOverdue();
    case 'overdue-list': return openOverdue();
    case 'search': return openSearch();
    case 'review': return openReview();
    case 'save-conn': {
      const v = ($('#conncode')?.value || '').trim().replace(/^.*#connect=/, '');
      if (!v) return;
      location.hash = 'connect=' + v;      // 交給啟動時的連線連結處理
      return location.reload();
    }
    case 'today-panel': {
      if (S.cursor.getMonth() !== new Date().getMonth()) go(0);
      const t = ymd(new Date());
      if (useInline()) return setDayFull(!(S.dayFull && S.openDay === t), t);   // 手機：點今天＝整頁展開，再點收合
      return openDay(t);
    }
    case 'day-full': return setDayFull(!S.dayFull, S.openDay);
    case 'close-drawer': return closeDrawer();
  }
  const chip = e.target.closest('[data-chip]');
  if (chip) return toggleCal(chip.dataset.chip);
  const keyEl = e.target.closest('[data-key]');
  if (keyEl) {
    const ev = findEv(keyEl.dataset.key);
    if (!ev) return;
    if (keyEl.classList.contains('meet')) {   // 會議   // 會議：不在這裡改，直接開 Google 日曆
      if (ev.link) window.open(ev.link, '_blank', 'noopener');
      return;
    }
    if (isRO(ev)) {                          // 唯讀（節日）：不能打勾、刪除、編輯，點了就打開那天
      if (keyEl.classList.contains('bar')) openDay(ymd(startOfDay(ev.start)));
      return;
    }
    if (act === 'toggle') return toggleDone(ev);
    if (act === 'del') return deleteEv(ev);
    return openEditor({ ev });
  }
  const col = e.target.closest('.wv-col');           // 週檢視：點空白時段 → 新增那個時間
  if (col) {
    const y = e.clientY - col.getBoundingClientRect().top;
    const h = Math.max(0, Math.min(23, Math.floor(y / HOUR)));
    return openEditor({ date: col.dataset.date, time: `${pad(h)}:00` });
  }
  const dateEl = e.target.closest('#grid [data-date]');
  if (dateEl) return openDay(dateEl.dataset.date);
});

function setView(v) {
  if (v === S.view) return;
  const t = new Date();
  if (v === 'week') {
    const inMonth = S.cursor.getMonth() === t.getMonth() && S.cursor.getFullYear() === t.getFullYear();
    const ref = inMonth ? t : S.cursor;
    S.weekStart = addDays(startOfDay(ref), -ref.getDay());
    S.scrolled = null;
  } else {
    const mid = addDays(S.weekStart, 3);
    S.cursor = new Date(mid.getFullYear(), mid.getMonth(), 1);
  }
  S.view = v;
  localStorage.setItem('mycal-view', v);
  S.dir = 0; S.events = [];
  renderGrid(true);
  reload({ animate: true });
}

document.addEventListener('submit', e => {
  const f = e.target.closest('.quick');
  if (!f) return;
  e.preventDefault();
  const input = f.q;
  const v = input.value;
  input.value = '';
  const nb = f.querySelector('.nlp'); if (nb) nb.hidden = true;
  quickAdd(f.dataset.date, v, S.quickKind || 'work');
});
document.addEventListener('click', e => {        // 工作／私人切換、展開已完成
  if (e.target.closest('[data-act=fold-done]')) { S.showDone = !S.showDone; renderDrawer(); return; }
  const k = e.target.closest('[data-kind-toggle]');
  if (!k) return;
  const order = ['work', 'pv', 'note'];
  S.quickKind = order[(order.indexOf(S.quickKind || 'work') + 1) % 3];
  const f = k.closest('.quick');
  k.textContent = KINDS[S.quickKind][0];
  k.className = 'kt ' + S.quickKind;
  f.q.placeholder = KINDS[S.quickKind][1];
  f.q.focus();
});

// 打字時即時顯示「會排到哪天幾點」
document.addEventListener('input', e => {
  const f = e.target.closest?.('.quick');
  if (!f || e.target.name !== 'q') return;
  const box = f.querySelector('.nlp');
  const r = parseNL(e.target.value, parseYmd(f.dataset.date));
  if (!e.target.value.trim() || (!r.explicitDate && !r.time)) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<span>→</span> <b>${esc(describeNL(r))}</b> <i>${esc(r.title || '（還沒有標題）')}</i>`;
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if ($('#confirm').innerHTML) return $('#confirm').click();
    if ($('#modal').innerHTML) return closeModal();
    if ($('#pop').innerHTML) return ($('#pop').innerHTML = '');
    if ($('#lpanel').classList.contains('open')) return closeLeft();
    if (S.openDay) return closeDrawer();
  }
  const drawerOpen = $('#drawer').classList.contains('open');
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || $('#modal').innerHTML || drawerOpen) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (k === 'ArrowLeft') go(-1);
  else if (k === 'ArrowRight') go(1);
  else if (k === 't') go(0);
  else if (k === 'n') openEditor({ date: S.openDay || ymd(new Date()) });
  else if (k === 'w') setView('week');
  else if (k === 'm') setView('month');
  else if (k === 'r') openReview();
  else if (k === '/') { e.preventDefault(); openSearch(); }
  else if (k === '?') showKeys();
});

/* ═════════ 每週回顧 ═════════ */
async function openReview() {
  const t = startOfDay(new Date());
  const ws = addDays(t, -t.getDay()), we = addDays(ws, 7);
  const m = openModal(`<div class="modal review"><div class="rv-load">整理這週的資料…</div></div>`);
  let all = [];
  try { all = await S.store.listEvents(S.calendars.map(c => c.id), addDays(ws, -7), addDays(ws, 14)); }
  catch (err) { m.innerHTML = `<p>讀不到資料：${esc(err.message)}</p>`; return; }
  if (!$('#modal .review')) return;
  const vis = all.filter(e => !S.hidden.has(e.calendarId) && !isRO(e));
  const tasksIn = (a, b) => vis.filter(e => isTask(e) && e.start >= a && e.start < b);
  const wk = tasksIn(ws, we), prev = tasksIn(addDays(ws, -7), ws), next = tasksIn(we, addDays(we, 7)).sort((a, b) => a.start - b.start);
  const done = wk.filter(e => e.done).length, pct = wk.length ? Math.round(done / wk.length * 100) : 0;
  const prevPct = prev.length ? Math.round(prev.filter(e => e.done).length / prev.length * 100) : null;
  const meets = vis.filter(e => isMeeting(e) && e.start >= ws && e.start < we);
  const mh = Math.round(meets.reduce((a, e) => a + (e.end - e.start), 0) / 36e5 * 10) / 10;
  const late = (S.overdue || []).slice().sort((a, b) => a.start - b.start);
  const maxDay = Math.max(1, ...[...Array(7)].map((_, i) => wk.filter(e => +startOfDay(e.start) === +addDays(ws, i)).length));
  const bars = [...Array(7)].map((_, i) => {
    const d = addDays(ws, i), list = wk.filter(e => +startOfDay(e.start) === +d), dn = list.filter(e => e.done).length;
    return `<div class="rv-day ${+d === +t ? 'today' : ''}" title="${md(d)}：完成 ${dn} / ${list.length}">
      <div class="rv-col"><i class="left" style="height:${(list.length - dn) / maxDay * 100}%"></i><i class="done" style="height:${dn / maxDay * 100}%"></i></div>
      <b>${list.length ? `${dn}/${list.length}` : '–'}</b><span>${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][i]}</span></div>`;
  }).join('');
  const diff = prevPct == null ? '' : pct - prevPct;
  const lateRows = late.slice(0, 5).map(e => `<button class="sr" data-goto="${ymd(startOfDay(e.start))}" style="--c:${colorOf(e)}">
      <span class="sd">${md(e.start)}<small>拖了 ${dayDiff(e.start, t)} 天</small></span><i></i><span class="st">${esc(e.title)}</span><span class="sm"></span></button>`).join('');
  const nextRows = next.slice(0, 8).map(e => `<button class="sr" data-goto="${ymd(startOfDay(e.start))}" style="--c:${colorOf(e)}">
      <span class="sd">${md(e.start)}<small>週${WD[e.start.getDay()]}</small></span><i></i><span class="st">${esc(e.title)}</span><span class="sm">${e.allDay ? '' : hm(e.start)}</span></button>`).join('');
  m.innerHTML = `
    <header class="rv-h"><div><div class="rv-t">This Week</div><div class="rv-r">${MON3[ws.getMonth()]} ${ws.getDate()} – ${MON3[addDays(we, -1).getMonth()]} ${addDays(we, -1).getDate()}</div></div>
      <button class="x" data-act="close-modal-btn" aria-label="關閉">✕</button></header>
    <div class="rv-stats">
      <div><span>完成</span><b>${done}<small>/ ${wk.length}</small></b><em>${pct}%</em></div>
      <div><span>比上週</span><b class="${diff === '' ? '' : diff >= 0 ? 'up' : 'down'}">${diff === '' ? '–' : (diff >= 0 ? '+' : '') + diff}<small>${diff === '' ? '' : '%'}</small></b><em>上週 ${prevPct ?? '–'}${prevPct == null ? '' : '%'}</em></div>
      <div><span>會議</span><b>${meets.length}<small>場</small></b><em>約 ${mh} 小時</em></div>
    </div>
    <div class="rv-chart">${bars}</div>
    ${late.length ? `<div class="ssec">拖最久的 · ${late.length}</div>${lateRows}
      <div class="rv-act"><button class="od" data-act="overdue">全部移到今天</button></div>` : '<div class="ssec">拖最久的</div><div class="shint">沒有逾期的待辦，太棒了 ✦</div>'}
    <div class="ssec">下週 · ${next.length}</div>${nextRows || '<div class="shint">下週還沒有待辦</div>'}`;
}

/* ═════════ 快速鍵說明 ═════════ */
function showKeys() {
  const keys = [['N', '新增待辦'], ['T', '回到今天'], ['← →', '上一個／下一個月（週）'], ['M', '月檢視'], ['W', '週檢視'],
    ['/', '搜尋'], ['R', '每週回顧'], ['Esc', '關閉視窗'], ['?', '顯示這個說明']];
  openModal(`<div class="modal keys"><h2>快速鍵</h2><ul>${keys.map(([a, b]) => `<li><kbd>${a}</kbd><span>${b}</span></li>`).join('')}</ul>
    <div class="actions"><span class="grow"></span><button class="btn" data-act="close-modal-btn">好</button></div></div>`);
}

/* ═════════ 搜尋：前後一年內的待辦和行程 ═════════ */
let searchT, searchSeq = 0;
function openSearch() {
  const m = openModal(`<div class="modal search">
    <div class="sbar"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <input id="sq" placeholder="搜尋待辦，例：郭律、週報" autocomplete="off" enterkeyhint="search"></div>
    <div class="sres"><div class="shint">前後一年內的待辦和行程都找得到</div></div></div>`);
  const inp = $('#sq', m);
  setTimeout(() => inp.focus(), 30);
  inp.addEventListener('input', () => { clearTimeout(searchT); searchT = setTimeout(() => runSearch(inp.value.trim()), 350); });
}
async function runSearch(q) {
  const box = $('#modal .sres');
  if (!box) return;
  if (!q) { box.innerHTML = '<div class="shint">前後一年內的待辦和行程都找得到</div>'; return; }
  const seq = ++searchSeq;
  box.innerHTML = '<div class="shint">搜尋中…</div>';
  const t = startOfDay(new Date());
  let list = [];
  try { list = await S.store.listEvents(S.calendars.map(c => c.id), addDays(t, -365), addDays(t, 366), q); }
  catch (err) { if (seq === searchSeq) box.innerHTML = `<div class="shint">搜尋失敗：${esc(err.message)}</div>`; return; }
  if (seq !== searchSeq || !$('#modal .sres')) return;
  list = list.filter(e => !S.hidden.has(e.calendarId));
  if (!list.length) { box.innerHTML = `<div class="shint">找不到「${esc(q)}」</div>`; return; }
  const up = list.filter(e => lastDay(e) >= t).sort((a, b) => a.start - b.start);
  const past = list.filter(e => lastDay(e) < t).sort((a, b) => b.start - a.start);
  const hl = s => esc(s).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), m => `<mark>${m}</mark>`);
  const row = e => `<button class="sr ${e.done ? 'done' : ''}" data-goto="${ymd(startOfDay(e.start))}" style="--c:${colorOf(e)}">
      <span class="sd">${md(e.start)}<small>週${WD[e.start.getDay()]}</small></span><i></i>
      <span class="st">${hl(e.title)}</span><span class="sm">${e.allDay ? '' : hm(e.start)}${isMeeting(e) ? ' · 會議' : ''}</span></button>`;
  box.innerHTML = (up.length ? `<div class="ssec">接下來 · ${up.length}</div>${up.slice(0, 40).map(row).join('')}` : '')
    + (past.length ? `<div class="ssec">過去 · ${past.length}</div>${past.slice(0, 40).map(row).join('')}` : '');
}
function gotoDate(dateStr) {                  // 跳到某一天並打開那天
  const d = parseYmd(dateStr);
  closeModal();
  closeLeft();
  if (S.view === 'week') S.weekStart = addDays(d, -d.getDay());
  S.cursor = new Date(d.getFullYear(), d.getMonth(), 1);
  S.events = [];
  S.dir = 0;
  S.scrolled = null;
  S.openDay = dateStr;
  renderGrid(true);
  reload({ animate: true }).then(() => openDay(dateStr));
}

// 拖曳：直接拖 = 移動；按住 Option（Alt）拖 = 複製
let dragKey = null;
const grid = $('#grid');
grid.addEventListener('dragstart', e => {
  const bar = e.target.closest('.bar');
  if (!bar) return;
  dragKey = bar.dataset.key;
  e.dataTransfer.setData('text/plain', dragKey);
  e.dataTransfer.effectAllowed = 'copyMove';
  requestAnimationFrame(() => bar.classList.add('dragging'));
});
function cellAt(e) {
  const week = e.target.closest('.week');
  if (!week) return null;
  const r = week.getBoundingClientRect();
  const col = Math.min(6, Math.max(0, Math.floor((e.clientX - r.left) / r.width * 7)));
  return week.querySelector('.c' + col);
}
let dropCell = null;
grid.addEventListener('dragover', e => {
  if (!dragKey) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = e.altKey ? 'copy' : 'move';
  const c = cellAt(e);
  if (c !== dropCell) { dropCell?.classList.remove('drop'); dropCell = c; c?.classList.add('drop'); }
});
grid.addEventListener('drop', e => {
  e.preventDefault();
  const c = cellAt(e);
  const ev = findEv(dragKey);
  dropCell?.classList.remove('drop'); dropCell = null; dragKey = null;
  if (c && ev) moveOrCopy(ev, parseYmd(c.dataset.date), e.altKey);
});
grid.addEventListener('dragend', () => {
  dropCell?.classList.remove('drop'); dropCell = null; dragKey = null;
  grid.querySelectorAll('.dragging').forEach(b => b.classList.remove('dragging'));
});

let resizeT;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => {
  if (!useInline() && !WIDGET && !$('#drawer').classList.contains('open')) S.openDay = null;   // 從手機寬度變回電腦寬度
  renderGrid();
}, 120); });
// 從手機、Google、AI 改過的東西，回到這頁就會更新
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.store && S.calendars.length) { S.odDirty = true; reload(); fetchUpcoming(); } });
setInterval(() => { if (!document.hidden && S.calendars.length) reload(); }, 2 * 6e4);
setInterval(fetchUpcoming, 5 * 6e4);
setInterval(checkNotify, 30e3);

/* ═════════ 登入與啟動 ═════════ */
// 上次的日曆和行程先存著：憑證過期時也能立刻看到畫面
function saveCache() {
  if (S.mode !== 'google') return;   // 小幫手模式 mode 也是 google
  try {
    localStorage.setItem('mycal-cache', JSON.stringify({
      calendars: S.calendars,
      events: S.events.map(e => ({ ...e, start: +e.start, end: +e.end })),
    }));
  } catch {}
}
function loadCache() {
  try {
    const c = JSON.parse(localStorage.getItem('mycal-cache'));
    if (!c || !c.calendars?.length) return false;
    S.calendars = c.calendars;
    S.events = (c.events || []).map(e => ({ ...e, start: new Date(e.start), end: new Date(e.end) }));
    return true;
  } catch { return false; }
}

// 續期：在使用者點畫面的那一下請 Google 發新憑證（已同意過 → 小視窗一閃就關）
let tokenWaiters = [];
function settleToken(err) {
  const ws = tokenWaiters; tokenWaiters = [];
  ws.forEach(w => (err ? w.reject(err) : w.resolve()));
}
function requestToken(prompt = '') {
  return new Promise((resolve, reject) => {
    tokenWaiters.push({ resolve, reject });
    const hint = localStorage.getItem('mycal-hint');
    S.tokenClient.requestAccessToken(hint ? { prompt, login_hint: hint } : { prompt });
  });
}
function tokenLeft() {
  try { const t = JSON.parse(localStorage.getItem(LS.token)); return t ? t.exp - Date.now() : -1; } catch { return -1; }
}
function showAuthPill() {
  let p = $('#authpill');
  if (!p) {
    p = document.createElement('button');
    p.id = 'authpill';
    p.innerHTML = '<span>↻</span> 點一下畫面就會繼續同步';
    document.body.appendChild(p);
  }
  p.hidden = false;
}
function hideAuthPill() { const p = $('#authpill'); if (p) p.hidden = true; }

// 別的視窗續期成功 → 這個視窗也跟著恢復
window.addEventListener('storage', e => {
  if (e.key !== LS.token || !e.newValue || S.mode !== 'google' || S.viaScript) return;
  try {
    const t = JSON.parse(e.newValue);
    if (!t || t.exp <= Date.now()) return;
    S.store.setToken(t.t);
    if (S.needAuth) {
      S.needAuth = false;
      hideAuthPill();
      if (!S.booted) boot(); else reload();
    }
  } catch {}
});

document.addEventListener('pointerdown', () => {
  if (S.mode !== 'google' || S.viaScript || !S.tokenClient || S.refreshing) return;
  if (!localStorage.getItem('mycal-signed')) return;
  if (!S.needAuth && tokenLeft() > 5 * 6e4) return;      // 還很新，不用續
  S.refreshing = true;
  $('#authpill')?.classList.add('busy');
  requestToken('')
    .then(() => { if (!S.booted) boot(); else reload(); })
    .catch(() => { S.needAuth = tokenLeft() <= 0; if (S.needAuth) showAuthPill(); })
    .finally(() => { S.refreshing = false; $('#authpill')?.classList.remove('busy'); });
}, true);

function showGate(msg) {
  const g = $('#gate');
  g.hidden = false;
  g.innerHTML = `<div class="gate-card"><p class="big">我的日曆</p><p>${esc(msg)}</p><button class="btn" style="height:42px;padding:0 22px" id="signin">連接 Google 日曆</button></div>`;
  g.querySelector('.gate-card p:not(.big)').insertAdjacentHTML('afterend', `<div class="conn"><input id="conncode" placeholder="貼上連線碼" aria-label="連線碼" autocomplete="off"><button class="btn primary" data-act="save-conn">連線</button></div><p class="gate-or">沒有連線碼時，才用下面的方式</p>`);
  $('#signin').onclick = () => S.tokenClient?.requestAccessToken({ prompt: localStorage.getItem('mycal-signed') ? '' : 'consent' });
}

async function boot() {
  $('#gate').hidden = true;
  try { S.calendars = await S.store.listCalendars(); } catch (err) { return handleErr(err); }
  S.booted = true;
  const me = S.calendars.find(c => c.primary);
  if (me && me.id.includes('@')) localStorage.setItem('mycal-hint', me.id);   // 多帳號時直接選這個
  const w = writableCals();
  if (!w.some(c => c.id === S.defaultCal)) S.defaultCal = (w.find(c => c.primary) || w[0])?.id || null;
  renderChips();
  if (WIDGET) showToday();
  renderGrid(true);
  await reload({ animate: false });
  paintBell();
  fetchUpcoming();
}

function waitForGoogle() {
  return new Promise((resolve, reject) => {
    let n = 0;
    const t = setInterval(() => {
      if (window.google?.accounts?.oauth2) { clearInterval(t); resolve(); }
      else if (++n > 100) { clearInterval(t); reject(new Error('Google 登入元件載入失敗，檢查網路後重新整理')); }
    }, 100);
  });
}

async function start() {
  applyTheme();
  renderTitle();
  if (S.mode === 'demo') {
    S.store = new DemoStore();
    const b = $('#banner');
    b.hidden = false;
    b.textContent = '示範模式：資料只存在這個瀏覽器裡。填好 config.js 的 Google 用戶端 ID 後，就會改成讀寫你的 Google 日曆。';
    return boot();
  }
  const linked = takeConnectLink();
  if (S.connMsg) setTimeout(() => toast(S.connMsg), 600);
  const sc = scriptConn();
  if (sc) {                                    // 走小幫手：不需要 Google 登入、不會過期
    S.viaScript = true;
    S.store = new ScriptStore(sc.u, sc.k);
    if (loadCache()) { renderChips(); if (WIDGET) showToday(); renderGrid(true); }
    if (linked) toast('已連上小幫手，之後不用再登入');
    return boot();
  }
  S.store = new GoogleStore();
  try { await waitForGoogle(); } catch (err) { return showGate(err.message); }
  S.tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CFG.googleClientId,
    scope: 'https://www.googleapis.com/auth/calendar',
    callback: resp => {
      if (resp.error) {
        settleToken(resp);
        if (!localStorage.getItem('mycal-signed')) showGate('沒有連上：' + resp.error);
        return;
      }
      const exp = Date.now() + (resp.expires_in - 60) * 1000;
      localStorage.setItem(LS.token, JSON.stringify({ t: resp.access_token, exp }));
      localStorage.setItem('mycal-signed', '1');
      S.store.setToken(resp.access_token);
      S.needAuth = false;
      hideAuthPill();
      const first = !tokenWaiters.length;     // 從登入畫面來的
      settleToken();
      if (first) boot();
    },
    error_callback: err => settleToken(err),   // 小視窗被擋或被關掉
  });
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LS.token)); } catch {}
  if (saved && saved.exp > Date.now()) { S.store.setToken(saved.t); boot(); }
  else if (localStorage.getItem('mycal-signed')) {
    // 登入過、只是憑證過期：先秀上次的畫面，點一下就續期
    S.needAuth = true;
    if (loadCache()) { renderChips(); if (WIDGET) showToday(); renderGrid(true); paintBell(); }
    showAuthPill();
  }
  else showGate('連上之後，這裡的待辦會跟你的 Google 日曆、手機同步。');
}

// 小視窗過了午夜自動換到新的一天
setInterval(() => { if (WIDGET && S.booted && S.openDay !== ymd(new Date())) { showToday(); reload(); } }, 60e3);
// 安裝成 App 用的離線殼層
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

start();
})();
