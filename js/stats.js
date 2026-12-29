// Сторінка статистики однієї черги.
import { stats, unpack, hoursOff, hhmm, weekday, addDays } from './core.js';
import { dateStr, dur, num, plural, t, wd } from './i18n.js';
import { esc } from './views.js';

const short = (d) => dateStr(d, { day: 'numeric', month: 'short' });
const hrs = (h) => dur(h * 60);

export function rangeDates(history, today, period) {
  const all = Object.keys(history.days).filter((d) => d <= today).sort();
  return period === 'all' ? all : all.filter((d) => d > addDays(today, -Number(period)));
}
export function compute(history, queue, queues, today, period) {
  const dates = rangeDates(history, today, period);
  const me = stats(history, queue, dates);
  const avgByDay = Object.fromEntries(dates.map((d) => {
    const v = queues.map((q) => history.days[d].q[q]).filter(Boolean).map((h) => hoursOff(unpack(h)));
    return [d, v.reduce((a, b) => a + b, 0) / (v.length || 1)];
  }));
  const rank = queues.map((q) => {
    const v = dates.map((d) => history.days[d].q[q]).filter(Boolean).map((h) => hoursOff(unpack(h)));
    return { q, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0 };
  }).sort((a, b) => b.avg - a.avg);
  return { dates, me, avgByDay, rank };
}

