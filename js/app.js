import { OPS, addDays, hhmm, hoursOff, kyiv, kyivMs, mergeSources, parseGpv, parseHistory, parseSlots, timeline } from './core.js';
import { dateStr, dur, lang, setLang, t } from './i18n.js';
import { VIEWS, bindTips, esc, offText } from './views.js';
import { compute, csv, statsPage, table } from './stats.js';
import { addrIndex, cityStreets, findHouses, findStreets, recheck, streetHouses } from './addr.js';
import { mergePlaces, newKey, packLink, syncGist, unpackLink } from './sync.js';
import { shareDay, shareStats } from './share.js';

const $ = (s, r = document) => r.querySelector(s);
const main = $('#main'); const dlg = $('#dialog');

/* ---------- стан на пристрої ---------- */
const KEY = 'svitlo.v1';
const S = { places: [], del: {}, active: null, view: 'house', lang: navigator.language?.startsWith('ru') ? 'ru' : 'uk', theme: 'auto', period: '30', sync: null, seen: {}, moved: {} };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* приватний режим */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* приватний режим */ } };
const ui = { tab: ['stats', 'places'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'now', statSel: null, sort: { key: 'date', dir: -1 }, allRows: false, installer: null, busy: false, wake: true };
setLang(S.lang);

/* ---------- дані ---------- */
const D = {}; // op → { days, conflicts, history, attention, pub, checked, failed }
function ownRaw() { // на GitHub Pages свіжа історія лежить у цьому ж репозиторії
  const m = /^([\w-]+)\.github\.io$/.exec(location.hostname); if (!m) return null;
  const repo = location.pathname.split('/')[1] || location.hostname;
  return `https://raw.githubusercontent.com/${m[1]}/${repo}/HEAD/`;
}
async function getJson(url) {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(12000) }); return r.ok ? await r.json() : null; } catch { return null; }
}
async function loadOp(op) {
  const cfg = OPS[op]; const raw = ownRaw();
  const [main1, slots, h1, h2] = await Promise.all([getJson(cfg.gpv[0]), getJson(cfg.slots), getJson(`data/history-${op}.json`), raw ? getJson(`${raw}data/history-${op}.json`) : null]);
  const gpv = main1 ?? (cfg.gpv[1] ? await getJson(cfg.gpv[1]) : null);
  const hist = [h1, h2].filter(Boolean).sort((a, b) => (a.updated < b.updated ? 1 : -1))[0] ?? D[op]?.history ?? null;
  const g = gpv && parseGpv(gpv); const s = slots && parseSlots(slots);
  if (!g && !s && D[op]?.live) { D[op].failed = true; return; }
  const { days, conflicts } = mergeSources([g, s], cfg.queues);
  const past = hist ? parseHistory(hist) : {};
  const all = Object.fromEntries(Object.entries(past));
  for (const [d, v] of Object.entries(days)) all[d] = v.q;
  D[op] = { days: all, conflicts, history: hist, live: !!(g || s), failed: !g && !s, attention: g?.attention ?? '', pub: Math.max(g?.pub ?? 0, s?.pub ?? 0), checked: Math.max(g?.checked ?? 0, s?.checked ?? 0) };
}
const opsInUse = () => [...new Set([...S.places.map((p) => p.op), ...(ui.statSel ? [ui.statSel.split(':')[0]] : []), ...(S.places.length ? [] : ['dtek'])])];
async function refresh(loud) {
  if (ui.busy) return; ui.busy = true;
  await Promise.all(opsInUse().map(loadOp)); ui.busy = false;
  track(); render(); if (loud) toast(t(opsInUse().some((o) => D[o]?.failed) ? 'offline' : 'refreshed'));
}
/* запам’ятовує побачений графік, щоб показати, що змінилося */
function track() {
  const today = kyiv().date; let dirty = false;
  for (const k of Object.keys(S.seen)) if (k.split('|')[1] < today) { delete S.seen[k]; dirty = true; }
  for (const p of S.places) for (const d of [today, addDays(today, 1)]) {
    const b = D[p.op]?.days[d]?.[p.queue]; const k = `${p.op}-${p.queue}|${d}`;
    if (b && !S.seen[k]) { S.seen[k] = b; dirty = true; }
  }
  if (dirty) save();
}

