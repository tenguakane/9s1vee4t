// Факт проти графіка. Відмітка належить адресі (місцю), час — у мілісекундах.
// { i: id, p: місце, a: початок, b: кінець | null (ще триває), n: 1 — «не вимикали», m: коли змінено, x: 1 — видалено }
import { addDays, kyiv, kyivMs, timeline } from './core.js';

const MIN = 60000;
const NEAR = 60 * MIN; // відмітка за годину до чи після відключення ще стосується його
export const ON_TIME = 3; // хвилини, які вважаються «вчасно»

export const live = (facts, p) => facts.filter((f) => f.p === p && !f.x).sort((x, y) => x.a - y.a);
export const ongoing = (facts, p) => live(facts, p).find((f) => !f.n && f.b == null) ?? null;
const overlap = (x, y, now, gap = 0) => x.a < (y.b ?? now) + gap && y.a < (x.b ?? now) + gap;

/** Черга місця на дату: після переведення минуле рахується за старою чергою. */
export function queueAt(p, date) {
  const old = (p.h ?? []).filter((h) => date < h.d).sort((x, y) => (x.d < y.d ? -1 : 1))[0];
  return old ?? p;
}
/** Відключення за графіком від дати до дати (зі склеєними через північ). */
export function planned(p, dayBits, from, to) {
  const days = {}; let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) { const q = queueAt(p, d); const s = dayBits(d, q.op, q.queue); if (s) days[d] = { x: s }; n += 1; }
  return timeline(days, 'x', from, n).filter((s) => s.state === '1').map((s) => ({ a: s.a, b: s.b }));
}
/** Що насправді зараз: '1' світла немає, '0' є, null — відміток немає, вірити графіку. */
export function stateNow(marks, slot, now) {
  if (marks.some((f) => !f.n && f.b == null)) return '1';
  if (slot && marks.some((f) => overlap(f, slot, now))) return '0';
  return null;
}

/** Зводить графік і відмітки в події, найновіші першими. */
export function compare(plan, marks, now) {
  const plans = plan.filter((x) => x.a <= now).map((x) => ({ ...x, k: 'plan' })); const offs = marks.filter((f) => !f.n).map((f) => ({ a: f.a, b: f.b, k: 'off', f }));
  const common = (x, y) => Math.min(x.b ?? now, y.b ?? now) - Math.max(x.a, y.a); // спільний час; від’ємний — проміжок між ними
  const out = plans.map((x) => ({ items: [x] })); const home = (x) => out.find((g) => g.items.includes(x));
  const loose = [];
  for (const f of offs) { // відмітка належить відключенню, з яким найбільше збігається
    const hits = plans.filter((x) => common(x, f) > 0).sort((x, y) => common(y, f) - common(x, f));
    if (!hits.length) { loose.push(f); continue; }
    const g = home(hits[0]); g.items.push(f);
    for (const x of hits.slice(1)) if (common(x, f) > 15 * MIN && home(x) !== g) { const h = home(x); g.items.push(...h.items); out.splice(out.indexOf(h), 1); } // світло не давали між двома
  }
  for (const f of loose) { // поруч із невідміченим відключенням — отже, про нього
    const x = plans.filter((q) => common(q, f) > -NEAR && !home(q).items.some((y) => y.k === 'off') && !marks.some((m) => m.n && overlap(m, q, now))).sort((p, q) => common(q, f) - common(p, f))[0];
    if (x) home(x).items.push(f); else out.push({ items: [f] });
  }
  return out.map(({ items: g }) => {
    const pl = g.filter((x) => x.k === 'plan'); const off = g.filter((x) => x.k === 'off');
    const e = { plan: pl.length ? { a: Math.min(...pl.map((x) => x.a)), b: Math.max(...pl.map((x) => x.b)) } : null, facts: off.map((x) => x.f), a: Math.min(...g.map((x) => x.a)) };
    e.planMin = pl.reduce((s, x) => s + (x.b - x.a), 0) / MIN;
    e.factMin = off.reduce((s, x) => s + ((x.b ?? now) - x.a), 0) / MIN;
    e.open = off.some((x) => x.b == null);
    const skip = pl.length && !off.length ? marks.find((f) => f.n && overlap(f, e.plan, now)) : null;
    if (skip) { e.kind = 'skip'; e.facts = [skip]; } else if (!off.length) e.kind = e.plan.b > now ? 'now' : 'todo'; else e.kind = pl.length ? 'both' : 'extra';
    if (e.kind === 'both') {
      e.start = Math.round((Math.min(...off.map((x) => x.a)) - e.plan.a) / MIN);
      e.end = e.open ? null : Math.round((Math.max(...off.map((x) => x.b)) - e.plan.b) / MIN);
    }
    return e;
  }).sort((x, y) => y.a - x.a);
}
export function summary(events) {
  const by = (k) => events.filter((e) => e.kind === k); const both = by('both'); const skip = by('skip'); const extra = by('extra');
  const avg = (v) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null); const sum = (v, k) => v.reduce((s, e) => s + e[k], 0);
  const closed = [...both.filter((e) => !e.open), ...skip.filter((e) => e.facts[0].b != null), ...extra.filter((e) => !e.open)];
  return {
    marked: both.length + skip.length, happened: both.length, skipped: skip.length, extra: extra.length, extraMin: sum(extra, 'factMin'), todo: by('todo').length,
    start: avg(both.map((e) => e.start)), end: avg(both.filter((e) => e.end != null).map((e) => e.end)), planMin: sum(closed, 'planMin'), factMin: sum(closed, 'factMin'),
    exact: both.filter((e) => e.end != null && Math.abs(e.start) <= 15 && Math.abs(e.end) <= 15).length,
  };
}

