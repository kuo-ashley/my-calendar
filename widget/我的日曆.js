// 我的日曆 · iPhone 小工具（Scriptable）
// 讀 iPhone「行事曆」裡的 Google 日曆，畫成跟網頁版一樣的樣子。
// 大：整個月＋今天清單｜中：大日期＋今天清單｜小：日期＋今天還剩幾項
// 點小工具會打開網頁版日曆。

const APP_URL = "https://kuo-ashley.github.io/my-calendar/";
// 只想顯示某些日曆就把名稱填進來，例如 ["我的日曆"]；留空 = 全部
const ONLY_CALENDARS = [];
// 不想顯示的日曆（例如生日、節日）
const SKIP_CALENDARS = ["生日", "Birthdays", "Siri 建議"];

// ── 色系：霧藍墨藍（淺色／深色自動切換）──
const dyn = (l, d) => Color.dynamic(new Color(l), new Color(d));
const C = {
  bgTop: dyn("#f4f7fb", "#1a2230"),
  bgBot: dyn("#e2eaf4", "#10151d"),
  ink: dyn("#1f2a3a", "#e6ecf4"),
  mute: dyn("#7d8798", "#8995a8"),
  dim: dyn("#b3bbc8", "#4b5668"),
  accent: dyn("#2f4a6b", "#8fb0d8"),
  onAccent: dyn("#ffffff", "#111111"),
  soft: dyn("#dce6f2", "#22324a"),
  line: dyn("#d6dfea", "#26303e"),
  good: dyn("#3c8f6b", "#7cc4a0"),
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WDE = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SERIF_I = (s) => new Font("Georgia-Italic", s);
const SERIF = (s) => new Font("Georgia", s);

// ── 日期小工具 ──
const sod = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const pad = (n) => String(n).padStart(2, "0");
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// ── 讀資料 ──
const now = new Date();
const today = sod(now);
const y = now.getFullYear(), m = now.getMonth();
const first = new Date(y, m, 1);
const gridStart = addDays(first, -first.getDay());
const weeks = Math.ceil((first.getDay() + new Date(y, m + 1, 0).getDate()) / 7);
const gridEnd = addDays(gridStart, weeks * 7);

let cals = await Calendar.forEvents();
cals = cals.filter((c) => !SKIP_CALENDARS.includes(c.title));
if (ONLY_CALENDARS.length) cals = cals.filter((c) => ONLY_CALENDARS.includes(c.title));
const fetchEnd = new Date(Math.max(+gridEnd, +addDays(today, 3)));
const raw = cals.length ? await CalendarEvent.between(gridStart, fetchEnd, cals) : [];

const events = raw.map((e) => {
  const done = /^✓\s?/.test(e.title || "");
  const start = e.startDate, end = e.endDate;
  const last = sod(new Date(Math.max(+start, +end - 1)));   // 最後一天（結束時間往前一點，避免多算一天）
  return {
    title: (e.title || "（無標題）").replace(/^✓\s?/, ""),
    done, allDay: e.isAllDay, start, end, first: sod(start), last,
    color: e.calendar.color,
  };
});
const onDay = (d) => events.filter((e) => e.first <= d && e.last >= d);
const sortDay = (a, b) => (a.done - b.done) || (b.allDay - a.allDay) || (a.start - b.start);
const todays = onDay(today).sort(sortDay);
const left = todays.filter((e) => !e.done).length;

// ── 共用：背景與一列清單 ──
function base() {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [C.bgTop, C.bgBot];
  g.locations = [0, 1];
  w.backgroundGradient = g;
  w.url = APP_URL;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60e3);
  return w;
}
function agendaRow(parent, e, small = false) {
  const r = parent.addStack();
  r.layoutHorizontally();
  r.centerAlignContent();
  const tm = r.addText(e.allDay ? "全天" : hm(e.start));
  tm.font = e.allDay ? Font.systemFont(small ? 9 : 10) : Font.mediumSystemFont(small ? 10 : 11);
  tm.textColor = e.done ? C.dim : e.allDay ? C.mute : C.accent;
  tm.lineLimit = 1;
  r.addSpacer(4);
  const tmBox = r; // 時間欄固定寬度
  const bar = r.addStack();
  bar.size = new Size(3, small ? 13 : 15);
  bar.cornerRadius = 1.5;
  bar.backgroundColor = e.done ? C.dim : e.color;
  r.addSpacer(7);
  const t = r.addText((e.done ? "✓ " : "") + e.title);
  t.font = Font.systemFont(small ? 11 : 12);
  t.textColor = e.done ? C.dim : C.ink;
  t.lineLimit = 1;
  r.addSpacer();
  return r;
}
// 今天的清單；還有空位就接著列明天、後天還沒做的
function agenda(parent, budget, small = false) {
  let used = 0;
  const moreText = (n) => {
    parent.addSpacer(3);
    const t = parent.addText(`還有 ${n} 項`);
    t.font = Font.systemFont(10);
    t.textColor = C.mute;
  };
  if (!todays.length) {
    const t = parent.addText("今天沒有待辦，好好休息 ✦");
    t.font = Font.systemFont(11);
    t.textColor = C.mute;
    used = 1;
  } else {
    const n = Math.min(todays.length, budget);
    todays.slice(0, n).forEach((e, i) => { if (i) parent.addSpacer(small ? 4 : 5); agendaRow(parent, e, small); });
    used = n;
    if (todays.length > n) return moreText(todays.length - n);
  }
  for (let k = 1; k <= 2; k++) {
    const d = addDays(today, k);
    const list = onDay(d).filter((e) => !e.done).sort(sortDay);
    if (!list.length) continue;
    if (budget - used < 2) break;            // 至少要放得下標題＋一項
    parent.addSpacer(small ? 7 : 9);
    const h = parent.addStack();
    h.layoutHorizontally();
    h.bottomAlignContent();
    const a = h.addText(k === 1 ? "Tomorrow" : WDE[d.getDay()]);
    a.font = SERIF_I(small ? 11 : 12);
    a.textColor = C.mute;
    h.addSpacer(4);
    const b = h.addText(`· ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`);
    b.font = Font.systemFont(small ? 9 : 10);
    b.textColor = C.dim;
    used += 1;
    parent.addSpacer(small ? 4 : 5);
    const n = Math.min(list.length, budget - used);
    list.slice(0, n).forEach((e, i) => { if (i) parent.addSpacer(small ? 4 : 5); agendaRow(parent, e, small); });
    used += n;
    if (list.length > n) return moreText(list.length - n);
  }
}

