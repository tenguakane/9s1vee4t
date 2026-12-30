// Малює розклад: будинок, годинник, день, тиждень, черги, мої місця.
import { SLOTS, addDays, hhmm, hoursOff, intervals, weekday } from './core.js';
import { dateStr, hrs, num, t, wd } from './i18n.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const offText = (s) => intervals(s).filter((x) => x.state === '1').map((x) => `${hhmm(x.from)}–${hhmm(x.to)}`).join(', ') || t('noOff');

/* ---------- смуга доби ---------- */
export function strip(bits, label, nowMin) {
  if (!bits) return `<div class="strip nil" role="img" aria-label="${esc(label)}: ${t('notYet')}"></div>`;
  const pct = (m) => `${(m / 14.4).toFixed(3)}%`;
  const segs = intervals(bits).filter((x) => x.state !== '0').map((x) =>
    `<i${x.state === '2' ? ' class="m"' : ''} style="left:${pct(x.from)};width:${pct(x.to - x.from)}"></i>`).join('');
  const now = nowMin == null ? '' : `<u style="left:${pct(nowMin)}"></u>`;
  return `<div class="strip" data-bits="${bits}" data-label="${esc(label)}" role="img" aria-label="${esc(label)}: ${offText(bits)}">${segs}${now}</div>`;
}
const axis = '<div class="axis num" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>';
const legend = (maybe, windows) => `<div class="legend"><span><i class="k-on${windows ? '' : ' flat'}"></i>${t('lgOn')}</span><span><i class="${windows ? 'k-win' : 'k-off'}"></i>${t('lgOff')}</span>${maybe ? `<span><i class="k-maybe"></i>${t('lgMaybe')}</span>` : ''}</div>`;

