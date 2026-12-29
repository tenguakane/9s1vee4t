// Перенесення адрес посиланням/QR, злиття й формат файла збереження.
import { cleanFact, mergeFacts } from './facts.js';

const enc = new TextEncoder(); const dec = new TextDecoder();
const b64 = (u8) => btoa(Array.from(u8, (c) => String.fromCharCode(c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const DEF = 'Дніпро';

export function packLink(places) {
  const p = places.map((x) => [x.id, x.name, x.op === 'cek' ? 1 : 0, x.queue, x.street ? [x.city === DEF ? 0 : x.city, x.street, x.house] : 0, x.m.toString(36)]);
  return `${location.origin}${location.pathname}#i=${b64(enc.encode(JSON.stringify([1, p])))}`;
}
export function unpackLink(text) {
  const m = /#i=([\w-]+)/.exec(text ?? ''); if (!m) return null;
  try {
    const [v, p] = JSON.parse(dec.decode(unb64(m[1])));
    if (v !== 1 || !Array.isArray(p)) return null;
    const places = p.map(([id, name, op, queue, a, mt]) => clean({ id, name, op: op ? 'cek' : 'dtek', queue, city: a ? a[0] || DEF : '', street: a ? a[1] : '', house: a ? a[2] : '', m: parseInt(mt, 36) })).filter(Boolean);
    return { places };
  } catch { return null; }
}
function clean(p) {
  if (!/^\d{1,4}\.\d$/.test(p.queue) || !/^[\w-]{1,24}$/.test(p.id)) return null;
  return { id: p.id, name: String(p.name).slice(0, 40), op: p.op === 'cek' ? 'cek' : 'dtek', queue: p.queue, city: String(p.city ?? '').slice(0, 80), street: String(p.street ?? '').slice(0, 120), house: String(p.house ?? '').slice(0, 20), m: Number(p.m) || 1, ...(Array.isArray(p.h) ? { h: p.h.filter((x) => /^\d{4}-\d\d-\d\d$/.test(x?.d) && /^\d{1,4}\.\d$/.test(x.queue)).map((x) => ({ d: x.d, op: x.op === 'cek' ? 'cek' : 'dtek', queue: x.queue })) } : {}) };
}
/** Зливає два набори: новіша зміна перемагає, видалене не повертається. */
export function mergePlaces(a, b) {
  const del = { ...a.del };
  for (const [id, m] of Object.entries(b.del ?? {})) del[id] = Math.max(del[id] ?? 0, Number(m) || 0);
  const map = new Map(a.places.map((p) => [p.id, p]));
  for (const p of b.places) {
    const mine = map.get(p.id);
    const twin = !mine && [...map.values()].some((x) => x.name === p.name && x.op === p.op && x.queue === p.queue && x.street === p.street && x.house === p.house);
    if (twin) continue;
    if (!mine || p.m > mine.m) map.set(p.id, p);
  }
  return { places: [...map.values()].filter((p) => !(del[p.id] >= p.m)), del };
}
/* ---------- файл збереження: один формат для хмари й копії ---------- */
export const toFile = (x) => JSON.stringify({ app: 'svitlo', v: 1, places: x.places, del: x.del, facts: x.facts });
export function fromFile(text) {
  let j; try { j = JSON.parse(text); } catch { return null; }
  if (j?.app !== 'svitlo' || !Array.isArray(j.places)) return null;
  const del = Object.fromEntries(Object.entries(j.del ?? {}).filter(([k, v]) => /^[\w-]{1,24}$/.test(k) && Number.isFinite(v)));
  return { places: j.places.map(clean).filter(Boolean), del, facts: (Array.isArray(j.facts) ? j.facts : []).map(cleanFact).filter(Boolean) };
}
const print = (x) => JSON.stringify([x.places.map((p) => [p.id, p.m]).sort(), Object.entries(x.del).sort(), x.facts.map((f) => [f.i, f.m]).sort()]);
/** Зливає локальне з файлом із хмари. upload — що записати назад, або null. */
export function exchange(local, text) {
  const remote = text ? fromFile(text) : null;
  if (text && !remote) throw Object.assign(new Error('file'), { code: 'file' });
  const merged = remote ? { ...mergePlaces(local, remote), facts: mergeFacts(local.facts, remote.facts) } : { places: local.places, del: local.del, facts: local.facts };
  return { merged, upload: !remote || print(remote) !== print(merged) ? toFile(merged) : null };
}
/** Відновлення з копії: повертає й те, що відтоді видалили. */
export function restore(local, file) {
  const now = Date.now(); const del = { ...local.del }; const facts = new Map(local.facts.map((f) => [f.i, f]));
  const places = file.places.map((p) => { if (!(del[p.id] >= p.m)) return p; delete del[p.id]; return { ...p, m: now }; });
  const back = file.facts.map((f) => (facts.get(f.i)?.x && !f.x ? { ...f, m: now } : f));
  return { ...mergePlaces({ places: local.places, del }, { places, del: {} }), facts: mergeFacts(local.facts, back) };
}
