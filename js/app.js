import { OPS, addDays, hhmm, hoursOff, kyiv, kyivMs, mergeSources, parseGpv, parseHistory, parseSlots, timeline, unpack } from './core.js';
import { dateStr, dur, hrs, lang, setLang, t } from './i18n.js';
import { VIEWS, bindTips, donut, esc, offText, strip } from './views.js';
import { compute, csv, statsPage, table } from './stats.js';
import { addrIndex, cityStreets, findHouses, findStreets, recheck, streetHouses } from './addr.js';
import { fromFile, mergePlaces, packLink, restore, toFile, unpackLink } from './sync.js';
import { available, finishLogin, login, logout, needsTap, preloadGoogle, syncCloud } from './cloud.js';
import { othersPage } from './others.js';
import { shareDay, shareStats } from './share.js';
import { compare, cleanFact, fromInput, live, make, ongoing, planned, put, stateNow, toInput, touch } from './facts.js';
import { factBox, factCsv, factPage, modeSwitch, span } from './factpage.js';
import { PAIRS, applyColors, far, okColor, themeColors } from './colors.js';
import { DARK, LIGHT, sample } from './themes.js';

const $ = (s, r = document) => r.querySelector(s);
const main = $('#main'); const dlg = $('#dialog');

/* ---------- стан на пристрої ---------- */
const KEY = 'svitlo.v1';
const S = { places: [], del: {}, active: null, lang: navigator.language?.startsWith('ru') ? 'ru' : 'uk', theme: 'auto', light: 'sun', dark: 'night', colors: null, period: '30', cloud: null, dirty: false, seen: {}, moved: {}, facts: [], statMode: 'plan' };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* приватний режим */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* приватний режим */ } };
const ui = { tab: ['stats', 'places', 'settings'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'now', statSel: null, sort: { key: 'date', dir: -1 }, allRows: false, installer: null, busy: false, view: 'dial' }; // щоразу відкривається годинник
for (const k of ['sync', 'view', 'power']) delete S[k];
if (S.colors && !(okColor(S.colors.lit) && okColor(S.colors.dark))) S.colors = null;
S.facts = S.facts.map(cleanFact).filter(Boolean);
if (!LIGHT[S.light]) S.light = 'sun';
if (!DARK[S.dark]) S.dark = 'night';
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
  const line = timeline(D[p.op]?.days ?? {}, p.queue, addDays(n.date, -1), 4); const tl = line.filter((x) => x.b > ms); const marks = live(S.facts, p.id); const slot = tl[0]?.state === '1' ? tl[0] : null;
  return { ms, id: p.id, today: n.date, tomorrow: addDays(n.date, 1), nowMin: n.min, op: p.op, queue: p.queue, queues: OPS[p.op].queues, places: S.places, day, marks, slot, real: stateNow(marks, slot, ms),
    bits: (d) => day(d, p.op)?.[p.queue] ?? null, tl };
}
function status(c) {
  const cur = c.tl[0]; const next = c.tl[1];
  if (c.real === '1' && cur?.state !== '1') {
    const f = ongoing(S.facts, c.id); const k = kyiv(f.a);
    return { power: 'off', title: t('isOff'), html: `${t('fOffExtra', { t: `${k.date === c.today ? '' : `${dateStr(k.date, { day: 'numeric', month: 'short' })} `}${hhmm(k.min)}` })} <span class="big">${dur((c.ms - f.a) / 6e4)}</span>${cur?.state === '0' ? t('fOffExtraSub') : ''}` };
  }
  if (c.real === '0' && cur?.state === '1') return { power: 'on', title: t('isOn'), html: next?.state == null ? '' : t('fOnEarly', { t: `${kyiv(next.a).date === c.today ? '' : t('tomorrowW')}${hhmm(kyiv(next.a).min)}` }) };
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
    const h = hoursOff(a); const second = b ? (hoursOff(b) ? t('factOffT', { x: hrs(hoursOff(b)) }) : t('factT0')) : t('factTq');
    out.push(`${h ? t('factOff', { x: hrs(h) }) : t('factClean')}, ${second}.`);
  }
  const lit = c.tl.filter((x, i) => x.state === '0' && c.tl[i + 1]?.state != null).map((x) => ({ a: Math.max(x.a, c.ms), b: x.b })).sort((p, q) => q.b - q.a - (p.b - p.a))[0];
  if (lit) {
    const f = kyiv(lit.a); const e = kyiv(lit.b); const min = Math.round((lit.b - lit.a) / 6e4); const word = (d) => t(d === c.today ? 'todayW' : 'tomorrowW');
    const end = e.date === f.date ? `–${hhmm(e.min)}` : e.min === 0 ? '–24:00' : ` – ${word(e.date)}${hhmm(e.min)}`; // опівночі доба ще та сама
    out.push(`${t('window', { x: `${word(f.date)}${hhmm(f.min)}${end}, ${min % 30 ? dur(min) : hrs(min / 60)}` })}.`);
  }
  return out.map((x) => `<p>${x}</p>`).join('');
}

