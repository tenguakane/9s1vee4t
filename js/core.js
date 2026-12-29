// Спільне ядро: працює і в браузері, і в Node (збирач історії).
// Доба кожної черги — рядок із 48 символів, по одному на півгодини:
// '0' світло є, '1' світла немає, '2' можливе відключення.

export const SLOTS = 48;
export const OPS = {
  dtek: {
    queues: Array.from({ length: 18 }, (_, i) => `${i + 1}.1`),
    site: 'https://www.dtek-dnem.com.ua/ua/shutdowns',
    gpv: [
      'https://raw.githubusercontent.com/uapowerguardkit/outage-data-ua/main/data/dnipro.json',
      'https://raw.githubusercontent.com/osinniy/outage-data-ua-clean/main/data/dnipro.json',
    ],
    slots: 'https://raw.githubusercontent.com/termit-uanic/wattlo-data/main/data/v1/regions/dnipropetrovska-oblast.json',
  },
  cek: {
    queues: [1, 2, 3, 4, 5, 6].flatMap((i) => [`${i}.1`, `${i}.2`]),
    site: 'https://cek.dp.ua/index.php/cpojivaham/vidkliuchennia.html',
    gpv: ['https://raw.githubusercontent.com/AlexSoft132/outage-data/main/data/dnipro-cek.json'],
    slots: 'https://raw.githubusercontent.com/termit-uanic/wattlo-data/main/data/v1/regions/dnipro-cek.json',
  },
};

/* ---------- час за Києвом ---------- */
const kyivFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Kiev', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
export function kyiv(ms = Date.now()) {
  const p = Object.fromEntries(kyivFmt.formatToParts(ms).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute, sec: +p.second };
}
export function kyivMs(date, min) {
  const guess = Date.parse(`${date}T00:00:00Z`) + min * 60000;
  let ms = guess;
  for (let i = 0; i < 2; i += 1) {
    const k = kyiv(ms);
    ms += guess - (Date.parse(`${k.date}T00:00:00Z`) + k.min * 60000);
  }
  return ms;
}
export const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const weekday = (date) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 — понеділок
export const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/* ---------- кодування ---------- */
export const pack = (s) => (s.includes('2') ? s : parseInt(s.slice(0, 24), 2).toString(16).padStart(6, '0')
  + parseInt(s.slice(24), 2).toString(16).padStart(6, '0'));
export const unpack = (h) => (h.length === SLOTS ? h : parseInt(h.slice(0, 6), 16).toString(2).padStart(24, '0')
  + parseInt(h.slice(6), 16).toString(2).padStart(24, '0'));
export const hoursOff = (s) => { let n = 0; for (const c of s) if (c === '1') n += 1; return n / 2; };

/* ---------- розбір джерел → { days: {дата: {черга: рядок}}, pub, checked, ok, attention } ---------- */
const HOUR = { yes: '00', no: '11', first: '10', second: '01', maybe: '22', mfirst: '20', msecond: '02' };

function pubTime(update) {
  const m = /(\d{2})\.(\d{2})\.(\d{4})\s+(\d{1,2}):(\d{2})/.exec(update ?? '');
  return m ? kyivMs(`${m[3]}-${m[2]}-${m[1]}`, +m[4] * 60 + +m[5]) : 0;
}
export function parseGpv(j) {
  const days = {};
  for (const [ts, groups] of Object.entries(j.fact?.data ?? {})) {
    const date = kyiv(+ts * 1000 + 3 * 36e5).date; // +3 год — запас на перехід часу
    const out = {};
    for (const [key, hours] of Object.entries(groups)) {
      let s = '';
      for (let h = 1; h <= 24; h += 1) s += HOUR[hours[h]] ?? '';
      if (s.length === SLOTS) out[key.replace('GPV', '')] = s;
    }
    if (Object.keys(out).length) days[date] = out;
  }
  const checked = Date.parse(j.lastUpdated) || 0;
  return { days, pub: pubTime(j.fact?.update) || checked, checked, ok: j.lastUpdateStatus?.ok !== false, attention: j.attention?.text || '' };
}
export function parseSlots(j) {
  const days = {};
  for (const [date, groups] of Object.entries(j.days ?? {})) {
    const out = {};
    for (const [q, s] of Object.entries(groups)) if (/^[012]{48}$/.test(s)) out[q] = s;
    if (Object.keys(out).length) days[date] = out;
  }
  const pub = Date.parse(j.updatedAt) || 0;
  return { days, pub, checked: pub, ok: true, attention: '' };
}
export function parseHistory(j) {
  const days = {};
  for (const [date, d] of Object.entries(j.days ?? {})) {
    days[date] = Object.fromEntries(Object.entries(d.q).map(([q, h]) => [q, unpack(h)]));
  }
  return days;
}