/* ---------- контекст для видів ---------- */
const place = () => S.places.find((p) => p.id === S.active) ?? S.places[0] ?? null;
function ctx(p = place()) {
  const ms = Date.now(); const n = kyiv(ms); const day = (d, op) => D[op]?.days[d];
  return { ms, today: n.date, tomorrow: addDays(n.date, 1), nowMin: n.min, op: p.op, queue: p.queue, queues: OPS[p.op].queues, places: S.places, day,
    bits: (d) => day(d, p.op)?.[p.queue] ?? null, tl: timeline(D[p.op]?.days ?? {}, p.queue, n.date, 3).filter((x) => x.b > ms) };
}
function status(c) {
  const cur = c.tl[0]; const next = c.tl[1];
  if (!cur || cur.state == null) return { power: 'none', title: t('isNone'), html: esc(t('noneText')) };
  const power = cur.state === '1' ? 'off' : cur.state === '2' ? 'maybe' : 'on'; const title = t(power === 'off' ? 'isOff' : power === 'maybe' ? 'isMaybe' : 'isOn');
  if (!next || next.state == null) {
    const end = kyiv(cur.b).date > c.tomorrow ? t('endTomorrow') : t('endToday');
    return { power, title, html: power === 'on' ? t('noMore', { t: end }) : t('stillOff') };
  }
  const at = kyiv(next.a); const key = next.state === '1' ? 'offAt' : next.state === '2' ? 'maybeAt' : 'onAt';
  return { power, title, html: `${t('left', { x: t(key, { d: at.date === c.today ? '' : t('tomorrowW'), t: hhmm(at.min) }) })} <span class="big">${dur(Math.ceil((next.a - c.ms) / 6e4))}</span>` };
}
function facts(c) {
  const a = c.bits(c.today); const b = c.bits(c.tomorrow); if (!a && !b) return '';
  const out = [];
  if (a) {
    const h = hoursOff(a); const second = b ? (hoursOff(b) ? t('factOffT', { x: dur(hoursOff(b) * 60) }) : t('factT0')) : t('factTq');
    out.push(`${h ? t('factOff', { x: dur(h * 60) }) : t('factClean')}, ${second}.`);
  }
  const lit = c.tl.filter((x, i) => x.state === '0' && c.tl[i + 1]?.state != null).map((x) => ({ a: Math.max(x.a, c.ms), b: x.b })).sort((p, q) => q.b - q.a - (p.b - p.a))[0];
  if (lit) { const f = kyiv(lit.a); const e = kyiv(lit.b); out.push(`${t('window', { x: `${f.date === c.today ? '' : t('tomorrowW')}${hhmm(f.min)}–${hhmm(e.min)}, ${dur((lit.b - lit.a) / 6e4)}` })}.`); }
  return out.map((x) => `<p>${x}</p>`).join('');
}

