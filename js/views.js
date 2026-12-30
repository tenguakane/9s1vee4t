// Малює розклад: будинок, годинник, день, тиждень, черги, мої місця.
import { SLOTS, addDays, hhmm, hoursOff, intervals, weekday } from './core.js';
import { dateStr, hrs, num, t, wd } from './i18n.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const offText = (s) => intervals(s).filter((x) => x.state === '1').map((x) => `${hhmm(x.from)}–${hhmm(x.to)}`).join(', ') || t('noOff');

/* ---------- смуга доби ---------- */
/** Світла частина смуги. Там, де світла немає, вона вирізана: штриховка прозора, і під нею має бути тло. cuts: [[початок, кінець], …] у відсотках. */
export function litBand(cuts) {
  let at = 0; const p = (v) => `${v.toFixed(3)}%`; const stops = [];
  for (const [a, b] of [...cuts].sort((x, y) => x[0] - y[0])) { if (b <= at) continue; const l = Math.max(a, at); stops.push(`#000 0 ${p(l)}`, `transparent 0 ${p(b)}`); at = b; }
  const m = `linear-gradient(90deg,${[...stops, '#000 0'].join(',')})`;
  return `<b${cuts.length ? ` style="-webkit-mask-image:${m};mask-image:${m}"` : ''}></b>`;
}
export function strip(bits, label, nowMin) {
  if (!bits) return `<div class="strip nil" role="img" aria-label="${esc(label)}: ${t('notYet')}"></div>`;
  const pct = (m) => `${(m / 14.4).toFixed(3)}%`;
  const segs = intervals(bits).filter((x) => x.state !== '0').map((x) =>
    `<i${x.state === '2' ? ' class="m"' : ''} style="left:${pct(x.from)};width:${pct(x.to - x.from)}"></i>`).join('');
  const now = nowMin == null ? '' : `<u style="left:${pct(nowMin)}"></u>`;
  return `<div class="strip" data-bits="${bits}" data-label="${esc(label)}" role="img" aria-label="${esc(label)}: ${offText(bits)}">${litBand(intervals(bits).filter((x) => x.state !== '0').map((x) => [x.from / 14.4, x.to / 14.4]))}${segs}${now}</div>`;
}
const axis = '<div class="axis num" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>';
const legend = (maybe) => `<div class="legend"><span><i class="k-on flat"></i>${t('lgOn')}</span><span><i class="k-off"></i>${t('lgOff')}</span>${maybe ? `<span><i style="background:var(--maybe)"></i>${t('lgMaybe')}</span>` : ''}</div>`;