/* ---------- будинок ---------- */
const PW = 92; const PH = 74; const X0 = 16; const Y0 = 46;
function deco(i, x, y) { // дрібниці за вікном: у кожного своє життя
  const c = 'fill="var(--lit-frame)"';
  switch ((i * 7 + 3) % 11) {
    case 0: return `<path ${c} opacity=".5" d="M${x} ${y}h9c0 14-3 24-9 31zM${x + 32} ${y}h-9c0 14 3 24 9 31z"/>`;
    case 3: return `<g ${c} opacity=".75"><path d="M${x + 11} ${y + 40}v-7h10v7z"/><path d="M${x + 16} ${y + 33}c-8-3-8-11-5-13 3 2 5 6 5 13zm0 0c8-3 8-11 5-13-3 2-5 6-5 13z"/></g>`;
    case 6: return `<g ${c} opacity=".6"><path d="M${x + 16} ${y}v9"  stroke="var(--lit-frame)" stroke-width="1.5"/><path d="M${x + 9} ${y + 16}l4-8h6l4 8z"/></g>`;
    default: return '';
  }
}
function cat(x, y) {
  return `<path fill="var(--lit-ink)" d="M${x + 8} ${y + 40}c-1-9 1-14 4-17l-1-8 4 3h4l4-3-1 8c4 4 5 9 4 17zM${x + 25} ${y + 40}c5 0 5-6 3-9 5 3 5 10-1 10z"/>`;
}
function candle(x, y) {
  return `<rect x="${x + 13}" y="${y + 26}" width="6" height="14" fill="var(--dark-ink)"/><path class="flame" fill="var(--lit)" d="M${x + 16} ${y + 12}c5 6 4 12 0 12s-5-6 0-12z"/>`;
}
/** День без відключень: гірлянда між антенами й кіт на даху. */
function party() {
  const rope = [[82, 10, 206, 18], [250, 18, 300, 17]]; const at = (a, b, c, k) => a * (1 - k) ** 2 + 2 * b * k * (1 - k) + c * k * k;
  return rope.map(([x1, y1, x2, y2]) => {
    const mx = (x1 + x2) / 2; const my = Math.max(y1, y2) + (x2 - x1) * 0.13; const n = Math.round((x2 - x1) / 15.5);
    return `<path d="M${x1} ${y1}Q${mx} ${my} ${x2} ${y2}" fill="none" stroke="currentColor" stroke-width="1.4"/>${Array.from({ length: n - 1 }, (_, i) => { const k = (i + 1) / n; return `<circle cx="${at(x1, mx, x2, k).toFixed(1)}" cy="${(at(y1, my, y2, k) + 3.6).toFixed(1)}" r="4" fill="var(--${i % 2 ? 'lit2' : 'lit'})" stroke="var(--lit-frame)"/>`; }).join('')}`;
  }).join('') + cat(332, -5).replace('var(--lit-ink)', 'currentColor');
}
export function house(bits, { nowMin = null, queue = '', wake = 0 } = {}) {
  const W = X0 * 2 + PW * 4; const H = Y0 + PH * 6 + 52; const cur = nowMin == null ? -1 : Math.floor(nowMin / 30);
  let g = '';
  for (let f = 0; f < 6; f += 1) for (let p = 0; p < 4; p += 1) {
    const h = f * 4 + p; const px = X0 + p * PW; const py = Y0 + f * PH;
    g += `<rect x="${px}" y="${py}" width="${PW}" height="${PH}" fill="var(--facade)" stroke="var(--seam)" stroke-width="1.5"/><text x="${px + PW / 2}" y="${py + 17}" text-anchor="middle" class="hr">${h}</text>`;
    for (let k = 0; k < 2; k += 1) {
      const i = h * 2 + k; const x = px + 10 + k * 40; const y = py + 24; const s = bits ? bits[i] : null;
      const fill = s === '0' ? 'url(#wl)' : s === '1' ? 'url(#wd)' : s === '2' ? 'url(#mb)' : 'none';
      const frame = s === '0' ? 'var(--lit-frame)' : 'var(--dark-frame)';
      const inside = s === '0' ? (i === cur ? cat(x, y) : deco(i, x, y)) : s === '1' && i === cur ? candle(x, y) : '';
      g += `<g class="w${i < cur ? ' past' : ''}" data-i="${i}" style="--i:${i + wake};--f:${5 - f}"><rect x="${x}" y="${y}" width="32" height="40" fill="${fill}" stroke="${frame}" stroke-width="1.6"${s ? '' : ' stroke-dasharray="3 4" opacity=".6"'}/>${inside}${s && s !== '1' ? `<path d="M${x + 16} ${y}v40M${x + 16} ${y + 13}h16" stroke="${frame}" stroke-width="1.6" fill="none"/>` : s ? `<path d="M${x + 16} ${y}v${i === cur ? 10 : 40}M${x + 16} ${y + 10}h16" stroke="${frame}" stroke-width="1.4" fill="none"/>` : ''}</g>`;
      if (i === cur) g += `<rect class="nowring" x="${x - 3.5}" y="${y - 3.5}" width="39" height="47" rx="2"/>`;
    }
  }
  const by = Y0 + PH * 6; const cx = W / 2;
  return `<svg viewBox="0 0 ${W} ${H}" data-house="${bits ?? ''}" role="img" aria-label="${bits ? offText(bits) : t('notYet')}">
<defs><linearGradient id="wl" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--lit2)"/><stop offset=".7" style="stop-color:var(--lit)"/></linearGradient><linearGradient id="wd" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--dark2)"/><stop offset="1" style="stop-color:var(--dark)"/></linearGradient><pattern id="mb" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="var(--lit)"/><rect width="4" height="8" fill="var(--dark)"/></pattern></defs>
<g stroke="var(--roof)" stroke-width="2.5" fill="none"><path d="M82 ${Y0 - 10}V8M68 12h28M72 19h20M300 ${Y0 - 10}V16M290 20h20"/></g>
<rect x="206" y="${Y0 - 30}" width="44" height="22" fill="var(--roof)"/><rect x="${X0 - 6}" y="${Y0 - 11}" width="${PW * 4 + 12}" height="11" fill="var(--roof)"/>
${bits && !bits.includes('1') && !bits.includes('2') ? party() : ''}${g}
<rect x="${X0}" y="${by}" width="${PW * 4}" height="50" fill="var(--seam)"/>
<rect x="${cx - 23}" y="${by + 6}" width="46" height="44" fill="var(--dark)" stroke="var(--dark-frame)" stroke-width="1.6"/><path d="M${cx} ${by + 6}v44" stroke="var(--dark-frame)" stroke-width="1.6"/><path d="M${cx - 34} ${by + 5}h68" stroke="var(--roof)" stroke-width="6"/>
${queue ? `<rect x="${cx + 36}" y="${by + 14}" width="52" height="25" rx="3" fill="var(--plate)"/><rect x="${cx + 38.5}" y="${by + 16.5}" width="47" height="20" rx="2" fill="none" stroke="var(--plate-ink)"/><text x="${cx + 62}" y="${by + 33}" text-anchor="middle" class="qn">${queue}</text>` : ''}
<path d="M0 ${H - 1.5}h${W}" stroke="var(--roof)" stroke-width="3"/>
<style>.hr{font:500 18px var(--body);fill:var(--facade-ink)}.qn{font:600 18px var(--display);fill:var(--plate-ink)}</style></svg>`;
}