/* ---------- екрани ---------- */
const ICON = {
  now: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 21V5l8-3 8 3v16zM9 9h2M13 9h2M9 13h2M13 13h2M10 21v-4h4v4"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18M6 18v-6M11 18V6M16 18v-9M20 18v-3"/></svg>',
  places: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>',
};
function chrome(power) {
  const look = S.theme === 'dark' || (S.theme === 'auto' && power === 'off') ? 'night' : 'day';
  document.documentElement.dataset.look = look; document.body.dataset.power = power;
  $('meta[name=theme-color]').content = look === 'night' ? '#0A1A3C' : '#FFCB1F';
  document.title = t('app');
  $('#tabs').innerHTML = ['now', 'stats', 'places'].map((k) => `<button data-tab="${k}"${ui.tab === k ? ' aria-current="page"' : ''}>${ICON[k]}${t(k)}</button>`).join('');
  $('#plates').innerHTML = S.places.length ? `${S.places.map((p) => `<button class="plate" data-place="${p.id}" aria-pressed="${p.id === place()?.id && ui.tab === 'now'}"><b class="num">${p.queue}</b>${esc(p.name)}</button>`).join('')}<button class="plate plus" data-act="add" aria-label="${t('add')}">+</button>` : `<span class="plate" style="box-shadow:none;padding-left:0"><b>${t('app')}</b></span>`;
}
function notes(c, p) {
  const out = []; const d = D[p.op];
  if (!d) return '';
  if (d.failed) out.push(`<div class="note alert"><div>${t('offline')}</div></div>`);
  else if (d.checked && c.ms - d.checked > 12 * 36e5) out.push(`<div class="note alert"><div>${t('stale', { x: dur((c.ms - d.checked) / 6e4) })}</div><a class="btn sec" href="${OPS[p.op].site}" target="_blank" rel="noopener">${t('official')}</a></div>`);
  for (const day of [c.today, c.tomorrow]) {
    const k = `${p.op}-${p.queue}|${day}`; const now = c.bits(day);
    if (now && S.seen[k] && S.seen[k] !== now) out.push(`<div class="note"><div><b>${t('changed', { d: (day === c.today ? t('today') : t('tomorrow')).toLowerCase() })}</b><br><s>${t('was', { x: offText(S.seen[k]) })}</s><br>${t('became', { x: offText(now) })}</div><button class="btn sec" data-seen="${k}">${t('ok')}</button></div>`);
  }
  const other = d.conflicts[c.today]?.[p.queue]; if (other) out.push(`<div class="note"><div>${t('conflict', { x: offText(other) })}</div><a class="btn sec" href="${OPS[p.op].site}" target="_blank" rel="noopener">${t('official')}</a></div>`);
  const mv = S.moved[p.id]; if (mv) out.push(`<div class="note"><div>${t('moved', { n: esc(p.name), a: p.queue, b: mv.queue })}</div><button class="btn sec" data-move="${p.id}">${t('moveIt')}</button></div>`);
  const urgent = /екстрен|аварійн/i.test(d.attention);
  if (d.attention && (urgent || S.read !== d.attention)) out.push(`<div class="note${urgent ? ' alert' : ''}"><div><b>${t('notice')}</b><br>${esc(d.attention)}</div>${urgent ? '' : `<button class="btn sec" data-act="read">${t('ok')}</button>`}</div>`);
  return out.join('');
}
function nowPage() {
  const p = place();
  if (!p) {
    chrome('on');
    main.innerHTML = `<div class="hero"><div class="hero-in"><div class="welcome"><h1>${t('hello')}</h1><p>${t('helloSub')}</p><button class="btn" data-act="add">${t('add')}</button></div><div class="stage"><div class="hbox" style="max-width:430px;margin:0 auto">${VIEWS.house[1] && demoHouse()}</div></div></div></div>`;
    return;
  }
  const c = ctx(p); const st = status(c); chrome(st.power);
  if (!D[p.op]) { main.innerHTML = '<div class="hero" style="min-height:80dvh"></div>'; return; }
  const views = Object.entries(VIEWS).filter(([k]) => k !== 'mine' || S.places.length > 1); const v = views.find(([k]) => k === S.view) ?? views[0];
  const d = D[p.op]; const tm = (ms) => { const k = kyiv(ms); return `${k.date === c.today ? '' : `${dateStr(k.date, { day: 'numeric', month: 'short' })} `}${hhmm(k.min)}`; };
  main.innerHTML = `<div class="hero"><div class="hero-in"><div class="status"><h1>${st.title}</h1><p class="next">${st.html}</p><div class="facts">${facts(c)}</div></div>
<div class="stage"><div class="seg" role="group">${views.map(([k, x]) => `<button data-view="${k}" aria-pressed="${k === v[0]}">${t(x[0])}</button>`).join('')}</div><div id="view">${v[1][1](c, ui.wake)}</div></div></div></div>
<div class="notes">${notes(c, p)}</div>
<div class="foot"><p>${d.pub ? `${t('updated', { a: tm(d.pub), b: tm(d.checked) })} ` : ''}${t('sched')}</p><div class="actions"><button class="btn sec" data-act="refresh">${t('refresh')}</button>${c.bits(c.today) ? `<button class="btn" data-act="shareday">${t('shareDay')}</button>` : ''}</div></div>`;
  ui.wake = false;
}
function demoHouse() {
  const c = { today: kyiv().date }; const b = D.dtek?.days[c.today]?.['4.1']; const n = kyiv();
  return VIEWS.house[1]({ bits: (d) => (d === c.today ? b ?? null : null), today: c.today, tomorrow: '', nowMin: n.min, queue: '4.1' }, true).replace(/<div class="hbox"><h3>[^]*?<\/h3>/, '<div class="hbox">').split('<div class="hbox">').slice(0, 2).join('<div class="hbox">').concat('</div>');
}
function statTarget() {
  const p = place(); const v = ui.statSel ?? (p ? `${p.op}:${p.queue}` : 'dtek:1.1'); const [op, queue] = v.split(':');
  return { v, op, queue };
}
function statsScreen() {
  const s = statTarget(); const h = D[s.op]?.history; const p = place(); chrome(p && D[p.op] ? status(ctx(p)).power : 'on');
  if (!h) { main.innerHTML = `<div class="page"><p>${D[s.op] ? t('histErr') : ''}</p></div>`; return; }
  const mine = S.places.map((x) => ({ v: `${x.op}:${x.queue}`, l: `${x.name}, ${x.queue}` })); const rest = Object.entries(OPS).flatMap(([op, o]) => o.queues.map((q) => ({ v: `${op}:${q}`, l: `${t(op === 'dtek' ? 'opDtek' : 'opCek')} ${q}` })));
  main.innerHTML = statsPage({ history: h, options: [...mine, ...rest.filter((r) => !mine.some((m) => m.v === r.v))], sel: s.v, queues: OPS[s.op].queues, op: s.op, queue: s.queue, today: kyiv().date, period: S.period, sort: ui.sort, allRows: ui.allRows, width: document.documentElement.clientWidth });
}
const statRows = () => { const s = statTarget(); return compute(D[s.op].history, s.queue, OPS[s.op].queues, kyiv().date, S.period).me; };