// ── 大：整個月 ──
function large() {
  const w = base();
  w.setPadding(14, 16, 12, 16);

  const head = w.addStack();
  head.layoutHorizontally();
  head.bottomAlignContent();
  const mt = head.addText(MONTHS[m]);
  mt.font = SERIF_I(24);
  mt.textColor = C.ink;
  head.addSpacer(6);
  const yt = head.addText(String(y));
  yt.font = SERIF(24);
  yt.textColor = C.dim;
  head.addSpacer();
  const lt = head.addText(left ? `今天還剩 ${left} 項` : todays.length ? "今天都完成了" : "");
  lt.font = Font.mediumSystemFont(10);
  lt.textColor = left ? C.mute : C.good;

  w.addSpacer(8);

  // 星期列：淡藍底
  const dow = w.addStack();
  dow.layoutHorizontally();
  dow.backgroundColor = C.soft;
  dow.cornerRadius = 7;
  dow.setPadding(3, 0, 3, 0);
  ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].forEach((d, i) => {
    const c = dow.addStack();
    c.size = new Size(0, 12);
    c.layoutHorizontally();
    c.addSpacer();
    const t = c.addText(d);
    t.font = Font.mediumSystemFont(7.5);
    t.textColor = i === 0 || i === 6 ? C.mute : C.accent;
    c.addSpacer();
    if (i < 6) dow.addSpacer(0);
  });

  w.addSpacer(4);

  const cellH = weeks > 5 ? 22 : 25;
  for (let r = 0; r < weeks; r++) {
    const row = w.addStack();
    row.layoutHorizontally();
    for (let c = 0; c < 7; c++) {
      const d = addDays(gridStart, r * 7 + c);
      const cell = row.addStack();
      cell.layoutVertically();
      cell.size = new Size(0, cellH);
      cell.centerAlignContent();

      const numRow = cell.addStack();
      numRow.layoutHorizontally();
      numRow.addSpacer();
      const isToday = +d === +today;
      const numBox = numRow.addStack();
      numBox.size = new Size(18, 15);
      numBox.cornerRadius = 7.5;
      numBox.centerAlignContent();
      if (isToday) numBox.backgroundColor = C.accent;
      const nt = numBox.addText(String(d.getDate()));
      nt.font = isToday ? Font.semiboldSystemFont(9.5) : Font.systemFont(9.5);
      nt.textColor = isToday ? C.onAccent : d.getMonth() !== m ? C.dim : (c === 0 || c === 6) ? C.mute : C.ink;
      numRow.addSpacer();

      // 有行程的日子：最多 3 個小彩點
      const list = onDay(d);
      cell.addSpacer(2);
      const dots = cell.addStack();
      dots.layoutHorizontally();
      dots.addSpacer();
      list.slice(0, 3).forEach((e, i) => {
        if (i) dots.addSpacer(2);
        const dot = dots.addStack();
        dot.size = new Size(4, 4);
        dot.cornerRadius = 2;
        dot.backgroundColor = e.done ? C.dim : e.color;
      });
      if (!list.length) { const sp = dots.addStack(); sp.size = new Size(4, 4); }
      dots.addSpacer();
    }
  }

  w.addSpacer(6);
  const hr = w.addStack();
  hr.size = new Size(0, 1);
  hr.backgroundColor = C.line;
  w.addSpacer(6);

  const lbl = w.addStack();
  lbl.layoutHorizontally();
  const lt2 = lbl.addText(`${WDE[now.getDay()]}`);
  lt2.font = SERIF_I(12);
  lt2.textColor = C.mute;
  lbl.addSpacer(4);
  const lt3 = lbl.addText(`· ${MONTHS[m].slice(0, 3)} ${now.getDate()}`);
  lt3.font = Font.systemFont(10);
  lt3.textColor = C.dim;
  w.addSpacer(5);
  agenda(w, weeks > 5 ? 6 : 8);
  w.addSpacer();
  return w;
}