/* ---------- годинник ---------- */
const polar = (r, a) => [250 + r * Math.sin(a), 250 - r * Math.cos(a)];
const R0 = 124; const R1 = 204; const GAP = 5; // внутрішній і зовнішній радіуси, проміжок між частинами
function arc(from, to) { // проміжок однаково широкий і всередині, і зовні кільця, кути трохи заокруглені
  if (to - from >= 1440) return `M250 ${250 - R1}A${R1} ${R1} 0 1 1 249.9 ${250 - R1}ZM250 ${250 - R0}A${R0} ${R0} 0 1 0 250.1 ${250 - R0}Z`;
  const a = (from / 1440) * 2 * Math.PI; const b = (to / 1440) * 2 * Math.PI; const o = GAP / 2 / R1; const i = GAP / 2 / R0; const c = Math.min(11, ((b - a - 2 * i) * R0) / 2.6);
  const P = (r, x) => polar(r, x).map((n) => n.toFixed(1)).join(' '); const side = (x, sign, r) => P(r, x + sign * (i + ((r - R0) / (R1 - R0)) * (o - i))); // точка на бічному краї
  const big = (r, g) => (b - a - 2 * (g + c / r) > Math.PI ? 1 : 0);
  return `M${P(R1, a + o + c / R1)}A${R1} ${R1} 0 ${big(R1, o)} 1 ${P(R1, b - o - c / R1)}Q${P(R1, b - o)} ${side(b, -1, R1 - c)}L${side(b, -1, R0 + c)}Q${P(R0, b - i)} ${P(R0, b - i - c / R0)}A${R0} ${R0} 0 ${big(R0, i)} 0 ${P(R0, a + i + c / R0)}Q${P(R0, a + i)} ${side(a, 1, R0 + c)}L${side(a, 1, R1 - c)}Q${P(R1, a + o)} ${P(R1, a + o + c / R1)}Z`;
}
/** Штриховка «світла немає» для SVG: смуга кольору, смуга прозора. */
export const hatchDef = (id, s) => `<pattern id="${id}" width="${s}" height="${s}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${s * 0.46}" height="${s}" fill="var(--stripe)"/></pattern>`;
const FILL = { 0: 'var(--lit)', 1: 'url(#dh)', 2: 'var(--maybe)' };
export function donut(bits, day, nowMin) {
  const parts = (bits ? intervals(bits) : [{ state: null, from: 0, to: 1440 }]).map((x) =>
    `<path class="arc" fill-rule="evenodd" data-tip="${esc(bits ? `<b>${hhmm(x.from)}–${hhmm(x.to)}</b><br>${word(x.state)}, ${hrs((x.to - x.from) / 60)}` : t('notYet'))}" d="${arc(x.from, x.to)}" fill="${FILL[x.state] ?? 'color-mix(in srgb,currentColor 12%,transparent)'}"/>`).join('');
  let ticks = '';
  for (let h = 0; h < 24; h += 1) {
    const a = (h / 24) * 2 * Math.PI; const [x, y] = polar(227, a);
    ticks += h % 3 === 0 ? `<text x="${x.toFixed(1)}" y="${(y + 7).toFixed(1)}" text-anchor="middle" class="dt">${h}</text>` : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.8" fill="currentColor" opacity=".55"/>`;
  }
  let now = '';
  if (nowMin != null) {
    const a = (nowMin / 1440) * 2 * Math.PI; const l = [polar(R0 - 7, a), polar(R1 + 7, a)].map((q) => q.map((n) => n.toFixed(1)).join(' ')).join('L');
    now = `<path d="M${l}" stroke="var(--now-edge)" stroke-width="10" stroke-linecap="round"/><path d="M${l}" stroke="var(--now)" stroke-width="5" stroke-linecap="round"/>`;
  }
  const off = bits ? hoursOff(bits) : 0; const clean = bits && !off; const big = bits ? hrs(clean ? 24 : off) : '?';
  return `<svg class="dial" viewBox="8 8 484 484" role="img" aria-label="${day}: ${bits ? offText(bits) : t('notYet')}"><defs>
${hatchDef('dh', 14)}</defs>
${parts}${ticks}${now}
<text x="250" y="254" text-anchor="middle" class="dbig">${big}</text>${bits ? `<text x="250" y="288" text-anchor="middle" class="dsub">${t(clean ? 'withLight' : 'kTotal')}</text>` : ''}
<style>.dt{font:500 22px var(--body);fill:currentColor}.dbig{font:600 56px var(--display);fill:currentColor;letter-spacing:-.02em}.dsub{font:400 24px var(--body);fill:currentColor;opacity:.8}</style></svg>`;
}
function dial(c) {
  const box = (date, nm, now) => { const b = c.bits(date); return `<div class="hbox"><h3>${nm} <span>${b ? offText(b) : t('notYetS')}</span></h3>${donut(b, nm, now)}</div>`; };
  return `<div class="houses dials">${box(c.today, t('today'), c.nowMin)}${box(c.tomorrow, t('tomorrow'), null)}</div>
${legend(`${c.bits(c.today)}${c.bits(c.tomorrow)}`.includes('2'))}`;
}
const word = (s) => t(s === '1' ? 'slotOff' : s === '2' ? 'slotMaybe' : 'slotOn');

/* ---------- табло ---------- */
function board(c) {
  const col = (date, nm, now) => {
    const bits = c.bits(date); const off = bits ? hoursOff(bits) : 0;
    const rows = bits ? intervals(bits).map((x) => {
      const cur = now != null && x.from <= now && now < x.to; const past = now != null && x.to <= now;
      return `<tr${cur ? ' class="cur" aria-current="time"' : past ? ' class="past"' : ''}><td class="num">${hhmm(x.from)}–${hhmm(x.to)}</td><td><i class="${x.state === '1' ? 'k-off' : x.state === '2' ? 'k-maybe' : 'k-on flat'}"></i>${word(x.state)}${cur ? `, ${t('fNow').toLowerCase()}` : ''}</td><td>${hrs((x.to - x.from) / 60)}</td></tr>`;
    }).join('') : '';
    return `<section><h3>${nm} <span>${!bits ? t('notYetS') : off ? `${t('kTotal')} ${hrs(off)}` : t('noOff')}</span></h3>${rows ? `<table>${rows}</table>` : now == null ? `<p>${t('notYetSub')}</p>` : ''}</section>`;
  };
  return `<div class="board">${col(c.today, t('today'), c.nowMin)}${col(c.tomorrow, t('tomorrow'), null)}</div>`;
}

