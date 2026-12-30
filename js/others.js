// «Сравнение»: своя черга поряд з іншими.
import { SLOTS, stats, weekday } from './core.js';
import { hrs, num, t, wd } from './i18n.js';
import { barPath, compute, frame, scopeBar } from './stats.js';
import { esc, hatchDef, strip } from './views.js';

const PARTS = [['pNight', 0], ['pMorning', 12], ['pDay', 24], ['pEvening', 36]];
const avg = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
const name = (o) => o.place || o.q;

/** Рейтинг: найбільший розрив між сусідами ділить черги на дві групи; якщо різниця помітна, вона і є заголовком. */
function ranking(rank, queues, queue) {
  const gap = rank.slice(1).map((r, i) => rank[i].avg - r.avg); const cut = gap.indexOf(Math.max(...gap)) + 1; const hi = rank.slice(0, cut); const x = avg(hi.map((r) => r.avg)) / avg(rank.slice(cut).map((r) => r.avg));
  const ids = hi.map((r) => queues.indexOf(r.q)).sort((a, b) => a - b); const solid = ids[ids.length - 1] - ids[0] === ids.length - 1; const top = rank[0].avg; const low = rank[rank.length - 1].avg;
  const title = top - low < 1 && top > 1 ? t('rankEven') : cut > 1 && solid && x >= 1.25 && x < 4.95 && gap[cut - 1] >= 1 ? t('rankTop', { q: `${queues[ids[0]]}\u2060–\u2060${queues[ids[ids.length - 1]]}`, x: num(x) }) : t('hRank');
  const row = (r) => { const me = r.q === queue ? ' class="me"' : ''; return `<span${me}>${r.q}</span><span class="r" data-tip="${esc(`<b>${t('queue', { q: r.q })}</b><br>${num(r.avg)} ${t('hour')}`)}" style="--w:${(r.avg / 24).toFixed(3)}"><i></i></span><span${me}>${num(r.avg)}</span>`; };
  return `<section><h2>${title}</h2><p class="mute">${t('rankSub', { q: queue, n: rank.findIndex((r) => r.q === queue) + 1, m: queues.length })}</p><div class="rank num">${rank.map(row).join('')}</div></section>`;
}
/** Таблиця: моя черга, решта в середньому, різниця. */
function versus(all, queue) {
  const f = (s) => { const n = s.rows.length || 1; const part = (from) => s.rows.reduce((a, r) => a + [...r.bits.slice(from, from + 12)].filter((c) => c === '1').length / 2, 0) / n; return [s.avg, s.longest, s.rows.reduce((a, r) => a + r.count, 0) / n, s.clean, ...PARTS.map(([, from]) => part(from))]; };
  const mine = f(all[queue]); const rest = Object.keys(all).filter((q) => q !== queue).map((q) => f(all[q])); const h = ` ${t('hour')}`;
  const rows = [['kPerDay', h], ['kLong', h], ['kTimes', ''], ['kCleanN', ''], ...PARTS.map(([k]) => [k, h])].map(([k, u], i) => {
    const o = avg(rest.map((r) => r[i])); const d = Math.round(mine[i] * 10) / 10 - Math.round(o * 10) / 10;
    return `<tr><th scope="row">${t(k)}</th><td><b>${num(mine[i])}${u}</b></td><td>${num(o)}${u}</td><td>${Math.abs(d) < 0.05 ? '0' : `${d > 0 ? '+' : '−'}${num(Math.abs(d))}`}</td></tr>`;
  }).join('');
  return `<section><h2>${t('oTable', { q: queue })}</h2><div class="tw"><table class="vs"><thead><tr><th></th><th scope="col">${queue}</th><th scope="col">${t('oRest')}</th><th scope="col">${t('oDiff')}</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}
/** Де було світло, коли в мене не було. */
function refuge(mine, list) {
  const off = mine.reduce((a, r) => a + r.hours * 2, 0); if (!off) return '';
  const rows = list.map((o) => { let lit = 0; let n = 0; for (const r of mine) { const b = o.bits(r.date); if (!b) continue; for (let i = 0; i < SLOTS; i += 1) if (r.bits[i] === '1') { n += 1; if (b[i] === '0') lit += 1; } } return { o, v: n ? lit / n : 0 }; }).sort((a, b) => b.v - a.v || (b.o.place ? 1 : 0) - (a.o.place ? 1 : 0));
  const shown = [...rows.slice(0, 6), ...rows.slice(6).filter((r) => r.o.place)];
  return `<section><h2>${t('oRefuge')}</h2><p class="mute">${t('oRefugeSub')}</p><div class="rank num">${shown.map(({ o, v }) => `<span>${esc(name(o))}</span><span class="r lit" style="--w:${v.toFixed(3)}" data-tip="${esc(`<b>${esc(o.label)}</b><br>${t('oRefugeTip', { p: num(v * 100, 0) })}`)}"></span><span>${num(v * 100, 0)} %</span>`).join('')}</div></section>`;
}
/** У які години мені вимикають частіше, ніж іншим. */
function hours(all, queue, W) {
  const share = (s) => { const n = s.rows.length || 1; return Array.from({ length: 24 }, (_, h) => s.rows.reduce((a, r) => a + ((r.bits[h * 2] === '1') + (r.bits[h * 2 + 1] === '1')) / 2, 0) / n); };
  const me = share(all[queue]); const rest = Object.keys(all).filter((q) => q !== queue).map((q) => share(all[q])); const d = me.map((v, h) => (v - avg(rest.map((r) => r[h]))) * 100);
  const top = Math.max(...d.map(Math.abs)); if (top < 1) return ''; const m = [10, 20, 30, 40, 60, 100].find((x) => x >= top); const f = frame(24, W, 220, m, -m, m / 2); const w = f.bw - Math.max(2, f.bw * 0.22);
  const bars = d.map((v, h) => (Math.abs(v) < 0.5 ? '' : `<path class="b" style="--i:${h}" fill="${v > 0 ? 'url(#gMore)' : 'var(--gain)'}" d="${barPath(f.x(h) + (f.bw - w) / 2, w, f.y(0), f.y(v))}"/>`)).join('');
  const hits = d.map((v, h) => `<rect class="hit" x="${f.x(h)}" y="26" width="${f.bw}" height="168" rx="4" data-tip="${esc(`<b>${h}:00–${h + 1}:00</b><br>${queue}: ${num(me[h] * 100, 0)} %<br>${t('oRest')}: ${num(me[h] * 100 - v, 0)} %`)}"/>`).join('');
  return `<section><h2>${t('oHours')}</h2><p class="mute">${t('oHoursSub')}</p><div class="legend"><span><i class="k-off"></i>${t('oMore')}</span><span><i style="background:var(--gain)"></i>${t('oLess')}</span></div><div class="chart"><svg viewBox="0 0 ${W} 220" role="img" aria-label="${t('oHours')}"><defs>${hatchDef('gMore', 6)}</defs>${f.grid}<path d="M${f.L} ${f.y(0)}H${W}" stroke="var(--mute)" stroke-width="1.5"/>${bars}${hits}${[0, 6, 12, 18].map((h) => `<text x="${f.x(h) + f.bw / 2}" y="216" text-anchor="middle">${h}</text>`).join('')}</svg></div></section>`;
}
/** Дві черги поруч: скільки часу світло було в обох, лише в однієї, ні в кого. */
function pair(mine, queue, list, vs) {
  const o = list.find((x) => x.v === vs) ?? list.find((x) => x.place) ?? list[list.length - 1]; const days = mine.filter((r) => o.bits(r.date)); const cnt = [0, 0, 0, 0]; let delta = 0; // обидві, лише я, лише вони, ніхто
  for (const r of days) { const b = o.bits(r.date); for (let i = 0; i < SLOTS; i += 1) { const a = r.bits[i] !== '1'; const c = b[i] !== '1'; cnt[a && c ? 0 : a ? 1 : c ? 2 : 3] += 1; delta += (c ? 0 : 0.5) - (a ? 0 : 0.5); } }
  const sum = cnt.reduce((a, b) => a + b, 0) || 1; const other = name(o); const lab = [t('oBoth'), t('oOnly', { q: queue }), t('oOnly', { q: other }), t('oNone')];
  const say = !delta ? t('oSame', { q: other }) : t(delta > 0 ? 'oWorse' : 'oBetter', { q: other, x: hrs(Math.abs(delta)) });
  const bars = cnt.map((n, i) => `<span>${esc(lab[i])}</span><span class="r ${i === 3 ? 'off' : 'lit'}" style="--w:${(n / sum).toFixed(3)}" data-tip="${esc(`<b>${esc(lab[i])}</b><br>${hrs(n / 2)}`)}">${i === 3 ? '<i></i>' : ''}</span><span>${num((n / sum) * 100, 0)} %</span>`).join('');
  const last = days.slice(-7).reverse().map((r) => `<div class="lab">${wd(weekday(r.date))} ${+r.date.slice(8)}</div><div class="pair even">${strip(r.bits, queue)}${strip(o.bits(r.date), other)}</div>`).join('');
  return `<section id="vs"><h2>${t('oPair')}</h2><label class="vsq"><span>${t('oWith')}</span><select id="statvs">${list.map((x) => `<option value="${x.v}"${x === o ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label><p>${esc(say)}</p><div class="rank wide num">${bars}</div>
<h3>${t('oDays')}</h3><p class="mute">${esc(t('oDaysSub', { a: queue, b: other }))}</p><div class="rows cmp"><span></span><div class="axis num" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>${last}</div></section>`;
}
/** list: [{ v, q, place, label, bits(date) }] — решта черг і збережені адреси іншого обленерго. */
export function othersPage({ head, history, options, sel, queues, queue, today, period, list, vs, width }) {
  const bar = scopeBar({ head, options, sel, period }); const c = compute(history, queue, queues, today, period); if (!c.me.rows.length) return `<div class="page panel">${bar}<p>${t('noHist')}</p></div>`;
  const all = Object.fromEntries(queues.map((q) => [q, q === queue ? c.me : stats(history, q, c.dates)])); const W = Math.max(280, Math.min(1160, width - 40)); const half = width > 820 ? (W - 56) / 2 : W;
  return `<div class="page panel">${bar}<div class="two">${ranking(c.rank, queues, queue)}<div class="stack">${refuge(c.me.rows, list)}${hours(all, queue, half)}</div></div><div class="two">${versus(all, queue)}${pair(c.me.rows, queue, list, vs)}</div></div>`;
}