/* ---------- годинник ---------- */
const polar = (r, a) => [250 + r * Math.sin(a), 250 - r * Math.cos(a)];
const R0 = 124; const R1 = 204; const GAP = 5; // внутрішній і зовнішній радіуси, проміжок між частинами
function arc(from, to) { // проміжок однаково широкий і всередині, і зовні кільця
  if (to - from >= 1440) return `M250 ${250 - R1}A${R1} ${R1} 0 1 1 249.9 ${250 - R1}ZM250 ${250 - R0}A${R0} ${R0} 0 1 0 250.1 ${250 - R0}Z`;
  const a = (from / 1440) * 2 * Math.PI; const b = (to / 1440) * 2 * Math.PI; const big = b - a > Math.PI ? 1 : 0; const o = GAP / 2 / R1; const i = GAP / 2 / R0;
  const p = [polar(R1, a + o), polar(R1, b - o), polar(R0, b - i), polar(R0, a + i)].map((q) => q.map((n) => n.toFixed(1)).join(' '));
  return `M${p[0]}A${R1} ${R1} 0 ${big} 1 ${p[1]}L${p[2]}A${R0} ${R0} 0 ${big} 0 ${p[3]}Z`;
}
/** Штриховка «світла немає» для SVG. */
export const hatchDef = (id, s, base = 'var(--dark)') => `<pattern id="${id}" width="${s}" height="${s}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${s}" height="${s}" style="fill:${base}"/><rect width="${s * 0.38}" height="${s}" fill="var(--dark-ink)" opacity=".34"/></pattern>`;
const FILL = { 0: 'url(#dl)', 1: 'url(#dh)', 2: 'var(--maybe)' };
function donut(bits, day, nowMin) {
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
<linearGradient id="dl" gradientUnits="userSpaceOnUse" x1="46" x2="454" y1="0" y2="0"><stop offset="0" style="stop-color:var(--ring2)"/><stop offset="1" style="stop-color:var(--ring)"/></linearGradient>
${hatchDef('dh', 14)}</defs>
${parts}${ticks}${now}
<text x="250" y="254" text-anchor="middle" class="dbig">${big}</text>${bits ? `<text x="250" y="288" text-anchor="middle" class="dsub">${t(clean ? 'withLight' : 'kTotal')}</text>` : ''}
<style>.dt{font:500 22px var(--body);fill:currentColor}.dbig{font:600 56px var(--display);fill:currentColor;letter-spacing:-.02em}.dsub{font:400 24px var(--body);fill:currentColor;opacity:.8}</style></svg>`;
}
function dial(c) {
  const box = (date, nm, now) => { const b = c.bits(date); return `<div class="hbox"><h3>${nm} <span>${b ? offText(b) : t('notYetS')}</span></h3>${donut(b, nm, now)}</div>`; };
  return `<div class="houses dials">${box(c.today, t('today'), c.nowMin)}${box(c.tomorrow, t('tomorrow'), null)}</div>
<div class="legend"><span><i class="k-on flat"></i>${t('lgOn')}</span><span><i class="k-off"></i>${t('lgOff')}</span>${`${c.bits(c.today)}${c.bits(c.tomorrow)}`.includes('2') ? `<span><i style="background:var(--maybe)"></i>${t('lgMaybe')}</span>` : ''}</div>`;
}
const word = (s) => t(s === '1' ? 'slotOff' : s === '2' ? 'slotMaybe' : 'slotOn');

/* ---------- день ---------- */
function day(c) {
  const col = (date, isToday) => {
    const bits = c.bits(date);
    const body = bits ? intervals(bits).map((x) => {
      const h = ((x.to - x.from) / 1440) * 624;
      return `<div class="b b${x.state}" style="top:${(x.from / 1440) * 624}px;height:${h}px;${h < 24 ? 'padding-block:0;font-size:12px;line-height:1.05' : ''}">${hhmm(x.from)}–${hhmm(x.to)}${h > 50 ? `<small>${word(x.state)}, ${hrs((x.to - x.from) / 60)}</small>` : ''}</div>`;
    }).join('') : `<div class="none"><b>${t('notYet')}</b><span>${isToday ? '' : t('notYetSub')}</span></div>`;
    return `<div class="dcol">${body}${isToday ? `<div class="now-line" style="top:${(c.nowMin / 1440) * 624}px"></div>` : ''}</div>`;
  };
  return `<div class="daygrid"><span></span><h3>${t('today')}</h3><h3>${t('tomorrow')}</h3>
<div class="dhrs num" aria-hidden="true">${[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => `<span style="top:${h * 26}px">${h}:00</span>`).join('')}</div>${col(c.today, true)}${col(c.tomorrow, false)}</div>`;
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
function houses(c, wake) {
  const box = (date, nm, now, w) => {
    const b = c.bits(date);
    return `<div class="hbox"><h3>${nm} <span>${b ? (hoursOff(b) ? `${t('kTotal')} ${hrs(hoursOff(b))}` : t('litDay')) : t('notYetS')}</span></h3>${house(b, { nowMin: now, queue: c.queue, wake: w })}</div>`;
  };
  return `<div class="houses${wake === 'light' ? ' lightup' : wake ? ' wake' : ''}">${box(c.today, t('today'), c.nowMin, 0)}${box(c.tomorrow, t('tomorrow'), null, 12)}</div>
<p class="hint">${t('houseHint')}</p>${legend(`${c.bits(c.today)}${c.bits(c.tomorrow)}`.includes('2'), true)}`;
}
export const VIEWS = { house: ['vHouse', houses], dial: ['vDial', dial], day: ['vDay', day], week: ['vWeek', week], queues: ['vQueues', queues], mine: ['vMine', mine] };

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
    const el = ev.target.closest?.('.w,[data-bits],[data-tip]');
    if (!el) { hide(); return; }
    if (el.classList.contains('w')) { const b = el.closest('svg').dataset.house; showAt(b ? slotTip(b, +el.dataset.i) : t('notYet'), ev); }
    else if (el.dataset.bits) {
      const r = el.getBoundingClientRect();
      showAt(slotTip(el.dataset.bits, Math.min(47, Math.max(0, Math.floor(((ev.clientX - r.left) / r.width) * SLOTS))), el.dataset.label), ev);
    } else showAt(el.dataset.tip, ev);
  };
  root.addEventListener('pointermove', on); root.addEventListener('pointerdown', on);
  root.addEventListener('pointerleave', hide); addEventListener('scroll', hide, { passive: true, capture: true });
}
export { dateStr };