/* ---------- тиждень, черги, мої місця ---------- */
function week(c) {
  let out = '';
  for (let i = -6; i <= 1; i += 1) {
    const d = addDays(c.today, i); const b = c.bits(d); const nm = i === 0 ? t('today') : i === 1 ? t('tomorrow') : `${wd(weekday(d))} ${+d.slice(8)}`;
    out += `<div class="lab${i === 0 ? ' sel' : ''}">${nm}</div>${strip(b, `${nm}`, i === 0 ? c.nowMin : null)}<div class="val">${b ? hrs(hoursOff(b)) : ''}</div>`;
  }
  return `<div class="rows"><span></span>${axis}<span></span>${out}</div>${legend()}`;
}
function queues(c) {
  const i = Math.floor(c.nowMin / 30);
  const rows = c.queues.map((q) => {
    const b = c.day(c.today, c.op)?.[q]; const me = q === c.queue ? ' sel' : '';
    return `<div class="lab num${me}">${q}</div>${strip(b, t('queue', { q }), c.nowMin)}<div class="val${me}">${b ? hrs(hoursOff(b)) : ''}</div>`;
  }).join('');
  const on = c.queues.filter((q) => c.day(c.today, c.op)?.[q]?.[i] === '0');
  return `<div class="rows tight"><span></span>${axis}<span></span>${rows}</div><p class="hint">${t('queuesHint', { n: on.length, m: c.queues.length })}</p>`;
}
function mine(c) {
  const i = Math.floor(c.nowMin / 30); const all = c.places.map((p) => ({ p, b: c.day(c.today, p.op)?.[p.queue] })).filter((x) => x.b);
  const lit = all.filter((x) => x.b[i] === '0').map((x) => x.p.name);
  const cover = all.length ? Array.from({ length: SLOTS }, (_, k) => (all.some((x) => x.b[k] === '0') ? '0' : '1')).join('') : null;
  const block = (date, isToday) => c.places.map((p) => {
    const b = c.day(date, p.op)?.[p.queue];
    return `<div class="lab">${esc(p.name)} <span>${p.queue}</span></div>${strip(b, p.name, isToday ? c.nowMin : null)}<div class="val">${b ? hrs(hoursOff(b)) : ''}</div>`;
  }).join('');
  return `<p class="next" style="margin:0 0 16px">${lit.length ? t('mineNow', { x: esc(lit.join(', ')) }) : t('mineNone')}</p>
<div class="rows"><b class="lab">${t('today')}</b>${axis}<span></span>${block(c.today, true)}${cover ? `<div class="lab sel">${t('mineCover')}</div>${strip(cover, t('mineCover'), c.nowMin)}<div class="val"></div>` : ''}<div class="gap"></div><b class="lab">${t('tomorrow')}</b>${axis}<span></span>${block(c.tomorrow, false)}</div><p class="hint">${t('mineHint')}</p>`;
}
export const VIEWS = { dial: ['vDial', dial], board: ['vBoard', board], week: ['vWeek', week], queues: ['vQueues', queues], mine: ['vMine', mine] };

/* ---------- підказка ---------- */
export function slotTip(bits, i, label) {
  const x = intervals(bits).find((s) => i * 30 < s.to); if (!x) return '';
  return `<b>${label ? `${esc(label)}, ` : ''}${hhmm(x.from)}–${hhmm(x.to)}</b><br>${word(x.state)}, ${hrs((x.to - x.from) / 60)}`;
}
export function bindTips(root, tip) {
  const hide = () => { tip.hidden = true; };
  const showAt = (html, ev) => {
    if (!html) { hide(); return; }
    tip.innerHTML = html; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = `${Math.min(Math.max(8, ev.clientX - r.width / 2), innerWidth - r.width - 8)}px`;
    tip.style.top = `${ev.clientY - r.height - 18 < 8 ? ev.clientY + 22 : ev.clientY - r.height - 18}px`;
  };
  const on = (ev) => {
    const el = ev.target.closest?.('[data-bits],[data-tip]');
    if (!el) { hide(); return; }
    if (el.dataset.bits) {
      const r = el.getBoundingClientRect();
      showAt(slotTip(el.dataset.bits, Math.min(47, Math.max(0, Math.floor(((ev.clientX - r.left) / r.width) * SLOTS))), el.dataset.label), ev);
    } else showAt(el.dataset.tip, ev);
  };
  root.addEventListener('pointermove', on); root.addEventListener('pointerdown', on);
  root.addEventListener('pointerleave', hide); addEventListener('scroll', hide, { passive: true, capture: true });
}
export { dateStr };