/* Градієнт прив'язано до шкали, а не до стовпчика: колір повторює висоту. */
export const heatDefs = (id, y0, y1) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${y0}" y2="${y1}"><stop offset="0" style="stop-color:var(--g1)"/><stop offset=".55" style="stop-color:var(--g2)"/><stop offset="1" style="stop-color:var(--g3)"/></linearGradient>`;
export const lightDefs = (id, y0, y1) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${y0}" y2="${y1}"><stop offset="0" style="stop-color:var(--gain)"/><stop offset="1" style="stop-color:var(--lit)"/></linearGradient>`;
/** Плавна лінія через точки без «викидів» за їхні межі. */
export function smooth(p) {
  if (p.length < 3) return p.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const d = p.slice(1).map(([x, y], i) => (y - p[i][1]) / (x - p[i][0])); const m = p.map((_, i) => (i === 0 ? d[0] : i === p.length - 1 ? d[i - 1] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return p.slice(1).reduce((s, [x, y], i) => { const h = (x - p[i][0]) / 3; return `${s}C${(p[i][0] + h).toFixed(1)} ${(p[i][1] + m[i] * h).toFixed(1)} ${(x - h).toFixed(1)} ${(y - m[i + 1] * h).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; }, `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`);
}

/* стовпчики зі шкалою: одна вісь, підказка на весь стовпець дня */
export function frame(n, W, H, max, min, step, unit) {
  const L = 34; const B = 26; const y = (v) => 26 + ((max - v) / (max - min)) * (H - B - 26); const bw = (W - L) / n;
  let grid = '';
  for (let v = min; v <= max + 1e-9; v += step) grid += `<path class="grid" d="M${L} ${y(v)}H${W}"/><text x="${L - 8}" y="${y(v) + 5}" text-anchor="end">${v > 0 && min < 0 ? '+' : ''}${num(v)}</text>`;
  return { L, y, bw, grid, W, H, unit, x: (i) => L + i * bw };
}
const every = (n, W) => Math.max(1, Math.ceil(n / Math.floor(W / 68)));
export const xticks = (dates, f) => xlabels(dates.map((date) => ({ date })), f);
function xlabels(rows, f) {
  const k = every(rows.length, f.W - f.L);
  return rows.map((r, i) => ((rows.length - 1 - i) % k ? '' : `<text x="${i === rows.length - 1 && f.bw < 50 ? f.W : f.x(i) + f.bw / 2}" y="${f.H - 4}" text-anchor="${i === rows.length - 1 && f.bw < 50 ? 'end' : 'middle'}">${rows.length <= 8 ? `${wd(weekday(r.date))} ${+r.date.slice(8)}` : short(r.date).replace('.', '')}</text>`)).join('');
}
export const barPath = (x, w, y0, y1) => { // заокруглений лише «живий» кінець
  const h = Math.abs(y0 - y1); const r = Math.min(7, w / 2, h); const s = y1 < y0 ? 1 : -1;
  return `M${x} ${y0}V${y1 + s * r}Q${x} ${y1} ${x + r} ${y1}H${x + w - r}Q${x + w} ${y1} ${x + w} ${y1 + s * r}V${y0}Z`;
};

function daily(c, W) {
  const rows = c.me.rows; const max = Math.max(8, Math.ceil(Math.max(...rows.map((r) => r.hours), ...Object.values(c.avgByDay)) / 4) * 4);
  const f = frame(rows.length, W, 260, max, 0, max > 16 ? 6 : 4);
  const gap = f.bw > 8 ? Math.max(2, f.bw * 0.22) : 1; const w = Math.min(44, f.bw - gap);
  const top = rows.reduce((a, r) => (r.hours > a.hours ? r : a), rows[0]);
  const bars = rows.map((r, i) => (r.hours ? `<path class="b" style="--i:${i}" fill="url(#gDay)" d="${barPath(f.x(i) + (f.bw - w) / 2, w, f.y(0), f.y(r.hours))}"/>` : `<circle class="clean" cx="${f.x(i) + f.bw / 2}" cy="${f.y(0) - 7}" r="${Math.min(5, f.bw / 2.6)}"/>`)).join('');
  const path = smooth(rows.map((r, i) => [f.x(i) + f.bw / 2, f.y(c.avgByDay[r.date])]));
  const line = `<path class="halo" d="${path}"/><path class="avg" d="${path}"/>`;
  const ti = rows.indexOf(top); const peak = top.hours ? `<text class="peak" x="${Math.min(W - 4, Math.max(f.L + 20, f.x(ti) + f.bw / 2))}" y="${f.y(top.hours) - 8}" text-anchor="${ti === rows.length - 1 ? 'end' : 'middle'}">${num(top.hours)} ${t('hour')}</text>` : '';
  const hits = rows.map((r, i) => `<rect class="hit" x="${f.x(i)}" y="26" width="${f.bw}" height="${f.H - 52}" rx="6" data-tip="${esc(`<b>${wd(weekday(r.date))}, ${dateStr(r.date)}</b><br>${r.hours ? hrs(r.hours) : t('noOff')}<br>${t('lgAvg')}: ${num(c.avgByDay[r.date])} ${t('hour')}`)}"/>`).join('');
  return `<svg viewBox="0 0 ${W} 260" role="img" aria-label="${t('hDaily')}"><defs>${heatDefs('gDay', f.y(0), f.y(max))}</defs>${f.grid}${bars}${line}${peak}${hits}${xlabels(rows, f)}</svg>`;
}
function plan(c, W) {
  const rows = c.me.rows.filter((r) => r.delta != null); if (!rows.some((r) => r.delta)) return null;
  const m = Math.max(2, Math.ceil(Math.max(...rows.map((r) => Math.abs(r.delta))) / 2) * 2);
  const f = frame(rows.length, W, 220, m, -m, m > 6 ? m / 2 : 2); const w = Math.min(44, f.bw - (f.bw > 8 ? Math.max(2, f.bw * 0.22) : 1));
  const bars = rows.map((r, i) => (r.delta ? `<path class="b" style="--i:${i}" fill="url(#${r.delta > 0 ? 'gPlus' : 'gMinus'})" d="${barPath(f.x(i) + (f.bw - w) / 2, w, f.y(0), f.y(r.delta))}"/>` : '')).join('');
  const hits = rows.map((r, i) => `<rect class="hit" x="${f.x(i)}" y="26" width="${f.bw}" height="${f.H - 52}" rx="6" data-tip="${esc(`<b>${dateStr(r.date)}</b><br>${r.delta > 0 ? '+' : r.delta < 0 ? '−' : ''}${hrs(Math.abs(r.delta))}<br>${t('thVer')}: ${r.u}`)}"/>`).join('');
  return `<svg viewBox="0 0 ${W} 220" role="img" aria-label="${t('hPlan')}"><defs>${heatDefs('gPlus', f.y(0), f.y(m))}${lightDefs('gMinus', f.y(0), f.y(-m))}</defs>${f.grid}<path d="M${f.L} ${f.y(0)}H${W}" stroke="var(--mute)" stroke-width="1.5"/>${bars}${hits}${xlabels(rows, f)}</svg>`;
}

const COLS = [['date', 'thDate'], ['hours', 'thHours'], ['count', 'thCount'], ['longest', 'thLong'], ['u', 'thVer'], ['delta', 'thDelta']];
export function table(rows, sort, all) {
  const s = [...rows].sort((a, b) => ((a[sort.key] ?? -99) < (b[sort.key] ?? -99) ? -1 : (a[sort.key] ?? -99) > (b[sort.key] ?? -99) ? 1 : a.date < b.date ? -1 : 1) * sort.dir);
  const shown = all ? s : s.slice(0, 10);
  return `<div class="tw"><table><thead><tr>${COLS.map(([k, l]) => `<th scope="col"${sort.key === k ? ` aria-sort="${sort.dir > 0 ? 'ascending' : 'descending'}"` : ''}><button data-sort="${k}">${t(l)}</button></th>`).join('')}</tr></thead>
<tbody>${shown.map((r) => `<tr><td>${dateStr(r.date)} <span class="we">${wd(weekday(r.date))}</span></td><td>${r.hours ? hrs(r.hours) : '0'}</td><td>${r.count}</td><td>${r.longest ? hrs(r.longest) : '0'}</td><td>${r.u ?? ''}</td><td>${r.delta == null ? '' : r.delta === 0 ? '0' : `${r.delta > 0 ? '+' : '−'}${hrs(Math.abs(r.delta))}`}</td></tr>`).join('')}</tbody></table></div>
<div class="actions" style="margin-top:16px">${!all && rows.length > 10 ? `<button class="btn sec" data-act="allrows">${t('more')} (${rows.length})</button>` : ''}<button class="btn txt" data-act="csv">${t('csv')}</button></div>`;
}
export function csv(rows) {
  const head = COLS.map(([, l]) => t(l)); head.splice(1, 0, t('lgOff'));
  const body = rows.map((r) => [r.date, `"${stripIntervals(r.bits)}"`, r.hours, r.count, r.longest, r.u ?? '', r.delta ?? ''].map((v) => String(v).replace(/^(-?\d+)\.(\d+)$/, '$1,$2')).join(';'));
  return `\ufeff${[head.join(';'), ...body].join('\r\n')}`;
}
const stripIntervals = (b) => { const o = []; let a = -1; for (let i = 0; i <= 48; i += 1) { if (b[i] === '1') { if (a < 0) a = i; } else if (a >= 0) { o.push(`${hhmm(a * 30)}-${hhmm(i * 30)}`); a = -1; } } return o.join(' '); };

export function statsPage({ head = '', history, place, options, sel, queues, op, queue, today, period, sort, allRows, width }) {
  const bar = `<div class="bar">${head}<select id="statq" aria-label="${t('thDate')}">${options.map((o) => `<option value="${o.v}"${o.v === sel ? ' selected' : ''}>${esc(o.l)}</option>`).join('')}</select>
<div class="seg" role="group" aria-label="${t('period')}">${[['7', 'per7'], ['30', 'per30'], ['all', 'perAll']].map(([v, l]) => `<button data-period="${v}" aria-pressed="${v === period}">${t(l)}</button>`).join('')}</div>
<button class="btn" data-act="sharestats">${t('shareStats')}</button></div>`;
  const c = compute(history, queue, queues, today, period); const m = c.me; const n = m.rows.length;
  if (!n) return `<div class="page panel">${bar}<p>${t('noHist')}</p></div>`;
  const W = Math.max(280, Math.min(1160, width - 40)); const half = width > 820 ? (W - 56) / 2 : W;
  let top = { v: -1 };
  m.heat.forEach((r, w) => r.forEach((v, h) => { if (v != null && v > top.v) top = { v, w, h }; }));
  const hourAvg = Array.from({ length: 24 }, (_, h) => { const v = m.heat.map((r) => r[h]).filter((x) => x != null); return v.reduce((a, b) => a + b, 0) / (v.length || 1); }); const wm = Math.max(0.1, ...hourAvg);
  const pts = hourAvg.map((v, h) => [h * 10 + 5, 56 - (v / wm) * 46]); const curve = smooth([[0, pts[0][1]], ...pts, [240, pts[23][1]]]);
  const wave = `<div class="wave"><span></span><svg viewBox="0 0 240 58" preserveAspectRatio="none" role="img" aria-label="${t('waveSub')}"><defs>${heatDefs('gWave', 56, 10)}<linearGradient id="gFade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".62"/><stop offset="1" stop-color="#fff" stop-opacity=".06"/></linearGradient><mask id="mWave"><rect width="240" height="58" fill="url(#gFade)"/></mask></defs><path d="${curve}V58H0Z" fill="url(#gWave)" mask="url(#mWave)"/><path d="${curve}" fill="none" stroke="url(#gWave)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>${hourAvg.map((v, h) => `<rect class="hit" x="${h * 10}" y="0" width="10" height="58" data-tip="${esc(`<b>${h}:00–${h + 1}:00</b><br>${num(v * 100, 0)} %`)}"/>`).join('')}</svg></div>`;
  const heat = `${wave}<div class="heat"><span></span>${Array.from({ length: 24 }, (_, h) => `<span class="hh num">${h % 3 ? '' : h}</span>`).join('')}${m.heat.map((r, w) => `<span>${wd(w)}</span>${r.map((v, h) => `<i${w === top.w && h === top.h && top.v > 0 ? ' class="max"' : ''} style="--v:${(v ?? 0).toFixed(2)}" data-tip="${esc(`<b>${wd(w)}, ${h}:00–${h + 1}:00</b><br>${v == null ? '' : `${num(v * 100, 0)} %`}`)}"></i>`).join('')}`).join('')}</div>
<div class="ramp num">0 %<i></i>100 %</div>`;
  const maxR = c.rank[0].avg || 1; const pos = c.rank.findIndex((r) => r.q === queue) + 1;
  const rank = `<div class="rank num">${c.rank.map((r) => `<span class="${r.q === queue ? 'me' : ''}">${r.q}</span><span class="r ${r.q === queue ? 'me' : ''}" data-tip="${esc(`<b>${t('queue', { q: r.q })}</b><br>${num(r.avg)} ${t('hour')}`)}"><i style="--w:${Math.max(0.02, r.avg / maxR).toFixed(3)}"></i></span><span class="${r.q === queue ? 'me' : ''}">${num(r.avg)}</span>`).join('')}</div>`;
  const p = plan(c, W); const pr = m.rows.filter((r) => r.delta != null); const revised = pr.filter((r) => r.revised).length;
  const plus = pr.reduce((a, r) => a + Math.max(0, r.delta), 0); const minus = pr.reduce((a, r) => a + Math.max(0, -r.delta), 0);
  return `<div class="page panel">${bar}
<div class="lead"><div class="kpi"><b>${num(m.total)} ${t('hour')}</b><span>${t('kTotal')}, ${t('kTotalSub', { a: short(m.rows[0].date), b: short(m.rows[n - 1].date), p: num((m.total / (n * 24)) * 100, 0) })}</span></div>
<div class="kpi"><b>${num(m.avg)} ${t('hour')}</b><span>${t('kAvg')}</span></div>
<div class="kpi"><b>${num(m.longest)} ${t('hour')}</b><span>${t('kLong')}${m.longestDate ? `, ${short(m.longestDate)}` : ''}</span></div>
<div class="kpi"><b>${t('kCleanV', { n: m.clean, m: n })}</b><span>${plural(n, 'days')} ${t('kClean')}</span></div></div>
<section><h2>${t('hDaily')}</h2><div class="legend"><span><i class="k-scale"></i>${t('lgMine', { q: queue })}</span><span><i style="background:var(--ink);height:3px;vertical-align:4px"></i>${t('lgAvg')}</span>${m.clean ? `<span><i class="k-clean"></i>${t('kCleanDay')}</span>` : ''}</div><div class="chart">${daily(c, W)}</div></section>
<div class="two"><section><h2>${t('hHeat')}</h2><p class="mute">${t('heatSub')}. ${top.v > 0 ? `${t('heatTop', { d: wd(top.w), h: `${top.h}:00–${top.h + 1}:00` })}.` : ''}</p>${heat}</section>
<section><h2>${t('hRank')}</h2><p class="mute">${t('rankSub', { q: queue, n: pos, m: queues.length })}</p>${rank}</section></div>
<section><h2>${t('hPlan')}</h2><p>${p ? '' : t('planNone')}</p>${p ? `<p>${t('planSum', { n: revised, m: pr.length, a: hrs(plus), b: hrs(minus) })} <span class="mute">${t('planSub')}</span></p><div class="legend"><span><i class="k-scale"></i>${t('lgPlus')}</span><span><i class="k-gain"></i>${t('lgMinus')}</span></div><div class="chart">${p}</div>` : ''}</section>
<section id="tbl"><h2>${t('hTable')}</h2>${table(m.rows, sort, allRows)}</section>
<p class="mute small">${t(op === 'dtek' ? 'histNote' : 'histNoteCek')}</p></div>`;
}