/* ---------- екрани ---------- */
const ICON = {
  now: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 21V5l8-3 8 3v16zM9 9h2M13 9h2M9 13h2M13 13h2M10 21v-4h4v4"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 21h18M6 18v-6M11 18V6M16 18v-9M20 18v-3"/></svg>',
  places: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 7h9M18 7h3M3 17h3M12 17h9"/><circle cx="15" cy="7" r="2.8"/><circle cx="9" cy="17" r="2.8"/></svg>',
};
const TABS = Object.keys(ICON);
const late = () => { const m = kyiv().min; return m >= 22 * 60 || m < 7 * 60; }; // уночі яскравий екран сліпить, навіть коли світло є
function chrome(power) {
  if (ui.tab !== 'settings') ui.preview = null;
  const look = ui.preview ?? (S.theme === 'dark' || (S.theme === 'auto' && (power === 'off' || late())) ? 'night' : 'day');
  const theme = look === 'night' ? S.dark : S.light;
  Object.assign(document.documentElement.dataset, { look, theme }); if (S.last !== `${look}:${theme}` && !ui.preview) { S.last = `${look}:${theme}`; save(); } document.body.dataset.power = power;
  applyColors(S.colors);
  $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--sky').trim();
  document.title = t('app');
  $('#tabs').innerHTML = TABS.map((k) => `<button data-tab="${k}"${ui.tab === k ? ' aria-current="page"' : ''}>${ICON[k]}${t(k)}</button>`).join('');
  $('#plates').innerHTML = S.places.length ? `${S.places.map((p) => `<button class="plate" data-place="${p.id}" aria-pressed="${p.id === place()?.id && ui.tab === 'now'}"><b class="num">${p.queue}</b>${esc(p.name)}</button>`).join('')}<button class="plate plus" data-act="add" aria-label="${t('add')}">+</button>` : `<span class="plate app"><b>${t('app')}</b></span>`;
}
function notes(c, p) {
  const out = []; const d = D[p.op];
  if (!d) return '';
  if (S.dirty && needsTap(S.cloud)) { preloadGoogle().catch(() => {}); out.push(`<div class="note"><div>${t('cAgain')}</div><button class="btn sec" data-act="sync">${t('syncNow')}</button></div>`); }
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
    main.innerHTML = `<div class="hero"><div class="hero-in"><div class="welcome"><h1>${t('hello')}</h1><p>${t('helloSub')}</p><button class="btn" data-act="add">${t('add')}</button></div><div class="stage"><div class="hbox">${donut(D.dtek?.days[kyiv().date]?.['4.1'] ?? null, t('today'), kyiv().min)}</div></div></div></div>`;
    return;
  }
  const c = ctx(p); const st = status(c); chrome(st.power);
  if (!D[p.op]) { main.innerHTML = '<div class="hero" style="min-height:80dvh"></div>'; return; }
  const views = Object.entries(VIEWS).filter(([k]) => k !== 'mine' || S.places.length > 1); const v = views.find(([k]) => k === ui.view) ?? views[0];
  const d = D[p.op]; const tm = (ms) => { const k = kyiv(ms); return `${k.date === c.today ? '' : `${dateStr(k.date, { day: 'numeric', month: 'short' })} `}${hhmm(k.min)}`; };
  main.innerHTML = `<div class="hero"><div class="hero-in"><div class="status"><h1>${st.title}</h1><p class="next">${st.html}</p></div>
<div class="stage"><div class="seg" role="group">${views.map(([k, x]) => `<button data-view="${k}" aria-pressed="${k === v[0]}">${t(x[0])}</button>`).join('')}</div><div id="view">${v[1][1](c)}</div></div>
<div class="side"><div class="facts">${facts(c)}</div>${factBlock(c, p)}</div></div></div>
<div class="notes">${notes(c, p)}</div>
<div class="foot"><p>${d.pub ? `${t('updated', { a: tm(d.pub), b: tm(d.checked) })} ` : ''}${t('sched')}</p><div class="actions"><button class="btn sec" data-act="refresh">${t('refresh')}</button>${c.bits(c.today) ? `<button class="btn" data-act="shareday">${t('shareDay')}</button>` : ''}</div></div>`;
}
const bitsOf = (d, op, q) => D[op]?.days[d]?.[q] ?? null;
function factBlock(c, p) {
  const plan = planned(p, bitsOf, addDays(c.today, -2), c.today); const ended = plan.filter((x) => x.b <= c.ms);
  const last = compare(plan, c.marks, c.ms).find((e) => e.kind === 'todo' && c.ms - e.plan.b < 36 * 36e5)?.plan ?? null;
  return factBox({ marks: c.marks, slot: c.slot, st: c.real, last, lastPlanEnd: ended[ended.length - 1]?.b ?? 0, today: c.today });
}
function factScreen() {
  const p = S.places.find((x) => x.id === ui.factP) ?? place(); const c = ctx(p); chrome(status(ctx(place())).power);
  const dates = Object.keys(D[p.op]?.days ?? {}).sort(); if (!dates.length) { main.innerHTML = `<div class="page"><p>${D[p.op] ? t('histErr') : ''}</p></div>`; return null; }
  const from = S.period === 'all' ? dates[0] : [dates[0], addDays(c.today, 1 - Number(S.period))].sort()[1]; const start = kyivMs(from, 0);
  const r = factPage({ places: S.places, p, plan: planned(p, bitsOf, from, addDays(c.today, 1)), marks: c.marks.filter((f) => (f.b ?? c.ms) > start), from, now: c.ms, period: S.period, all: ui.allRows, width: document.documentElement.clientWidth - (document.documentElement.dataset.theme.startsWith('glass') ? 44 : 0) });
  main.innerHTML = r.html; return r.events;
}
function statTarget() {
  const p = place(); const v = ui.statSel ?? (p ? `${p.op}:${p.queue}` : 'dtek:1.1'); const [op, queue] = v.split(':');
  return { v, op, queue };
}
function statsScreen() {
  if (S.statMode === 'fact' && S.places.length) { factScreen(); return; }
  const s = statTarget(); const h = D[s.op]?.history; const p = place(); chrome(p && D[p.op] ? status(ctx(p)).power : 'on');
  if (!h) { main.innerHTML = `<div class="page"><p>${D[s.op] ? t('histErr') : ''}</p></div>`; return; }
  const mine = S.places.map((x) => ({ v: `${x.op}:${x.queue}`, l: `${x.name}, ${x.queue}` })); const rest = Object.entries(OPS).flatMap(([op, o]) => o.queues.map((q) => ({ v: `${op}:${q}`, l: `${t(op === 'dtek' ? 'opDtek' : 'opCek')} ${q}` })));
  const common = { head: modeSwitch(S.statMode === 'others' ? 'others' : 'plan', !!S.places.length), history: h, options: [...mine, ...rest.filter((r) => !mine.some((m) => m.v === r.v))], sel: s.v, queues: OPS[s.op].queues, op: s.op, queue: s.queue, today: kyiv().date, now: kyiv(), period: S.period, sort: ui.sort, allRows: ui.allRows, width: document.documentElement.clientWidth - (document.documentElement.dataset.theme.startsWith('glass') ? 44 : 0) };
  if (S.statMode !== 'others') { main.innerHTML = statsPage(common); return; }
  const named = (op, q) => S.places.filter((x) => x.op === op && x.queue === q).map((x) => x.name).join(', '); const all = Object.entries(OPS).flatMap(([op, o]) => o.queues.map((q) => ({ op, q, v: `${op}:${q}`, place: named(op, q) }))).filter((x) => x.v !== s.v && (x.op === s.op || x.place) && D[x.op]?.history);
  const list = all.map((x) => ({ ...x, label: `${x.place ? `${x.place}, ` : ''}${x.q}${x.op === s.op ? '' : ` (${t(x.op === 'dtek' ? 'opDtek' : 'opCek')})`}`, bits: (d) => { const b = D[x.op].history.days[d]?.q[x.q]; return b ? unpack(b) : null; } })).sort((a, b) => !!b.place - !!a.place);
  main.innerHTML = othersPage({ ...common, list, vs: ui.vs });
}
const statRows = () => { const s = statTarget(); return compute(D[s.op].history, s.queue, OPS[s.op].queues, kyiv().date, S.period).me; };

