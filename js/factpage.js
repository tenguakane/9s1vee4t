// Малює «Графік і факт»: блок на головному екрані та сторінку порівняння.
import { addDays, hhmm, kyiv, kyivMs, weekday } from './core.js';
import { ON_TIME, compare, summary } from './facts.js';
import { dateStr, dur, num, t, wd } from './i18n.js';
import { barPath, frame, xticks } from './stats.js';
import { esc, hatchDef, litBand } from './views.js';

const tm = (ms) => hhmm(kyiv(ms).min);
export function span(a, b) {
  const x = kyiv(a); const y = b == null ? null : kyiv(b);
  return `${hhmm(x.min)}–${y ? hhmm(y.min === 0 && y.date > x.date ? 1440 : y.min) : t('fNowEnd')}`;
}
/** «на 7 мин позже», «вовремя» */
export function shift(min) {
  const m = Math.round(min); if (Math.abs(m) < ON_TIME) return t('fOnTime');
  return t(m > 0 ? 'fLater' : 'fEarlier', { x: dur(Math.abs(m)) });
}

/** Блок під статусом. c: контекст, marks: відмітки місця, slot: відрізок графіка без світла зараз, st: стан, last: останнє невідмічене. */
export function factBox({ marks, slot, st, last, lastPlanEnd, today }) {
  const open = marks.find((f) => !f.n && f.b == null); const day = (ms) => (kyiv(ms).date === today ? '' : `${dateStr(kyiv(ms).date, { day: 'numeric', month: 'short' })} `);
  const btn = (act, label, main) => `<button class="btn${main ? '' : ' sec'}" data-fact="${act}">${label}</button>`; const fix = (f) => `<button class="btn txt" data-fedit="${f.i}">${t('fFix')}</button>`;
  const row = (label, buttons, about = '') => `<div class="ask" role="group"${about ? ` aria-label="${esc(about)}"` : ''}><p>${label}</p><div class="actions">${buttons}</div></div>`;
  let now;
  if (open) now = row(t('fSince', { t: `${day(open.a)}${tm(open.a)}` }), btn('on', t('fTurnedOn'), 1) + (!slot && lastPlanEnd > open.a ? btn(`onat:${lastPlanEnd}`, t('fTurnedOnAt', { t: tm(lastPlanEnd) })) : '') + fix(open));
  else if (slot && st === '0') {
    const f = [...marks].reverse().find((x) => x.a < slot.b && (x.b ?? 0) > slot.a);
    now = row(f.n ? t('fSkipped') : t('fBackAt', { t: tm(f.b) }), btn('off', t('fTurnedOff')) + fix(f));
  } else now = row(t('fNow'), btn('off', t('fTurnedOff')) + (slot ? btn('skip', t('fIsOn')) : ''));
  const past = last && !open ? row(`${day(last.a)}<span>${span(last.a, last.b)}</span>`, btn(`plan:${last.a}:${last.b}`, t('fAsPlan')) + btn(`no:${last.a}:${last.b}`, t('fNo')), t('fHow', { x: `${day(last.a)}${span(last.a, last.b)}` })) : '';
  const other = open ? '' : `<button class="btn txt" ${past ? `data-fnew="${last.a}:${last.b}"` : 'data-fact="new"'}>${t('fOther')}</button>`;
  return `<section class="fact"><div class="fhead"><h2>${t('fReally')}</h2>${other}</div>${now}${past}</section>`;
}