/** Для кожної дати бере найсвіжішу публікацію. Повертає { days, conflicts }. */
export function mergeSources(sources, queues) {
  const days = {}; const conflicts = {};
  const good = sources.filter(Boolean).sort((a, b) => b.pub - a.pub);
  for (const src of good) {
    for (const [date, groups] of Object.entries(src.days)) {
      const known = queues.filter((q) => groups[q]);
      if (known.length < queues.length / 2) continue;
      if (!days[date]) { days[date] = { q: groups, pub: src.pub }; continue; }
      for (const q of known) {
        const mine = days[date].q[q];
        if (mine && mine !== groups[q]) (conflicts[date] ??= {})[q] = groups[q];
      }
    }
  }
  return { days, conflicts };
}

/* ---------- аналіз ---------- */
export function intervals(s) {
  const out = [];
  for (let i = 0; i < s.length; i += 1) {
    const last = out[out.length - 1];
    if (last && last.state === s[i]) last.to = (i + 1) * 30;
    else out.push({ state: s[i], from: i * 30, to: (i + 1) * 30 });
  }
  return out;
}

/** Склеює добу за добою в один ряд відрізків із абсолютним часом. */
export function timeline(days, queue, fromDate, count) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const date = addDays(fromDate, i);
    const s = days[date]?.[queue];
    for (const seg of s ? intervals(s) : [{ state: null, from: 0, to: 1440 }]) {
      const a = kyivMs(date, seg.from); const b = kyivMs(date, seg.to);
      const last = out[out.length - 1];
      if (last && last.state === seg.state) { last.b = b; last.toDate = date; last.to = seg.to; }
      else out.push({ state: seg.state, a, b, date, from: seg.from, toDate: date, to: seg.to });
    }
  }
  return out;
}

/** Зводить історію однієї черги для статистики. */
export function stats(history, queue, dates) {
  const rows = [];
  const hourly = Array.from({ length: 7 }, () => new Array(24).fill(0));
  const perDay = new Array(7).fill(0);
  let run = 0; let best = { len: 0, date: null };
  for (const date of dates) {
    const d = history.days[date]; const h = d?.q[queue];
    if (!h) { run = 0; continue; }
    const s = unpack(h); const first = d.f?.[queue] ? unpack(d.f[queue]) : s;
    const off = intervals(s).filter((x) => x.state === '1');
    rows.push({
      date, bits: s, hours: hoursOff(s), count: off.length, u: d.u ?? null, revised: first !== s,
      longest: Math.max(0, ...off.map((x) => x.to - x.from)) / 60,
      delta: d.u ? hoursOff(s) - hoursOff(first) : null,
    });
    const w = weekday(date); perDay[w] += 1;
    for (let i = 0; i < SLOTS; i += 1) {
      if (s[i] === '1') { hourly[w][i >> 1] += 0.5; run += 1; if (run > best.len) best = { len: run, date }; }
      else run = 0;
    }
  }
  const total = rows.reduce((a, r) => a + r.hours, 0);
  return {
    rows, total, avg: rows.length ? total / rows.length : 0,
    longest: best.len / 2, longestDate: best.date, clean: rows.filter((r) => r.hours === 0).length,
    heat: hourly.map((r, w) => r.map((v) => (perDay[w] ? v / perDay[w] : null))),
  };
}