const cloudName = (k) => (k === 'google' ? 'Google Drive' : 'Dropbox');
function cloudBox() {
  const c = S.cloud; const any = available.dropbox || available.google;
  if (!c) return any ? `<p>${t('cHelp')}</p><div class="actions">${['dropbox', 'google'].filter((k) => available[k]).map((k) => `<button class="btn" data-cloud="${k}">${t('cLoginTo', { x: cloudName(k) })}</button>`).join('')}</div>${available.google ? `<p class="mute small">${t('cGoogleNote')}</p>` : ''}` : `<p>${t('cHelp')}</p><p class="mute">${t('cSetup')}</p>`;
  const at = c.at ? new Date(c.at).toLocaleString(S.lang === 'ru' ? 'ru-RU' : 'uk-UA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : t('never'); const err = c.err ?? (needsTap(c) && S.dirty ? 'cAgain' : null);
  return `<p>${t('cOn', { x: cloudName(c.kind), t: at })}</p>${err ? `<p role="alert"><b>${t(err)}</b></p>${c.why ? `<p class="mute small why">${esc(c.why)}</p>` : ''}` : ''}<div class="actions">${err === 'cLogin' || err === 'cScope' ? `<button class="btn" data-cloud="${c.kind}">${t('cLoginTo', { x: cloudName(c.kind) })}</button>` : `<button class="btn sec" data-act="sync">${t('syncNow')}</button>`}<button class="btn txt" data-act="syncoff">${t('cOff')}</button></div><p class="mute small">${t('cOffNote')}</p>`;
}
function colorBox() {
  const c = S.colors ?? themeColors(); const p = place(); const bits = (p && D[p.op]?.days[kyiv().date]?.[p.queue]) || ''; const demo = /01|10/.test(bits) ? bits : '000000000000111111110000000000001111111100000000';
  return `<h2>${t('colH')}</h2><p>${t('colHelp')}</p><div class="pairs" role="group">${PAIRS.map(([a, b], i) => `<button data-pair="${a}:${b}" aria-label="${t('colPair', { n: i + 1 })}" aria-pressed="${S.colors?.lit === a && S.colors?.dark === b}" style="background:linear-gradient(115deg,${a} 50%,${b} 50%)"></button>`).join('')}</div>
<div class="picks"><label class="pick"><input type="color" name="lit" value="${c.lit}">${t('lgOn')}</label><label class="pick"><input type="color" name="dark" value="${c.dark}">${t('isOff')}</label>${S.colors ? `<button class="btn txt" data-act="colreset">${t('colReset')}</button>` : ''}</div>
<div class="cprev">${strip(demo, t('today'))}<p id="colwarn" role="status" class="small" style="margin-top:8px">${S.colors && far(c.lit, c.dark) < 0.18 ? t('colClose') : ''}</p></div>`;
}
async function placesPage() {
  const p = place(); chrome(p && D[p.op] ? status(ctx(p)).power : 'on');
  const { default: qrcode } = await import('./qrcode.mjs'); if (ui.tab !== 'places') return;
  let qr = '';
  if (S.places.length) { const q = qrcode(0, 'L'); q.addData(packLink(S.places)); q.make(); qr = `<div class="qr">${q.createSvgTag({ scalable: true, margin: 0 })}</div>`; }
  const pages = !!ownRaw() || location.protocol === 'https:'; const ics = p && new URL(`data/ics/${p.op}-${p.queue}.ics`, location.href).href.split('#')[0]; const web = ics?.replace(/^https?/, 'webcal');
  main.innerHTML = `<div class="page panel"><section><div class="bar"><h2>${t('places')}</h2><button class="btn" data-act="add">${t('add')}</button></div>
<div class="plist">${S.places.map((x) => `<div class="pl"><div class="no num">${x.queue}</div><div class="tx"><h3>${esc(x.name)}</h3><p class="mute">${esc([x.city, x.street, x.house].filter(Boolean).join(', ') || t('queueShort', { q: x.queue }))} (${t(x.op === 'dtek' ? 'opDtek' : 'opCek')})</p></div><div class="actions"><button class="btn txt" data-edit="${x.id}">${t('edit')}</button><button class="btn txt" data-del="${x.id}">${t('del')}</button></div></div>`).join('')}</div></section>
<div class="settings">
<section><h2>${t('devices')}</h2>${qr ? `<p>${t('qrHelp')}</p>${qr}<button class="btn sec" data-act="copylink">${t('copyLink')}</button>` : ''}
<form data-form="import"><div class="inline"><label class="field"><span>${t('paste')}</span><input name="link" autocomplete="off" inputmode="url"></label><button class="btn sec">${t('importB')}</button></div><p class="mute small" style="margin-top:8px">${t('pasteIos')}</p></form><button class="btn txt" data-tab="settings">${t('cElse')}</button></section>
<section><h2>${t('calendar')}</h2><p>${t('calHelp')}</p>${p ? (pages ? `<div class="actions"><a class="btn sec" href="${web}">${t('calApple')}</a><a class="btn sec" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(web)}" target="_blank" rel="noopener">${t('calGoogle')}</a></div><p class="mute small">${esc(p.name)}, ${t('queueShort', { q: p.queue })}. ${t('calLag')}</p>` : `<p class="mute">${t('calPages')}</p>`) : ''}</section>
</div></div>`;
}
function settingsPage() {
  const p = place(); chrome(p && D[p.op] ? status(ctx(p)).power : 'on');
  if (available.google) preloadGoogle().catch(() => {});
  const seg = (name, val, list) => `<div class="seg" role="group">${list.map(([v, l]) => `<button data-set="${name}:${v}" aria-pressed="${v === val}">${l}</button>`).join('')}</div>`;
  const swatches = (kind, list) => `<div class="themes ${kind}" role="group">${Object.entries(list).map(([id, n]) => `<button class="th" data-th="${kind}:${id}" aria-pressed="${S[kind] === id}">${sample(id)}<span>${n[S.lang === 'ru' ? 1 : 0]}</span></button>`).join('')}</div>`;
  const a = (u, n) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`;
  main.innerHTML = `<div class="page panel"><div class="settings">
<section class="wide" id="look"><h2>${t('look')}</h2>${seg('theme', S.theme, [['auto', t('thAuto')], ['light', t('thLight')], ['dark', t('thDark')]])}<p class="mute small">${t('thHelp')}</p>
${S.theme !== 'light' ? `<h3>${t('darkOnes')}</h3>${swatches('dark', DARK)}` : ''}${S.theme !== 'dark' ? `<h3>${t('lightOnes')}</h3>${swatches('light', LIGHT)}` : ''}</section>
<section class="wide" id="colors">${colorBox()}</section>
<section id="cloud"><h2>${t('cTitle')}</h2>${cloudBox()}<div class="copy"><p class="small">${t('cCopy')}</p><div class="actions"><button class="btn txt" data-act="backup">${t('cBackup')}</button><label class="btn txt" tabindex="0">${t('cRestore')}<input type="file" id="restore" accept=".json,application/json" hidden></label></div></div></section>
<div class="stack"><section><h2>${t('lang')}</h2>${seg('lang', S.lang, [['uk', 'Українська'], ['ru', 'Русский']])}</section>
<section><h2>${t('install')}</h2>${ui.installer ? `<button class="btn" data-act="install">${t('installB')}</button>` : `<p>${t('installAnd')}</p><p>${t('installIos')}</p>`}</section></div>
<section class="wide"><h2>${t('about')}</h2><p>${t('aboutText', { a: a('https://github.com/uapowerguardkit/outage-data-ua', 'outage-data-ua'), b: a('https://github.com/termit-uanic/wattlo-data', 'wattlo-data'), e: a('https://github.com/AlexSoft132/outage-data', 'outage-data'), c: a('https://svitlobot.in.ua', 'Світлобот (CC BY 4.0)'), d: a('https://github.com/vkardin/koly', 'Koly') })}</p><div class="actions"><a href="${OPS.dtek.site}" target="_blank" rel="noopener">${t('opDtek')}</a><a href="${OPS.cek.site}" target="_blank" rel="noopener">${t('opCek')}</a></div></section>
</div></div>`;
}
/* Ряди, що гортаються вбік: після перемальовування лишаються там, де були, а вперше показують вибране. */
const SIDEWAYS = ['.stage .seg', '.houses', '.themes.dark', '.themes.light'];
function edges() { document.querySelectorAll('.seg').forEach((e) => e.toggleAttribute('data-more', e.scrollWidth - e.clientWidth - e.scrollLeft > 2)); }
function render() {
  const at = SIDEWAYS.map((s) => $(s)?.scrollLeft); const done = { now: nowPage, stats: statsScreen, places: placesPage, settings: settingsPage }[ui.tab]();
  SIDEWAYS.forEach((s, i) => {
    const e = $(s); if (!e) return; const on = $('[aria-pressed=true]', e);
    e.scrollLeft = at[i] ?? (on ? on.offsetLeft - (e.clientWidth - on.offsetWidth) / 2 : 0);
  });
  edges(); return done;
}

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
<div id="found"></div><p class="mute small" style="margin-top:16px">${t('addrNote', { n: idx.houses.toLocaleString(lang()), d: dateStr(idx.asOf) })}</p>
<button class="btn txt" data-f="manual">${t('manual')}</button>` : `
<p>${t('manualHelp')} <a href="${OPS[F.op].site}" target="_blank" rel="noopener">${t('official')}</a></p>
<div class="field" style="margin-top:16px"><span>${t('operator')}</span><div class="panel"><div class="seg">${['dtek', 'cek'].map((o) => `<button data-fop="${o}" aria-pressed="${o === F.op}">${t(o === 'dtek' ? 'opDtek' : 'opCek')}</button>`).join('')}</div></div></div>
<div class="chips num">${OPS[F.op].queues.map((q) => `<button data-fq="${q}" aria-pressed="${q === F.queue}">${q}</button>`).join('')}</div><div id="found"></div>${idx ? `<button class="btn txt" data-f="addr">${t('byAddr')}</button>` : ''}`}
<div class="actions"><button class="btn" data-f="save">${t('save')}</button><button class="btn sec" data-f="close">${t('cancel')}</button></div>`;
  drawFound();
}
function drawFound() {
  const box = $('#found', dlg); if (!box) return; const btn = $('[data-f=save]', dlg); btn.disabled = !F.queue;
  const pick = F.options?.length > 1 ? `<p style="margin-top:16px">${t('twoQ')}</p><div class="chips num">${F.options.map((o) => `<button data-fo="${o.op}:${o.queue}" aria-pressed="${o.queue === F.queue && o.op === F.op}">${o.queue}${F.options.some((x) => x.op !== o.op) ? ` ${t(o.op === 'dtek' ? 'opDtek' : 'opCek')}` : ''}</button>`).join('')}</div>` : '';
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
  if (F.house && names.includes(F.house)) { box.innerHTML = ''; return; } // вже вибрано, номер видно в полі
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
  const i = S.places.findIndex((x) => x.id === p.id); if (S.places[i]?.h) p.h = S.places[i].h; if (i >= 0) p.m = Math.max(p.m, S.places[i].m + 1); if (i < 0) S.places.push(p); else S.places[i] = p;
  delete S.moved[p.id]; S.active = p.id; if (i < 0) { ui.tab = 'now'; } save(); dlg.close(); toast(t('added')); render(); refresh(); autoSync();
}