/* ---------- сторінка порівняння ---------- */
function strips(events, days, from, now) {
  const rows = []; const today = kyiv(now).date;
  for (let d = today; d >= from && rows.length < 14; d = addDays(d, -1)) {
    const a = kyivMs(d, 0); const z = kyivMs(addDays(d, 1), 0); const hit = (x) => x.a < z && (x.b ?? now) > a;
    const ev = events.filter((e) => (e.plan && hit(e.plan)) || e.facts.some(hit)); if (!ev.some((e) => ['both', 'skip', 'extra'].includes(e.kind))) continue;
    const seg = (x, cls, tip) => { const l = Math.max(a, x.a); const r = Math.min(z, x.b ?? now); return `<i class="${cls}" data-tip="${esc(tip)}" style="left:${((l - a) / (z - a)) * 100}%;width:${((r - l) / (z - a)) * 100}%"></i>`; };
    const cut = (list) => litBand(list.map((x) => [Math.max(a, x.a), Math.min(z, x.b ?? now)]).filter(([l, r]) => r > l).map((x) => x.map((v) => ((v - a) / (z - a)) * 100)));
    const real = ev.flatMap((e) => (e.kind === 'todo' || e.kind === 'now' ? [e.plan] : e.kind === 'skip' ? [] : e.facts.filter(hit)));
    const plan = days(d).filter(hit).map((x) => seg(x, '', `<b>${t('fPlan')}, ${span(x.a, x.b)}</b><br>${dur((x.b - x.a) / 6e4)}`)).join('');
    const fact = ev.map((e) => (e.kind === 'todo' || e.kind === 'now' ? seg(e.plan, 'q', t('fTodo')) : e.kind === 'skip' ? '' : e.facts.filter(hit).map((f) => seg(f, e.kind === 'extra' ? 'e' : '', `<b>${t('fFact')}, ${span(f.a, f.b)}</b><br>${dur(((f.b ?? now) - f.a) / 6e4)}${e.kind === 'extra' ? `, ${t('fExtra')}` : ''}`)).join(''))).join('');
    rows.push(`<div class="lab">${d === today ? t('today') : `${wd(weekday(d))} ${+d.slice(8)}`}</div><div class="pair"><div class="strip" role="img" aria-label="${t('fPlan')}">${cut(days(d).filter(hit))}${plan}</div><div class="strip real" role="img" aria-label="${t('fFact')}">${cut(real)}${fact}</div></div>`);
  }
  return rows.length ? `<div class="rows cmp"><span></span><div class="axis" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>${rows.join('')}</div>` : '';
}
function shifts(events, W) {
  const rows = events.filter((e) => e.kind === 'both').reverse().slice(-40); if (rows.length < 2) return '';
  const top = Math.max(...rows.flatMap((e) => [Math.abs(e.start), Math.abs(e.end ?? 0)])); const m = [10, 20, 30, 60, 90, 120, 180, 240, 360, 480, 720].find((x) => x >= top) ?? Math.ceil(top / 120) * 120;
  const f = frame(rows.length, W, 220, m, -m, m / 2); const w = Math.min(22, Math.max(2, (f.bw - 6) / 2)); const clamp = (v) => f.y(v);
  const bars = rows.map((e, i) => { const mid = f.x(i) + f.bw / 2; return `${e.start ? `<path class="b" style="--i:${i}" fill="url(#gA)" d="${barPath(mid - w - 1, w, f.y(0), clamp(e.start))}"/>` : ''}${e.end ? `<path class="b" style="--i:${i}" fill="var(--gain)" d="${barPath(mid + 1, w, f.y(0), clamp(e.end))}"/>` : ''}<rect class="hit" x="${f.x(i)}" y="26" width="${f.bw}" height="168" rx="6" data-tip="${esc(`<b>${dateStr(kyiv(e.plan.a).date)}, ${span(e.plan.a, e.plan.b)}</b><br>${t('fLgStart')}: ${shift(e.start)}${e.end == null ? '' : `<br>${t('fLgEnd')}: ${shift(e.end)}`}`)}"/>`; }).join('');
  return `<section><h2>${t('fShiftH')}</h2><p class="mute">${t('fShiftSub')}</p><div class="legend"><span><i class="k-off"></i>${t('fLgStart')}</span><span><i style="background:var(--gain)"></i>${t('fLgEnd')}</span></div><div class="chart"><svg viewBox="0 0 ${W} 220" role="img" aria-label="${t('fShiftH')}"><defs>${hatchDef('gA', 6)}</defs>${f.grid}<path d="M${f.L} ${f.y(0)}H${W}" stroke="var(--mute)" stroke-width="1.5"/>${bars}${xticks(rows.map((e) => kyiv(e.plan.a).date), f)}</svg></div></section>`;
}
export function modeSwitch(mode, fact = true) {
  return `<div class="seg" role="group">${[['plan', 'mPlan'], ['others', 'mOthers'], ...(fact ? [['fact', 'mFact']] : [])].map(([k, l]) => `<button data-smode="${k}" aria-pressed="${k === mode}">${t(l)}</button>`).join('')}</div>`;
}
export const LIMIT = 12;
export function factPage({ places, p, plan, marks, from, now, period, all, width }) {
  const events = compare(plan, marks, now); const s = summary(events); const W = Math.max(280, Math.min(1160, width - 40));
  const bar = `<div class="bar">${modeSwitch('fact')}<div class="scope"><select id="factp" aria-label="${t('places')}">${places.map((x) => `<option value="${x.id}"${x.id === p.id ? ' selected' : ''}>${esc(x.name)}, ${x.queue}</option>`).join('')}</select>
<div class="seg" role="group" aria-label="${t('period')}">${[['7', 'per7'], ['30', 'per30'], ['all', 'perAll']].map(([v, l]) => `<button data-period="${v}" aria-pressed="${v === period}">${t(l)}</button>`).join('')}</div></div></div>`;
  const kpi = (v, l) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  const has = s.marked + s.extra > 0;
  const lead = has ? `<div class="lead">${kpi(s.marked ? t('kCleanV', { n: s.happened, m: s.marked }) : '0', t('fKHappened'))}${kpi(s.start == null ? '–' : Math.abs(s.start) < ON_TIME ? t('fOnTime') : dur(Math.abs(s.start)), s.start == null || Math.abs(s.start) < ON_TIME ? t('fKStart') : t(s.start > 0 ? 'fKStartL' : 'fKStartE'))}${kpi(s.end == null ? '–' : Math.abs(s.end) < ON_TIME ? t('fOnTime') : dur(Math.abs(s.end)), s.end == null || Math.abs(s.end) < ON_TIME ? t('fKEnd') : t(s.end > 0 ? 'fKEndL' : 'fKEndE'))}${kpi(s.extra, `${t('fKExtra')}${s.extra ? `, ${dur(s.extraMin)}` : ''}`)}</div>
<p class="sumline">${t('fSum', { a: dur(s.planMin), b: dur(s.factMin) })} ${s.happened ? t('fExact', { n: s.exact, m: s.happened }) : ''}</p>` : `<div class="empty"><h2>${t('fEmptyH')}</h2><p>${t('fEmpty')}</p></div>`;
  const st = has ? strips(events, () => plan, from, now) : '';
  const shown = all ? events : events.slice(0, LIMIT);
  const row = (e) => {
    const d = kyiv(e.a).date; const real = e.kind === 'todo' ? `<span class="we">${t('fTodo')}</span>` : e.kind === 'now' ? `<span class="we">${t('fGoing')}</span>` : e.kind === 'skip' ? t('fNo') : e.facts.map((f) => span(f.a, f.b)).join(', ');
    const act = e.kind === 'todo' || e.kind === 'now' ? `<button class="btn sec slim" data-fnew="${e.plan.a}:${e.plan.b}">${t('fMark')}</button>` : e.facts.map((f) => `<button class="btn txt slim" data-fedit="${f.i}">${t('edit')}</button>`).join(' ');
    return `<tr><td>${dateStr(d)} <span class="we">${wd(weekday(d))}</span></td><td data-l="${t('fPlan')}">${e.plan ? span(e.plan.a, e.plan.b) : `<span class="we">${t('fExtra')}</span>`}</td><td data-l="${t('fFact')}">${real}</td><td data-l="${t('fLgStart')}">${e.start == null ? '' : shift(e.start)}</td><td data-l="${t('fLgEnd')}">${e.end == null ? '' : shift(e.end)}</td><td class="act">${act}</td></tr>`;
  };
  return { events, html: `<div class="page panel">${bar}${lead}
${st ? `<section><h2>${t('fDays')}</h2><p class="mute">${t('fDaysSub')}</p><div class="chart">${st}</div><div class="legend"><span><i class="k-off"></i>${t('lgOff')}</span><span><i class="k-extra"></i>${t('fExtra')}</span><span><i class="k-q"></i>${t('fTodo')}</span></div></section>` : ''}
${shifts(events, W)}
<section id="flist"><div class="bar"><h2>${t('fList')}</h2><button class="btn" data-fact="new">${t('fAdd')}</button></div><p class="mute">${s.todo ? t('fTodoN', { n: s.todo }) : ''}</p><div class="tw"><table class="left"><thead><tr>${['thDate', 'fPlan', 'fFact', 'fLgStart', 'fLgEnd'].map((k) => `<th scope="col">${t(k)}</th>`).join('')}<th></th></tr></thead><tbody>${shown.map(row).join('')}</tbody></table></div>
<div class="actions" style="margin-top:16px">${!all && events.length > LIMIT ? `<button class="btn sec" data-act="allrows">${t('more')} (${events.length})</button>` : ''}${has ? `<button class="btn txt" data-act="factcsv">${t('csv')}</button>` : ''}</div></section>
<p class="mute small">${t('fNote')}</p></div>` };
}
export function factCsv(events) {
  const f = (ms) => (ms == null ? '' : `${kyiv(ms).date} ${tm(ms)}`); const h = [t('fPlan'), '', t('fFact'), '', `${t('fLgStart')}, ${t('minute')}`, `${t('fLgEnd')}, ${t('minute')}`, ''];
  const rows = events.filter((e) => ['both', 'skip', 'extra'].includes(e.kind)).flatMap((e) => (e.kind === 'skip' ? [[f(e.plan.a), f(e.plan.b), '', '', '', '', t('fNo')]] : e.facts.map((x, i) => [e.plan ? f(e.plan.a) : '', e.plan ? f(e.plan.b) : '', f(x.a), f(x.b), i ? '' : e.start ?? '', i ? '' : e.end ?? '', e.kind === 'extra' ? t('fExtra') : ''])));
  return `\ufeff${[h, ...rows].map((r) => r.join(';')).join('\r\n')}`;
}
export { num };