async function placesPage() {
  const p = place(); chrome(p && D[p.op] ? status(ctx(p)).power : 'on');
  const { default: qrcode } = await import('./qrcode.mjs'); if (ui.tab !== 'places') return;
  let qr = '';
  if (S.places.length) { const q = qrcode(0, 'L'); q.addData(packLink(S.places, S.sync)); q.make(); qr = `<div class="qr">${q.createSvgTag({ scalable: true, margin: 0 })}</div>`; }
  const pages = !!ownRaw() || location.protocol === 'https:'; const ics = p && new URL(`data/ics/${p.op}-${p.queue}.ics`, location.href).href.split('#')[0]; const web = ics?.replace(/^https?/, 'webcal');
  const seg = (name, val, list) => `<div class="seg" role="group">${list.map(([v, l]) => `<button data-set="${name}:${v}" aria-pressed="${v === val}">${l}</button>`).join('')}</div>`;
  const a = (u, n) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`;
  main.innerHTML = `<div class="page panel"><section><div class="bar"><h2>${t('places')}</h2><button class="btn" data-act="add">${t('add')}</button></div>
<div class="plist">${S.places.map((x) => `<div class="pl"><div class="no num">${x.queue}</div><div class="tx"><h3>${esc(x.name)}</h3><p class="mute">${esc([x.city, x.street, x.house].filter(Boolean).join(', ') || t('queueShort', { q: x.queue }))} (${t(x.op === 'dtek' ? 'opDtek' : 'opCek')})</p></div><div class="actions"><button class="btn txt" data-edit="${x.id}">${t('edit')}</button><button class="btn txt" data-del="${x.id}">${t('del')}</button></div></div>`).join('')}</div></section>
<div class="settings">
<section><h2>${t('devices')}</h2>${qr ? `<p>${t('qrHelp')}</p>${qr}<button class="btn sec" data-act="copylink">${t('copyLink')}</button>${S.sync ? `<p class="small">${t('qrSync')}</p>` : ''}` : ''}
<form data-form="import"><div class="inline"><label class="field"><span>${t('paste')}</span><input name="link" autocomplete="off" inputmode="url"></label><button class="btn sec">${t('importB')}</button></div><p class="mute small" style="margin-top:8px">${t('pasteIos')}</p></form></section>
<section><h2>${t('auto')}</h2><p>${t('autoHelp')}</p>${S.sync ? `<p>${t('autoOn', { t: S.sync.at ? new Date(S.sync.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : t('never') })}</p>${S.sync.err ? `<p role="alert"><b>${esc(S.sync.err)}</b></p>` : ''}<div class="actions"><button class="btn sec" data-act="sync">${t('syncNow')}</button><button class="btn txt" data-act="syncoff">${t('disable')}</button></div>`
    : `<p>${a('https://github.com/settings/tokens/new?scopes=gist&description=svitlo-sync', t('autoStep'))}</p><form data-form="sync"><div class="inline"><label class="field"><span>${t('token')}</span><input name="token" type="password" autocomplete="off" required></label><button class="btn sec">${t('enable')}</button></div></form>`}</section>
<section><h2>${t('calendar')}</h2><p>${t('calHelp')}</p>${p ? (pages ? `<div class="actions"><a class="btn sec" href="${web}">${t('calApple')}</a><a class="btn sec" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(web)}" target="_blank" rel="noopener">${t('calGoogle')}</a></div><p class="mute small">${esc(p.name)}, ${t('queueShort', { q: p.queue })}. ${t('calLag')}</p>` : `<p class="mute">${t('calPages')}</p>`) : ''}</section>
<section><h2>${t('install')}</h2>${ui.installer ? `<button class="btn" data-act="install">${t('installB')}</button>` : `<p>${t('installAnd')}</p><p>${t('installIos')}</p>`}</section>
<section><h2>${t('look')}</h2><h3>${t('theme')}</h3>${seg('theme', S.theme, [['auto', t('thAuto')], ['light', t('thLight')], ['dark', t('thDark')]])}<p class="mute small">${t('thHelp')}</p><h3>${t('lang')}</h3>${seg('lang', S.lang, [['uk', 'Українська'], ['ru', 'Русский']])}</section>
<section><h2>${t('about')}</h2><p>${t('aboutText', { a: a('https://github.com/uapowerguardkit/outage-data-ua', 'outage-data-ua'), b: a('https://github.com/termit-uanic/wattlo-data', 'wattlo-data'), e: a('https://github.com/AlexSoft132/outage-data', 'outage-data'), c: a('https://svitlobot.in.ua', 'Світлобот (CC BY 4.0)'), d: a('https://github.com/vkardin/koly', 'Koly') })}</p><div class="actions"><a href="${OPS.dtek.site}" target="_blank" rel="noopener">${t('opDtek')}</a><a href="${OPS.cek.site}" target="_blank" rel="noopener">${t('opCek')}</a></div></section>
</div></div>`;
}
function render() { if (ui.tab === 'now') nowPage(); else if (ui.tab === 'stats') statsScreen(); else placesPage(); }

/* ---------- форма адреси ---------- */
const F = {};
function openForm(p) {
  Object.assign(F, { id: p?.id ?? null, mode: p && !p.street ? 'manual' : 'addr', city: p?.city || 'Дніпро', street: p?.street ?? '', house: p?.house ?? '', op: p?.op ?? 'dtek', queue: p?.queue ?? null, options: null, name: p?.name ?? '', houses: null });
  dlg.innerHTML = '<div class="form"></div>'; drawForm(); dlg.showModal(); if (p?.street) pickStreet(p.street, p.house);
}
async function drawForm() {
  const f = $('.form', dlg); const idx = await addrIndex().catch(() => null); if (!idx) F.mode = 'manual';
  const cities = idx ? Object.entries(idx.cities).sort((a, b) => b[1][2] - a[1][2]) : [];
  f.innerHTML = `<h2>${t(F.id ? 'edit' : 'add')}</h2>${F.mode === 'addr' ? `
<label class="field"><span>${t('city')}</span><select name="city">${cities.map(([c]) => `<option${c === F.city ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
<label class="field"><span>${t('street')}</span><input name="street" value="${esc(F.street)}" placeholder="${t('streetPh')}" autocomplete="off"></label><div id="streets"></div><div id="houses"></div>
<div id="found"></div><p class="mute small" style="margin-top:18px">${t('addrNote', { n: idx.houses.toLocaleString(lang()), d: dateStr(idx.asOf) })}</p>
<button class="btn txt" data-f="manual">${t('manual')}</button>` : `
<p>${t('manualHelp')} <a href="${OPS[F.op].site}" target="_blank" rel="noopener">${t('official')}</a></p>
<div class="field" style="margin-top:16px"><span>${t('operator')}</span><div class="panel"><div class="seg">${['dtek', 'cek'].map((o) => `<button data-fop="${o}" aria-pressed="${o === F.op}">${t(o === 'dtek' ? 'opDtek' : 'opCek')}</button>`).join('')}</div></div></div>
<div class="chips num">${OPS[F.op].queues.map((q) => `<button data-fq="${q}" aria-pressed="${q === F.queue}">${q}</button>`).join('')}</div><div id="found"></div>${idx ? `<button class="btn txt" data-f="addr">${t('byAddr')}</button>` : ''}`}
<div class="actions"><button class="btn" data-f="save">${t('save')}</button><button class="btn sec" data-f="close">${t('cancel')}</button></div>`;
  drawFound();
}
function drawFound() {
  const box = $('#found', dlg); if (!box) return; const btn = $('[data-f=save]', dlg); btn.disabled = !F.queue;
  const pick = F.options?.length > 1 ? `<p style="margin-top:18px">${t('twoQ')}</p><div class="chips num">${F.options.map((o) => `<button data-fo="${o.op}:${o.queue}" aria-pressed="${o.queue === F.queue && o.op === F.op}">${o.queue}${F.options.some((x) => x.op !== o.op) ? ` ${t(o.op === 'dtek' ? 'opDtek' : 'opCek')}` : ''}</button>`).join('')}</div>` : '';
  const old = $('[name=name]', box)?.value; if (old != null) F.name = old;
  box.innerHTML = pick + (F.queue ? `<div class="found pl" style="border:0;padding:0"><div class="no num">${F.queue}</div><div><b>${t('queue', { q: F.queue })}</b>, ${t(F.op === 'dtek' ? 'opDtek' : 'opCek')}</div></div>
<label class="field" style="margin-top:16px"><span>${t('name')}</span><input name="name" maxlength="40" value="${esc(F.name)}" placeholder="${t('names').split(',')[0]}"></label><div class="chips">${t('names').split(',').map((n) => `<button data-fn="${n}">${n}</button>`).join('')}</div>` : '');
}
let typing;
async function suggest(q) {
  const box = $('#streets', dlg); F.street = ''; F.queue = null; F.options = null; $('#houses', dlg).innerHTML = ''; drawFound();
  const list = findStreets(await cityStreets(F.city), q); if (!box.isConnected) return;
  box.innerHTML = q.trim().length < 2 ? '' : list.length ? `<div class="list">${list.map((s) => `<button data-street="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : `<p class="small" style="margin-top:8px">${t('noStreet')}</p>`;
}
async function pickStreet(s, houseNo) {
  const all = streetHouses((await cityStreets(F.city))[s]); F.street = s; F.houses = all;
  const inp = $('[name=street]', dlg); if (!inp) return; inp.value = s; $('#streets', dlg).innerHTML = '';
  $('#houses', dlg).innerHTML = `<label class="field" style="margin-top:16px"><span>${t('house')}</span><input name="house" value="${esc(houseNo ?? '')}" placeholder="${t('housePh')}" autocomplete="off"></label><div class="chips num" id="hchips"></div>`;
  drawHouses(houseNo ?? ''); if (!houseNo) $('[name=house]', dlg).focus();
}
function drawHouses(q) {
  const list = findHouses(F.houses, q); const names = [...new Set(list.map((h) => h.house))]; const box = $('#hchips', dlg);
  box.innerHTML = names.length ? names.slice(0, 80).map((h) => `<button data-house="${esc(h)}" aria-pressed="${h === F.house}">${esc(h)}</button>`).join('') : `<p class="small">${t('noHouse')}</p>`;
}
function pickHouse(h) {
  F.house = h; $('[name=house]', dlg).value = h; F.options = F.houses.filter((x) => x.house === h).flatMap((x) => x.queues.map((queue) => ({ op: x.op, queue })));
  if (F.options.length === 1) Object.assign(F, F.options[0]); else F.queue = null;
  drawHouses(h); drawFound(); $('#found', dlg).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function saveForm() {
  const name = ($('[name=name]', dlg)?.value.trim() || F.house && `${F.street}, ${F.house}` || t('names').split(',')[0]).slice(0, 40); const addr = F.mode === 'addr';
  const p = { id: F.id ?? Math.random().toString(36).slice(2, 7), name, op: F.op, queue: F.queue, city: addr ? F.city : '', street: addr ? F.street : '', house: addr ? F.house : '', m: Date.now() };
  const i = S.places.findIndex((x) => x.id === p.id); if (i >= 0) p.m = Math.max(p.m, S.places[i].m + 1); if (i < 0) S.places.push(p); else S.places[i] = p;
  delete S.moved[p.id]; S.active = p.id; if (i < 0) { ui.tab = 'now'; ui.wake = true; } save(); dlg.close(); toast(t('added')); render(); refresh(); autoSync();
}

/* ---------- синхронізація ---------- */
async function autoSync(loud) {
  if (!S.sync) return;
  try {
    const r = await syncGist(S.sync, { places: S.places, del: S.del }); const changed = JSON.stringify(r.places) !== JSON.stringify(S.places);
    S.places = r.places; S.del = r.del; Object.assign(S.sync, { gist: r.gist, at: Date.now(), err: null }); save(); if (changed) await refresh();
  } catch (e) { S.sync.err = t('syncErr', { x: e.code === 'token' ? t('badToken') : e.code === 'key' ? t('noKey') : e.message }); save(); if (loud) toast(S.sync.err); }
  if (ui.tab === 'places') render();
}
function importLink(text) {
  const d = unpackLink(text); if (!d || (!d.places.length && !d.sync)) return false;
  const before = S.places.length; const m = mergePlaces({ places: S.places, del: {} }, { places: d.places, del: {} });
  S.places = m.places; for (const p of d.places) delete S.del[p.id]; if (d.sync) S.sync = d.sync; save(); toast(t('imported', { n: S.places.length - before })); return true;
}
async function checkMoves() { // раз на добу звіряє збережені адреси з довідником
  const today = kyiv().date; if (S.movedAt === today) return;
  for (const p of S.places) { const r = await recheck(p).catch(() => null); if (r) S.moved[p.id] = r; else delete S.moved[p.id]; }
  S.movedAt = today; save(); if (Object.keys(S.moved).length && ui.tab === 'now') render();
}

/* ---------- події ---------- */
let toastT;
function toast(s) { const el = $('#toast'); el.textContent = s; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 3200); }
const copy = async (s) => { try { await navigator.clipboard.writeText(s); toast(t('copied')); } catch { prompt(t('copyLink'), s); } };
const ACT = {
  add: () => openForm(), refresh: () => refresh(true), copylink: () => copy(packLink(S.places, S.sync)), sync: () => autoSync(true),
  read: () => { S.read = D[place().op].attention; save(); render(); },
  syncoff: () => { S.sync = null; save(); render(); }, allrows: () => { ui.allRows = true; redrawTable(); },
  install: async () => { await ui.installer.prompt(); ui.installer = null; render(); },
  shareday: async () => { const p = place(); const c = ctx(p); if (await shareDay({ bits: c.bits(c.today), date: c.today, title: t('today'), queue: p.queue }) === 'saved') toast(t('saved')); },
  sharestats: async () => { const me = statRows(); if (me.rows.length && await shareStats({ me, queue: statTarget().queue }) === 'saved') toast(t('saved')); },
  csv: () => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv(statRows().rows)], { type: 'text/csv' })), download: `svitlo-${statTarget().queue}.csv` }); a.click(); },
};
function redrawTable() { const h = $('#tbl h2'); $('#tbl').innerHTML = h.outerHTML + table(statRows().rows, ui.sort, ui.allRows); }
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b || b.closest('dialog')) return; const d = b.dataset;
  if (d.act) ACT[d.act]();
  else if (d.tab) { ui.tab = d.tab; history.replaceState(null, '', d.tab === 'now' ? location.pathname : `#${d.tab}`); scrollTo(0, 0); render(); if (d.tab === 'stats' && !D[statTarget().op]) refresh(); }
  else if (d.place) { S.active = d.place; ui.tab = 'now'; ui.statSel = null; history.replaceState(null, '', location.pathname); save(); render(); }
  else if (d.view) { S.view = d.view; save(); const x = scrollX; const y = scrollY; const sl = $('.stage .seg').scrollLeft; render(); $('.stage .seg').scrollLeft = sl; scrollTo(x, y); $(`[data-view=${d.view}]`).focus({ preventScroll: true }); }
  else if (d.period) { S.period = d.period; ui.allRows = false; save(); render(); }
  else if (d.sort) { ui.sort = { key: d.sort, dir: ui.sort.key === d.sort ? -ui.sort.dir : -1 }; redrawTable(); $(`[data-sort=${d.sort}]`).focus(); }
  else if (d.set) { const [k, v] = d.set.split(':'); S[k] = v; if (k === 'lang') setLang(v); save(); render(); }
  else if (d.edit) openForm(S.places.find((p) => p.id === d.edit));
  else if (d.del) { const p = S.places.find((x) => x.id === d.del); if (confirm(t('delQ', { n: p.name }))) { S.places = S.places.filter((x) => x !== p); S.del[p.id] = Math.max(Date.now(), p.m); if (S.active === p.id) S.active = null; save(); render(); toast(t('deleted')); autoSync(); } }
  else if (d.seen) { const [k, day] = d.seen.split('|'); const m = /^(\w+)-(.+)$/.exec(k); S.seen[d.seen] = D[m[1]].days[day][m[2]]; save(); render(); }
  else if (d.move) { const p = S.places.find((x) => x.id === d.move); Object.assign(p, S.moved[p.id], { m: Math.max(Date.now(), p.m + 1) }); delete S.moved[p.id]; save(); refresh(); autoSync(); }
});
dlg.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset; ev.preventDefault();
  if (d.f === 'close') dlg.close(); else if (d.f === 'save') saveForm();
  else if (d.f) { F.mode = d.f; F.queue = null; F.options = null; drawForm(); }
  else if (d.street) pickStreet(d.street); else if (d.house) pickHouse(d.house);
  else if (d.fop) { F.op = d.fop; F.queue = null; drawForm(); } else if (d.fq) { F.queue = d.fq; drawForm(); }
  else if (d.fo) { [F.op, F.queue] = d.fo.split(':'); drawFound(); } else if (d.fn) $('[name=name]', dlg).value = d.fn;
});
dlg.addEventListener('input', (ev) => {
  const { name, value } = ev.target;
  if (name === 'street') { clearTimeout(typing); typing = setTimeout(() => suggest(value), 90); }
  if (name === 'house') { F.house = ''; F.queue = null; F.options = null; drawHouses(value); drawFound(); }
});
dlg.addEventListener('change', (ev) => { if (ev.target.name === 'city') { F.city = ev.target.value; $('[name=street]', dlg).value = ''; suggest(''); } });
dlg.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || ev.target.tagName !== 'INPUT') return; ev.preventDefault();
  if (ev.target.name === 'street') $('#streets button', dlg)?.click(); else if (ev.target.name === 'house') $('#hchips button', dlg)?.click(); else if (F.queue) saveForm();
});
document.addEventListener('change', (ev) => { if (ev.target.id === 'statq') { ui.statSel = ev.target.value; ui.allRows = false; if (D[statTarget().op]?.history) render(); else refresh(); } });
document.addEventListener('submit', (ev) => {
  const f = ev.target; ev.preventDefault();
  if (f.dataset.form === 'import') { if (importLink(f.link.value)) { render(); refresh(); autoSync(); } else toast(t('badLink')); }
  if (f.dataset.form === 'sync') { S.sync = { token: f.token.value.trim(), key: newKey(), gist: null }; save(); autoSync(true); }
});
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ui.installer = e; if (ui.tab === 'places') render(); });
addEventListener('hashchange', () => { if (importLink(location.hash)) { history.replaceState(null, '', location.pathname); ui.tab = 'now'; refresh(); autoSync(); } });
let lastW = innerWidth; addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; if (ui.tab === 'stats') render(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); autoSync(); } });
setInterval(() => { if (!document.hidden && ui.tab === 'now' && !dlg.open && place()) { const y = scrollY; const sl = $('.stage .seg')?.scrollLeft; nowPage(); if (sl) $('.stage .seg').scrollLeft = sl; scrollTo(0, y); } }, 30000);
setInterval(() => { if (!document.hidden) refresh(); }, 300000);
bindTips(document.body, $('#tip'));

if (importLink(location.hash)) history.replaceState(null, '', location.pathname);
render();
refresh().then(() => { checkMoves(); autoSync(); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
export { S, kyivMs };