/* ---------- зміни ---------- */
const id = () => Math.random().toString(36).slice(2, 8).padEnd(6, '0');
export const make = (p, a, b, n) => ({ i: id(), p, a, b, ...(n ? { n: 1 } : {}), m: Date.now() });
export const touch = (f, patch) => Object.assign(f, patch, { m: Math.max(Date.now(), f.m + 1) });
/** Перевіряє й зберігає відмітку. Повертає null або код помилки. */
export function put(facts, f, now) {
  if (!Number.isFinite(f.a) || (f.b != null && !Number.isFinite(f.b))) return 'fBad';
  if (!f.n && (f.a > now + MIN || (f.b != null && f.b > now + MIN))) return 'fFuture';
  if (f.b != null && f.b <= f.a) return 'fOrder';
  const others = live(facts, f.p).filter((x) => x.i !== f.i && overlap(x, f, now));
  if (others.some((x) => !x.n)) return 'fClash';
  for (const x of others) touch(x, { x: 1 }); // «не вимикали» поступається справжньому часу
  const mine = facts.find((x) => x.i === f.i);
  if (mine) { if (!f.n) delete mine.n; touch(mine, { a: f.a, b: f.b, ...(f.n ? { n: 1 } : {}) }); } else facts.push(f);
  return null;
}
export function cleanFact(f) {
  if (!f || !/^[a-z0-9]{4,12}$/.test(f.i) || !/^[\w-]{1,24}$/.test(f.p) || !Number.isFinite(f.a) || !(f.b == null || Number.isFinite(f.b)) || !Number.isFinite(f.m)) return null;
  return { i: f.i, p: f.p, a: f.a, b: f.b ?? null, ...(f.n ? { n: 1 } : {}), ...(f.x ? { x: 1 } : {}), m: f.m };
}
export function mergeFacts(a = [], b = []) {
  const map = new Map(a.map((f) => [f.i, f]));
  for (const f of b) if (!map.has(f.i) || f.m > map.get(f.i).m) map.set(f.i, f);
  const old = Date.now() - 180 * 864e5;
  return [...map.values()].filter((f) => !(f.x && f.m < old));
}
export const toInput = (ms) => { const k = kyiv(ms); return `${k.date}T${String(Math.floor(k.min / 60)).padStart(2, '0')}:${String(k.min % 60).padStart(2, '0')}`; };
export const fromInput = (s) => { const m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(s ?? ''); return m ? kyivMs(m[1], +m[2] * 60 + +m[3]) : NaN; };
