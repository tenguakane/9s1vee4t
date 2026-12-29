// Пошук черги за адресою: довідник лежить поруч із сайтом, запити нікуди не йдуть.
const cache = {};
const load = (f) => (cache[f] ??= fetch(`data/addr/${f}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch((e) => { delete cache[f]; throw e; }));
export const addrIndex = () => load('index');
export async function cityStreets(city) {
  const idx = await addrIndex(); const c = idx.cities[city];
  return c ? (await load(c[0]))[city] : {};
}
// Українське й російське написання зводяться до одного: «Виницкая» знайде «Вінницьку».
const GENERIC = /^(вул|вулиця|ул|улица|пров|провулок|пер|переулок|просп|пр|прт|проспект|бул|бульвар|бул|пл|площа|площадь|шосе|шоссе|узвіз|спуск|тупик|проїзд|проезд)$/;
export const norm = (s) => s.toLowerCase().replace(/[’'ʼ`"«»ьъ]/g, '').replace(/[іїйы]/g, 'и').replace(/[єэё]/g, 'е').replace(/ґ/g, 'г')
  .replace(/(.)\1+/g, '$1').replace(/ая\b|ая(?=\s|$)/g, 'а').replace(/ое(?=\s|$)/g, 'е');
const words = (s) => s.split(/[\s.,-]+/).filter((w) => w && !GENERIC.test(w.toLowerCase())).map(norm).filter(Boolean);
function dist(a, b) { // відстань Левенштейна
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
export function findStreets(streets, query, limit = 30) {
  const q = words(query); if (!q.length) return [];
  const out = [];
  for (const name of Object.keys(streets)) {
    const w = words(name); let score = 0;
    for (const x of q) {
      let best = 9;
      w.forEach((y, i) => {
        if (y === x) best = Math.min(best, 0); else if (y.startsWith(x)) best = Math.min(best, 0.5 + (i ? 0.2 : 0));
        else if (x.length >= 4) { const d = dist(x, y.slice(0, x.length + 1)); if (d <= (x.length > 6 ? 2 : 1)) best = Math.min(best, 1 + d); }
      });
      score += best;
    }
    if (score < 4 * q.length) out.push([score, name]);
  }
  const exact = out.some((x) => x[0] < q.length);
  return out.filter((x) => !exact || x[0] < q.length * 1.01).sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1], 'uk')).slice(0, limit).map((x) => x[1]);
}
const hkey = (h) => h.toLowerCase().replace(/[\s-]/g, '').replace(/a/g, 'а').replace(/b/g, 'б').replace(/i/g, 'і');
/** [{house, op, queues: []}] для вулиці */
export function streetHouses(groups) {
  const out = [];
  for (const [k, list] of Object.entries(groups ?? {})) {
    const op = k[0] === 'c' ? 'cek' : 'dtek'; const queues = k.slice(1).split('+');
    for (const house of list.split(',')) out.push({ house, op, queues });
  }
  return out.sort((a, b) => a.house.localeCompare(b.house, 'uk', { numeric: true }));
}
export const findHouses = (list, query) => { const q = hkey(query); return list.filter((h) => hkey(h.house).startsWith(q)); };
/** Чи не змінилася черга збереженої адреси в довіднику. */
export async function recheck(p) {
  if (!p.street || !p.house) return null;
  const hits = streetHouses((await cityStreets(p.city))[p.street]).filter((h) => h.house === p.house);
  if (!hits.length || hits.some((h) => h.op === p.op && h.queues.includes(p.queue))) return null;
  return { op: hits[0].op, queue: hits[0].queues[0] };
}
