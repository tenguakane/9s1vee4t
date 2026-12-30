// Збереження у хмарі власника: Dropbox (папка застосунку) або Google Drive (прихована папка застосунку).
// Паролі сюди не потрапляють: вхід відбувається на сайті хмари, сайт отримує доступ лише до свого файла.
import { CLOUD } from '../config.js';
import { exchange } from './sync.js';

export const available = { dropbox: !!CLOUD.dropboxKey, google: !!CLOUD.googleClientId };
const FILE = 'svitlo.json';
const PENDING = 'svitlo.login';
const fail = (code, message) => Object.assign(new Error(message ?? code), { code });
const home = () => `${location.origin}${location.pathname.replace(/index\.html$/, '')}`;
const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rnd = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** Запит, який сам повторюється, якщо мережа чи сервер зірвалися випадково. */
async function call(url, o, tries = 3) {
  for (let i = 1; ; i += 1) {
    let r = null; let why = '';
    try { r = await fetch(url, { cache: 'no-store', ...o }); } catch (e) { why = `${new URL(url).host}: ${e.message}`; }
    if (r && r.status !== 429 && r.status < 500) return r;
    if (i >= tries) { if (r) return r; throw fail('net', why); }
    await wait(500 * 3 ** (i - 1));
  }
}
/** Чому Dropbox відмовив: немає прав у застосунку, вхід недійсний чи щось інше. */
async function refusal(r) {
  const text = (await r.text().catch(() => '')).slice(0, 300);
  if (/scope/i.test(text)) return fail('scope', /'?(files\.content\.(?:read|write))/.exec(text)?.[1] ?? '');
  return fail(r.status === 401 ? 'login' : 'net', `Dropbox ${r.status}${text ? `: ${text.slice(0, 160)}` : ''}`);
}

/* ---------- Dropbox: вхід із PKCE, далі доступ подовжується сам ---------- */
async function dropboxLogin() {
  const verifier = rnd(); const state = rnd();
  const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  localStorage.setItem(PENDING, JSON.stringify({ verifier, state, t: Date.now() }));
  location.assign(`https://www.dropbox.com/oauth2/authorize?${new URLSearchParams({ client_id: CLOUD.dropboxKey, response_type: 'code', token_access_type: 'offline', code_challenge_method: 'S256', code_challenge: challenge, state, redirect_uri: home() })}`);
}
async function dropboxToken(params) {
  const r = await call('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams({ client_id: CLOUD.dropboxKey, ...params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(r.status < 500 ? 'login' : 'net', j.error_description);
  return { access: j.access_token, exp: Date.now() + (j.expires_in - 300) * 1000, ...(j.refresh_token ? { refresh: j.refresh_token } : {}) };
}
/** Повернення зі сторінки входу. null — це не воно; інакше новий стан хмари або помилка. */
export async function finishLogin() {
  const q = new URLSearchParams(location.search); if (!q.has('state') || !(q.has('code') || q.has('error'))) return null;
  let p = null; try { p = JSON.parse(localStorage.getItem(PENDING)); } catch { /* пошкоджено */ }
  localStorage.removeItem(PENDING); history.replaceState(null, '', location.pathname);
  if (!p || p.state !== q.get('state') || Date.now() - p.t > 9e5) throw fail('login');
  if (q.has('error')) throw fail('denied');
  return { kind: 'dropbox', ...(await dropboxToken({ grant_type: 'authorization_code', code: q.get('code'), code_verifier: p.verifier, redirect_uri: home() })) };
}
const dropbox = {
  async token(c) { if (!c.access || c.exp < Date.now()) Object.assign(c, await dropboxToken({ grant_type: 'refresh_token', refresh_token: c.refresh })); return c.access; },
  async api(c, path, arg, body) {
    for (let i = 0; ; i += 1) {
      const r = await call(`https://content.dropboxapi.com/2/files/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${await this.token(c)}`, 'Dropbox-API-Arg': JSON.stringify(arg), ...(body ? { 'Content-Type': 'application/octet-stream' } : {}) }, body });
      if (r.status !== 401 || i) return r;
      if (/scope/.test(await r.clone().text())) return r; // новий токен тут не допоможе
      c.exp = 0;
    }
  },
  async read(c) {
    const r = await this.api(c, 'download', { path: `/${FILE}` });
    if (r.status === 409) return { rev: null, text: null };
    if (!r.ok) throw await refusal(r);
    const meta = JSON.parse(r.headers.get('dropbox-api-result') ?? '{}');
    return { rev: meta.rev ?? null, text: await r.text() };
  },
  async write(c, text, rev) { // чужі зміни не затираємо: Dropbox відмовить, якщо файл уже новіший
    const r = await this.api(c, 'upload', { path: `/${FILE}`, mode: rev ? { '.tag': 'update', update: rev } : 'add', autorename: false, mute: true }, text);
    if (r.status === 409) throw fail('race');
    if (!r.ok) throw await refusal(r);
  },
  forget(c) { if (c.access) call('https://api.dropboxapi.com/2/auth/token/revoke', { method: 'POST', headers: { Authorization: `Bearer ${c.access}` } }).catch(() => {}); },
};

