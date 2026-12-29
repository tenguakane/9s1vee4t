// Перенесення адрес між пристроями: посилання/QR і, за бажанням, секретний gist.
const enc = new TextEncoder(); const dec = new TextDecoder();
const b64 = (u8) => btoa(Array.from(u8, (c) => String.fromCharCode(c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const DEF = 'Дніпро';

export function packLink(places, sync) {
  const p = places.map((x) => [x.id, x.name, x.op === 'cek' ? 1 : 0, x.queue, x.street ? [x.city === DEF ? 0 : x.city, x.street, x.house] : 0, x.m.toString(36)]);
  const s = sync ? [sync.token, sync.key, sync.gist ?? 0] : 0;
  return `${location.origin}${location.pathname}#i=${b64(enc.encode(JSON.stringify([1, p, s])))}`;
}
export function unpackLink(text) {
  const m = /#i=([\w-]+)/.exec(text ?? ''); if (!m) return null;
  try {
    const [v, p, s] = JSON.parse(dec.decode(unb64(m[1])));
    if (v !== 1 || !Array.isArray(p)) return null;
    const places = p.map(([id, name, op, queue, a, mt]) => clean({ id, name, op: op ? 'cek' : 'dtek', queue, city: a ? a[0] || DEF : '', street: a ? a[1] : '', house: a ? a[2] : '', m: parseInt(mt, 36) })).filter(Boolean);
    return { places, sync: s ? { token: String(s[0]), key: String(s[1]), gist: s[2] ? String(s[2]) : null } : null };
  } catch { return null; }
}
function clean(p) {
  if (!/^\d{1,4}\.\d$/.test(p.queue) || !/^[\w-]{1,24}$/.test(p.id)) return null;
  return { id: p.id, name: String(p.name).slice(0, 40), op: p.op === 'cek' ? 'cek' : 'dtek', queue: p.queue, city: String(p.city ?? '').slice(0, 80), street: String(p.street ?? '').slice(0, 120), house: String(p.house ?? '').slice(0, 20), m: Number(p.m) || 1 };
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
export const newKey = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const aes = (key) => crypto.subtle.importKey('raw', unb64(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function seal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(key), enc.encode(JSON.stringify(obj)));
  return `${b64(iv)}.${b64(new Uint8Array(ct))}`;
}
async function open(key, s) {
  const [iv, ct] = s.split('.');
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aes(key), unb64(ct))));
}
const FILE = 'svitlo-sync.json';
async function gh(token, path, method = 'GET', body) {
  const r = await fetch(`https://api.github.com/${path}`, { method, cache: 'no-store', headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw Object.assign(new Error(`GitHub ${r.status}`), { code: [401, 403].includes(r.status) || (r.status === 404 && method === 'POST') ? 'token' : r.status });
  return r.json();
}
/** Обмін із gist. Повертає { places, del, gist }. */
export async function syncGist(sync, local) {
  let id = sync.gist; let remote = null; let text = null;
  if (!id) id = (await gh(sync.token, 'gists?per_page=100')).find((g) => g.files[FILE])?.id ?? null;
  if (id) {
    try { text = JSON.parse((await gh(sync.token, `gists/${id}`)).files[FILE]?.content ?? 'null')?.d; } catch (e) { if (e.code !== 404) throw e; id = null; }
    if (text) {
      try { remote = await open(sync.key, text); } catch { throw Object.assign(new Error('key'), { code: 'key' }); }
      remote = { places: (remote.places ?? []).map(clean).filter(Boolean), del: remote.del ?? {} };
    }
  }
  const merged = remote ? mergePlaces(local, remote) : local;
  const norm = (x) => JSON.stringify([[...x.places].sort((a, b) => (a.id < b.id ? -1 : 1)).map((p) => [p.id, p.m]), Object.entries(x.del).sort()]);
  if (!remote || norm(remote) !== norm(merged)) {
    const files = { [FILE]: { content: JSON.stringify({ app: 'svitlo', d: await seal(sync.key, { places: merged.places, del: merged.del }) }) } };
    if (id) await gh(sync.token, `gists/${id}`, 'PATCH', { files });
    else id = (await gh(sync.token, 'gists', 'POST', { description: 'Світло: синхронізація адрес (зашифровано)', public: false, files })).id;
  }
  return { ...merged, gist: id };
}
