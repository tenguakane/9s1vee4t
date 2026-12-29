// Запускається з GitHub Actions: читає відкриті розклади, доповнює історію
// data/history-*.json і оновлює календарі data/ics/*.ics.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { OPS, addDays, intervals, kyiv, kyivMs, mergeSources, pack, parseGpv, parseSlots, unpack } from '../js/core.js';

const DATA = new URL('../data/', import.meta.url);

async function getJson(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    console.warn(`! ${url}: ${err.message}`);
    return null;
  }
}

function icsFor(op, queue, history, today) {
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Svitlo//UA', 'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:Світло\\, черга ${queue}`, 'X-WR-TIMEZONE:Europe/Kiev',
    'REFRESH-INTERVAL;VALUE=DURATION:PT30M', 'X-PUBLISHED-TTL:PT30M'];
  for (let i = -2; i <= 1; i += 1) {
    const date = addDays(today, i); const day = history.days[date]; const h = day?.q[queue];
    if (!h) continue;
    for (const x of intervals(unpack(h))) {
      if (x.state !== '1') continue;
      lines.push('BEGIN:VEVENT', `UID:${op}-${queue}-${date}-${x.from}@svitlo`,
        `DTSTAMP:${stamp(day.t ?? kyivMs(date, 0))}`,
        `DTSTART:${stamp(kyivMs(date, x.from))}`, `DTEND:${stamp(kyivMs(date, x.to))}`,
        'SUMMARY:Немає світла', `DESCRIPTION:Черга ${queue}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
    }
  }
  return `${[...lines, 'END:VCALENDAR'].join('\r\n')}\r\n`;
}

const today = kyiv().date;
await mkdir(new URL('ics/', DATA), { recursive: true });

for (const [op, cfg] of Object.entries(OPS)) {
  const file = new URL(`history-${op}.json`, DATA);
  const history = JSON.parse(await readFile(file, 'utf8'));
  const raw = await Promise.all([...cfg.gpv, cfg.slots].map(getJson));
  const sources = raw.map((j, i) => j && (i < cfg.gpv.length ? parseGpv(j) : parseSlots(j)));
  const { days } = mergeSources(sources, cfg.queues);

  let changed = 0;
  for (const [date, day] of Object.entries(days)) {
    if (date < today && history.days[date]) continue; // минуле не переписуємо
    const old = history.days[date];
    const q = {};
    for (const name of cfg.queues) if (day.q[name]) q[name] = pack(day.q[name]);
    if (!old) {
      history.days[date] = { q, u: 1, t: day.pub };
      changed += 1;
      continue;
    }
    if (day.pub < (old.t ?? 0)) continue; // старіша публікація
    const diff = Object.keys(q).filter((name) => old.q[name] !== q[name]);
    if (!diff.length) continue;
    const first = { ...old.f };
    for (const name of diff) if (!(name in first) && old.q[name]) first[name] = old.q[name];
    const next = { ...old.q, ...q };
    for (const name of Object.keys(first)) if (first[name] === next[name]) delete first[name];
    history.days[date] = { q: next, u: (old.u ?? 1) + 1, t: day.pub, ...(Object.keys(first).length ? { f: first } : {}) };
    changed += 1;
  }
  if (changed) {
    history.updated = new Date().toISOString();
    history.days = Object.fromEntries(Object.entries(history.days).sort(([a], [b]) => (a < b ? -1 : 1)));
    await writeFile(file, JSON.stringify(history).replace(/"(\d{4}-\d\d-\d\d)":\{/g, '\n"$1":{'));
  }
  for (const queue of cfg.queues) await writeFile(new URL(`ics/${op}-${queue}.ics`, DATA), icsFor(op, queue, history, today));
  console.log(`${op}: оновлено днів ${changed}, усього ${Object.keys(history.days).length}`);
}