/* ---------- відмітки «як було насправді» ---------- */
function markDone(err) { if (err) { toast(t(err)); return; } save(); toast(t('fSaved')); render(); autoSync(); }
function mark(act) {
  const p = ui.tab === 'stats' ? S.places.find((x) => x.id === ui.factP) ?? place() : place(); const now = Date.now(); const [k, a, b] = act.split(':'); const c = ctx(p); const open = ongoing(S.facts, p.id);
  if (k === 'new') openFact(p, null, null);
  else if (k === 'off') { if (!open) markDone(put(S.facts, make(p.id, now, null), now)); }
  else if (k === 'on' && open) { if (now - open.a < 6e4) { touch(open, { x: 1 }); markDone(); } else markDone(put(S.facts, { ...open, b: now }, now)); }
  else if (k === 'onat' && open) markDone(put(S.facts, { ...open, b: +a }, now));
  else if (k === 'skip' && c.slot) markDone(put(S.facts, make(p.id, c.slot.a, c.slot.b, 1), now));
  else if (k === 'plan') markDone(put(S.facts, make(p.id, +a, +b), now)); else if (k === 'no') markDone(put(S.facts, make(p.id, +a, +b, 1), now));
}
const G = {};
function openFact(p, f, plan) {
  const now = Date.now(); const near = plan ?? (f && planned(p, bitsOf, addDays(kyiv(f.a).date, -1), addDays(kyiv(f.a).date, 1)).find((x) => x.a < (f.b ?? now) + 36e5 && f.a < x.b + 36e5)) ?? null;
  const a = f?.a ?? plan?.a ?? now - 36e5; const b = f ? f.b : plan ? Math.min(plan.b, now) : now;
  Object.assign(G, { p, id: f?.i ?? null, n: !!f?.n, a, b: f?.n ? Math.min(f.b, now) : b, plan: near, err: '' }); drawFact(); dlg.showModal();
}
function readFact() { const q = (n) => $(`[name=${n}]`, dlg); if (!q('fa')) return; G.a = fromInput(q('fa').value); G.b = q('still').checked ? null : fromInput(q('fb').value); }
function drawFact() {
  const max = toInput(Date.now()); const val = (ms) => (Number.isFinite(ms) ? toInput(ms) : '');
  dlg.innerHTML = `<div class="form panel"><h2>${t('fTitle')}</h2><p>${esc(G.p.name)}. ${G.plan ? `${t('fPlanIs', { x: `${dateStr(kyiv(G.plan.a).date)}, ${span(G.plan.a, G.plan.b)}` })}` : ''}</p>
${G.plan ? `<div class="seg" role="group" style="margin:16px 0">${[[0, 'fWas'], [1, 'fNo']].map(([v, l]) => `<button data-gn="${v}" aria-pressed="${!!v === G.n}">${t(l)}</button>`).join('')}</div>` : '<div style="height:16px"></div>'}
${G.n ? '' : `<label class="field"><span>${t('fFrom')}</span><input type="datetime-local" name="fa" value="${val(G.a)}" max="${max}"></label><label class="field"><span>${t('fTo')}</span><input type="datetime-local" name="fb" value="${val(G.b)}" max="${max}"${G.b === null ? ' disabled' : ''}></label><label class="check"><input type="checkbox" name="still"${G.b === null ? ' checked' : ''}>${t('fStill')}</label>`}
<p role="alert" class="err">${G.err ? t(G.err) : ''}</p><div class="actions"><button class="btn" data-g="save">${t('save')}</button><button class="btn sec" data-g="close">${t('cancel')}</button>${G.id ? `<button class="btn txt" data-g="del">${t('del')}</button>` : ''}</div></div>`;
}
function saveFact() {
  readFact(); const now = Date.now(); const n = G.n && G.plan; const base = make(G.p.id, n ? G.plan.a : G.a, n ? G.plan.b : G.b, n); if (G.id) base.i = G.id;
  const err = put(S.facts, base, now); if (err) { G.err = err; drawFact(); return; }
  dlg.close(); markDone();
}
const factAct = (d) => {
  if (d.g === 'close') dlg.close(); else if (d.g === 'save') saveFact(); else if (d.g === 'del') { touch(S.facts.find((x) => x.i === G.id), { x: 1 }); dlg.close(); save(); toast(t('fDeleted')); render(); autoSync(); } else if (d.gn) { readFact(); G.n = d.gn === '1'; G.err = ''; drawFact(); }
};