/* ---------- Google Drive: доступ короткий, новий дають лише після натискання ---------- */
let gis;
export const preloadGoogle = () => (gis ??= new Promise((ok, no) => {
  const s = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true, onload: () => ok(window.google), onerror: () => { gis = null; no(fail('net')); } });
  document.head.append(s);
}));
async function googleToken(first) {
  const g = await preloadGoogle();
  return new Promise((ok, no) => {
    g.accounts.oauth2.initTokenClient({
      client_id: CLOUD.googleClientId, scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback: (r) => (r.access_token ? ok({ access: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000 }) : no(fail('denied'))),
      error_callback: (e) => no(fail(e.type === 'popup_failed_to_open' ? 'popup' : 'denied')),
    }).requestAccessToken({ prompt: first ? 'select_account' : '' });
  });
}
const google = {
  async api(c, path, o = {}) {
    const r = await call(`https://www.googleapis.com/${path}`, { ...o, headers: { Authorization: `Bearer ${c.access}`, ...o.headers } });
    if (r.status === 401) { c.exp = 0; throw fail('again'); }
    if (!r.ok && r.status !== 404) throw fail(r.status === 403 ? 'login' : 'net', `Google ${r.status}`);
    return r;
  },
  async read(c) {
    const { files = [] } = await (await this.api(c, `drive/v3/files?${new URLSearchParams({ spaces: 'appDataFolder', q: `name='${FILE}'`, orderBy: 'createdTime', fields: 'files(id)' })}`)).json();
    if (!files.length) return { rev: null, text: null };
    return { rev: files[0].id, text: await (await this.api(c, `drive/v3/files/${files[0].id}?alt=media`)).text() };
  },
  async write(c, text, id) {
    if (id) { await this.api(c, `upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: text }); return; }
    const mark = `svitlo${Date.now()}`; const part = (type, x) => `--${mark}\r\nContent-Type: ${type}\r\n\r\n${x}\r\n`;
    await this.api(c, 'upload/drive/v3/files?uploadType=multipart', { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${mark}` }, body: `${part('application/json; charset=UTF-8', JSON.stringify({ name: FILE, parents: ['appDataFolder'] }))}${part('application/json', text)}--${mark}--` });
  },
  forget(c) { if (c.access && window.google) window.google.accounts.oauth2.revoke(c.access, () => {}); },
};
const DRIVE = { dropbox, google };

/** Вхід. Dropbox переводить на свою сторінку, Google відкриває віконце. */
export const login = async (kind) => (kind === 'dropbox' ? dropboxLogin() : { kind, ...(await googleToken(true)) });
export const needsTap = (c) => c?.kind === 'google' && (!c.access || c.exp < Date.now());
/** Обмін: прочитати, злити, записати, якщо є що. Повертає новий локальний стан. */
export async function syncCloud(c, local, tapped) {
  if (needsTap(c)) { if (!tapped) throw fail('again'); Object.assign(c, await googleToken(false)); }
  const d = DRIVE[c.kind];
  for (let i = 0; ; i += 1) {
    const { rev, text } = await d.read(c); const { merged, upload } = exchange(local, text);
    if (!upload) return merged;
    try { await d.write(c, upload, rev); return merged; } catch (e) { if (e.code !== 'race' || i >= 3) throw e; }
  }
}
export const logout = (c) => DRIVE[c.kind]?.forget(c);