// ── 中：大日期＋清單 ──
function medium() {
  const w = base();
  w.setPadding(14, 16, 14, 16);
  const row = w.addStack();
  row.layoutHorizontally();

  const leftCol = row.addStack();
  leftCol.layoutVertically();
  leftCol.size = new Size(96, 0);
  const wd = leftCol.addText(WDE[now.getDay()]);
  wd.font = SERIF_I(16);
  wd.textColor = C.mute;
  const dd = leftCol.addText(String(now.getDate()));
  dd.font = SERIF(52);
  dd.textColor = C.accent;
  const mo = leftCol.addText(`${MONTHS[m].toUpperCase()}`);
  mo.font = Font.mediumSystemFont(8);
  mo.textColor = C.dim;
  leftCol.addSpacer();
  const cnt = leftCol.addText(left ? `還剩 ${left} 項` : todays.length ? "都完成了 ✦" : "");
  cnt.font = Font.mediumSystemFont(10);
  cnt.textColor = left ? C.mute : C.good;

  const vr = row.addStack();
  vr.size = new Size(1, 0);
  vr.backgroundColor = C.line;
  row.addSpacer(12);

  const right = row.addStack();
  right.layoutVertically();
  right.addSpacer(2);
  agenda(right, 5, true);
  right.addSpacer();
  return w;
}

// ── 小：日期＋還剩幾項 ──
function small() {
  const w = base();
  w.setPadding(14, 14, 14, 14);
  const wd = w.addText(WDE[now.getDay()]);
  wd.font = SERIF_I(15);
  wd.textColor = C.mute;
  const dd = w.addText(String(now.getDate()));
  dd.font = SERIF(46);
  dd.textColor = C.accent;
  w.addSpacer();
  const next = todays.find((e) => !e.done);
  if (next) {
    const t = w.addText(next.title);
    t.font = Font.mediumSystemFont(11);
    t.textColor = C.ink;
    t.lineLimit = 2;
    w.addSpacer(3);
  }
  const cnt = w.addText(left ? `今天還剩 ${left} 項` : todays.length ? "今天都完成了 ✦" : "今天沒有待辦");
  cnt.font = Font.systemFont(10);
  cnt.textColor = left ? C.mute : C.good;
  return w;
}

// ── 輸出 ──
const fam = config.widgetFamily || "large";
const widget = fam === "small" ? small() : fam === "medium" ? medium() : large();
if (config.runsInWidget) Script.setWidget(widget);
else if (fam === "small") await widget.presentSmall();
else if (fam === "medium") await widget.presentMedium();
else await widget.presentLarge();
Script.complete();