/* ---------- синхронізація ---------- */
const ERR = { login: 'cLogin', denied: 'cDenied', popup: 'cPopup', net: 'cNet', file: 'cFile', again: 'cAgain', scope: 'cScope' };
let syncing = null; let again = false;
/** tapped — людина натиснула кнопку; інакше це фоновий обмін після зміни чи при запуску. */
async function autoSync(tapped, changed = !tapped) {
  if (changed) { S.dirty = true; save(); }
  if (!S.cloud) return;
  if (syncing) { again = true; return; }
  const c = S.cloud; let news = false;
  syncing = (async () => {
    try {
      const sig = () => JSON.stringify([S.places, S.facts, S.del]); const before = sig(); const r = await syncCloud(c, { places: S.places, del: S.del, facts: S.facts }, tapped);
      if (sig() === before) { news = JSON.stringify([r.places, r.facts, r.del]) !== before; Object.assign(S, r); S.dirty = false; } else again = true; // поки йшов обмін, щось відмітили
      Object.assign(c, { at: Date.now(), err: null, why: null }); if (tapped) toast(t('cDone'));
    } catch (e) { c.err = !tapped && ['net', 'again'].includes(e.code) ? (c.err === 'cAgain' ? null : c.err ?? null) : ERR[e.code] ?? 'cNet'; c.why = c.err && ['net', 'scope'].includes(e.code) && e.message !== e.code ? e.message : null; if (tapped && !(ui.tab === 'settings' && c.err === 'cScope')) toast(t(c.err)); } // довгу підказку вже видно на сторінці
    save();
  })();
  await syncing; syncing = null;
  if (S.cloud !== c) return;
  if (news) await refresh(); else if (ui.tab === 'settings' && !dlg.open) keep(); else if (tapped && ui.tab === 'now') render();
  if (again) { again = false; autoSync(false); }
}
async function connect(kind) {
  try { const c = await login(kind); if (!c) return; S.cloud = c; save(); render(); autoSync(true); } catch (e) { toast(t(ERR[e.code] ?? 'cNet')); }
}
function backup() {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([toFile(S)], { type: 'application/json' })), download: `svitlo-${kyiv().date}.json` }); const file = new File([toFile(S)], a.download, { type: 'application/json' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) navigator.share({ files: [file] }).catch(() => {}); else a.click();
}
async function restoreFile(file) {
  const d = file && fromFile(await file.text()); if (!d) { toast(t('cBadFile')); return; }
  Object.assign(S, restore(S, d)); save(); toast(t('cRestored')); await refresh(); autoSync();
}
function importLink(text) {
  const d = unpackLink(text); if (!d?.places.length) return false;
  const before = S.places.length; const m = mergePlaces({ places: S.places, del: {} }, { places: d.places, del: {} });
  S.places = m.places; for (const p of d.places) delete S.del[p.id]; save(); toast(t('imported', { n: S.places.length - before })); return true;
}
async function checkMoves() { // раз на добу звіряє збережені адреси з довідником
  const today = kyiv().date; if (S.movedAt === today) return;
  for (const p of S.places) { const r = await recheck(p).catch(() => null); if (r) S.moved[p.id] = r; else delete S.moved[p.id]; }
  S.movedAt = today; save(); if (Object.keys(S.moved).length && ui.tab === 'now') render();
}

/* ---------- події ---------- */
async function keep(sel) { const y = scrollY; await render(); scrollTo(0, y); if (sel) $(sel)?.focus({ preventScroll: true }); }
let toastT;
function toast(s) { const el = $('#toast'); el.textContent = s; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 3200); }
const copy = async (s) => { try { await navigator.clipboard.writeText(s); toast(t('copied')); } catch { prompt(t('copyLink'), s); } };
const ACT = {
  add: () => openForm(), refresh: () => refresh(true), copylink: () => copy(packLink(S.places)), sync: () => autoSync(true),
  read: () => { S.read = D[place().op].attention; save(); render(); },
  colreset: () => { S.colors = null; save(); applyColors(null); keep('[name=lit]'); },
  syncoff: () => { logout(S.cloud); S.cloud = null; save(); render(); }, backup, allrows: () => { ui.allRows = true; if (S.statMode === 'fact') { const y = scrollY; render(); scrollTo(0, y); } else redrawTable(); },
  factcsv: () => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([factCsv(factScreen())], { type: 'text/csv' })), download: 'svitlo-fact.csv' }); a.click(); },
  install: async () => { await ui.installer.prompt(); ui.installer = null; render(); },
  shareday: async () => { const p = place(); const c = ctx(p); if (await shareDay({ bits: c.bits(c.today), date: c.today, title: t('today'), queue: p.queue }) === 'saved') toast(t('saved')); },
  sharestats: async () => { const s = statTarget(); const me = compute(D[s.op].history, s.queue, OPS[s.op].queues, kyiv().date, S.period === 'all' ? '30' : S.period).me; if (me.rows.length && await shareStats({ me, queue: statTarget().queue }) === 'saved') toast(t('saved')); },
  csv: () => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv(statRows().rows)], { type: 'text/csv' })), download: `svitlo-${statTarget().queue}.csv` }); a.click(); },
};
function redrawTable() { const h = $('#tbl h2'); $('#tbl').innerHTML = h.outerHTML + table(statRows().rows, ui.sort, ui.allRows); }
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b || b.closest('dialog')) return; const d = b.dataset;
  if (d.act) ACT[d.act]();
  else if (d.cloud) connect(d.cloud);
  else if (d.fact) mark(d.fact);
  else if (d.fedit) { const f = S.facts.find((x) => x.i === d.fedit); openFact(S.places.find((x) => x.id === f.p), f, null); }
  else if (d.fnew) { const [a, b] = d.fnew.split(':').map(Number); openFact(ui.tab === 'stats' ? S.places.find((x) => x.id === ui.factP) ?? place() : place(), null, { a, b }); }
  else if (d.smode) { S.statMode = d.smode; ui.allRows = false; save(); render(); }
  else if (d.tab) { ui.tab = d.tab; main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter'); setTimeout(() => main.classList.remove('enter'), 1400); history.replaceState(null, '', d.tab === 'now' ? location.pathname : `#${d.tab}`); scrollTo(0, 0); render(); if (d.tab === 'stats' && !D[statTarget().op]) refresh(); }
  else if (d.place) { S.active = d.place; ui.tab = 'now'; ui.statSel = null; history.replaceState(null, '', location.pathname); save(); render(); }
  else if (d.view) { ui.view = d.view; const x = scrollX; const y = scrollY; render(); scrollTo(x, y); $(`[data-view=${d.view}]`).focus({ preventScroll: true }); }
  else if (d.period) { S.period = d.period; ui.allRows = false; save(); render(); }
  else if (d.sort) { ui.sort = { key: d.sort, dir: ui.sort.key === d.sort ? -ui.sort.dir : -1 }; redrawTable(); $(`[data-sort=${d.sort}]`).focus(); }
  else if (d.set) { const [k, v] = d.set.split(':'); S[k] = v; if (k === 'lang') setLang(v); else ui.preview = null; save(); keep(`[data-set="${d.set}"]`); }
  else if (d.pair) { const [lit, dark] = d.pair.split(':'); S.colors = { lit, dark }; save(); keep(`[data-pair="${d.pair}"]`); }
  else if (d.th) { const [k, v] = d.th.split(':'); S[k] = v; ui.preview = k === 'dark' ? 'night' : 'day'; save(); keep(`[data-th="${d.th}"]`); }
  else if (d.edit) openForm(S.places.find((p) => p.id === d.edit));
  else if (d.del) { const p = S.places.find((x) => x.id === d.del); const mine = live(S.facts, p.id); if (confirm(mine.length ? t('delQF', { n: p.name, k: mine.length }) : t('delQ', { n: p.name }))) { mine.forEach((f) => touch(f, { x: 1 })); S.places = S.places.filter((x) => x !== p); S.del[p.id] = Math.max(Date.now(), p.m); if (S.active === p.id) S.active = null; save(); render(); toast(t('deleted')); autoSync(); } }
  else if (d.seen) { const [k, day] = d.seen.split('|'); const m = /^(\w+)-(.+)$/.exec(k); S.seen[d.seen] = D[m[1]].days[day][m[2]]; save(); render(); }
  else if (d.move) { const p = S.places.find((x) => x.id === d.move); p.h = [...(p.h ?? []), { d: kyiv().date, op: p.op, queue: p.queue }]; Object.assign(p, S.moved[p.id], { m: Math.max(Date.now(), p.m + 1) }); delete S.moved[p.id]; save(); refresh(); autoSync(); }
});
dlg.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset; ev.preventDefault();
  if (d.g || d.gn) factAct(d);
  else if (d.f === 'close') dlg.close(); else if (d.f === 'save') saveForm();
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
dlg.addEventListener('change', (ev) => { if (ev.target.name === 'still') { const q = $('[name=fb]', dlg); q.disabled = ev.target.checked; if (!q.value) q.value = toInput(Date.now()); } if (ev.target.name === 'city') { F.city = ev.target.value; $('[name=street]', dlg).value = ''; suggest(''); } });
dlg.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || ev.target.tagName !== 'INPUT') return; ev.preventDefault();
  if (ev.target.name === 'fa' || ev.target.name === 'fb') saveFact(); else if (ev.target.name === 'street') $('#streets button', dlg)?.click(); else if (ev.target.name === 'house') $('#hchips button', dlg)?.click(); else if (F.queue) saveForm();
});
document.addEventListener('change', (ev) => { if (ev.target.type === 'color') { save(); keep(`[name=${ev.target.name}]`); }
  if (ev.target.id === 'restore') { restoreFile(ev.target.files[0]); ev.target.value = ''; }
  if (ev.target.id === 'factp') { ui.factP = ev.target.value; ui.allRows = false; render(); } if (ev.target.id === 'statvs') { ui.vs = ev.target.value; const y = scrollY; render(); scrollTo(0, y); $('#statvs').focus({ preventScroll: true }); }
  if (ev.target.id === 'statq') { ui.statSel = ev.target.value; ui.allRows = false; if (D[statTarget().op]?.history) render(); else refresh(); } });
// поки відкрита палітра, фарбуємо наживо, а сторінку не перемальовуємо
document.addEventListener('input', (ev) => {
  if (ev.target.type !== 'color') return;
  S.colors = { ...(S.colors ?? themeColors()), [ev.target.name]: ev.target.value.toLowerCase() }; applyColors(S.colors);
  $('#colwarn').textContent = far(S.colors.lit, S.colors.dark) < 0.18 ? t('colClose') : '';
});
document.addEventListener('submit', (ev) => {
  const f = ev.target; ev.preventDefault();
  if (f.dataset.form === 'import') { if (importLink(f.link.value)) { render(); refresh(); autoSync(); } else toast(t('badLink')); }
});
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ui.installer = e; if (ui.tab === 'settings') keep(); });
addEventListener('hashchange', () => { if (importLink(location.hash)) { history.replaceState(null, '', location.pathname); ui.tab = 'now'; refresh(); autoSync(); } });
let lastW = innerWidth; addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; if (ui.tab === 'stats') render(); else edges(); } });
addEventListener('scroll', (ev) => { if (ev.target.classList?.contains('seg')) edges(); }, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); autoSync(false, false); } });
setInterval(() => { if (!document.hidden && ui.tab === 'now' && !dlg.open && place()) { const y = scrollY; render(); scrollTo(0, y); } }, 30000);
setInterval(() => { if (!document.hidden) { refresh(); autoSync(false, false); } }, 300000);
bindTips(document.body, $('#tip')); document.fonts?.ready.then(edges);

if (importLink(location.hash)) history.replaceState(null, '', location.pathname);
render();
finishLogin().then((c) => { if (c) { S.cloud = c; ui.tab = 'settings'; save(); render(); } return !!c; }).catch((e) => { ui.tab = 'settings'; render(); toast(t(ERR[e.code] ?? 'cNet')); return false; })
  .then((fresh) => refresh().then(() => { checkMoves(); autoSync(fresh, false); }));
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
export { S, kyivMs };
