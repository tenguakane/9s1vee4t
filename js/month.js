// «Місяць у вікнах»: поверх — день, вікно — година, дві стулки — дві половини години.
import { hoursOff, weekday } from './core.js';
import { dateStr, num, t, wd } from './i18n.js';

/** rows: [{ date, bits }] від давніших до новіших; W — ширина в точках екрана. */
export function monthHouse(rows, { queue = '', W = 350, now = null } = {}) {
  const L = 44; const R = 34; const n = rows.length; const x0 = L + 5; const pitch = (W - L - R - 10) / 24;
  const fh = n <= 8 ? Math.min(34, pitch * 1.9) : Math.max(14, Math.min(19, pitch * 1.2)); const top = 52; const y0 = top + 22; const H = y0 + n * fh + 48; const base = y0 + n * fh + 4;
  const w = pitch * 0.76; const h = fh - Math.max(3.5, fh * 0.24); const slit = W < 420 ? 0.25 : 0.8; const half = (w - slit) / 2; const f = (v) => +v.toFixed(2);
  const pane = { 0: '', 1: '' }; let labels = ''; let hits = '';
  rows.forEach((r, d) => {
    const y = y0 + d * fh + (fh - h) / 2; const day = +r.date.slice(8);
    for (let i = 0; i < 48; i += 1) { const x = x0 + (i >> 1) * pitch + (pitch - w) / 2 + (i % 2) * (half + slit); if (pane[r.bits[i]] != null) pane[r.bits[i]] += `M${f(x)} ${f(y)}h${f(half)}v${f(h)}h${f(-half)}z`; }
    const ty = f(y + h / 2 + 4.6);
    labels += `<text x="${L - 7}" y="${ty}" text-anchor="end">${day === 1 && d ? dateStr(r.date, { day: 'numeric', month: 'short' }).replace('.', '') : day}</text><text x="${W - R + 9}" y="${ty}" class="tot">${num(hoursOff(r.bits))}</text>`;
    hits += `<rect class="mh" data-bits="${r.bits}" data-label="${wd(weekday(r.date))}, ${dateStr(r.date, { day: 'numeric', month: 'short' })}" x="${f(x0)}" y="${f(y0 + d * fh)}" width="${f(pitch * 24)}" height="${f(fh)}" fill="transparent"/>`;
  });
  const cx = (L + W - R) / 2; const roof = 'fill="var(--roof)"'; let ring = '';
  if (now && rows[n - 1].date === now.date) { const i = Math.floor(now.min / 60); ring = `<rect x="${f(x0 + i * pitch - 0.5)}" y="${f(y0 + (n - 1) * fh - 0.5)}" width="${f(pitch + 1)}" height="${f(fh + 1)}" rx="1.5" fill="none" stroke="var(--now-edge)" stroke-width="3.4"/><rect x="${f(x0 + i * pitch - 0.5)}" y="${f(y0 + (n - 1) * fh - 0.5)}" width="${f(pitch + 1)}" height="${f(fh + 1)}" rx="1.5" fill="none" stroke="var(--now)" stroke-width="2"/>`; }
  const sum = rows.map((r) => `${dateStr(r.date)}: ${num(hoursOff(r.bits))} ${t('hour')}`).join('; ');
  return `<svg class="month" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('kTotal')}. ${sum}"><defs><linearGradient id="ml" gradientUnits="userSpaceOnUse" x1="${L}" x2="${W - R}" y1="0" y2="0"><stop offset="0" style="stop-color:var(--lit2)"/><stop offset="1" style="stop-color:var(--lit)"/></linearGradient></defs>
<g stroke="var(--roof)" stroke-width="2" fill="none"><path d="M${L + 46} ${top - 8}V10M${L + 34} 14h24M${L + 37} 20h18M${W - R - 58} ${top - 8}V20M${W - R - 66} 24h16"/></g><rect x="${f(cx - 4)}" y="${top - 26}" width="38" height="18" ${roof}/>
<rect x="${L}" y="${top}" width="${W - L - R}" height="${f(H - top - 2)}" fill="var(--facade)"/><rect x="${L - 5}" y="${top - 8}" width="${W - L - R + 10}" height="9" ${roof}/>
<g class="mhr">${[0, 6, 12, 18].map((k) => `<text x="${f(x0 + k * pitch + pitch / 2)}" y="${top + 17}" text-anchor="middle">${k}</text>`).join('')}</g>
<path d="${pane[0]}" fill="url(#ml)"/><path d="${pane[1]}" fill="var(--dark)" stroke="var(--dark-frame)" stroke-width=".6"/>
<rect x="${L}" y="${f(base)}" width="${W - L - R}" height="${f(H - base - 2)}" fill="var(--seam)"/><rect x="${f(cx - 17)}" y="${f(base + 7)}" width="34" height="${f(H - base - 8)}" fill="var(--dark)" stroke="var(--dark-frame)"/><path d="M${f(cx)} ${f(base + 7)}V${f(H)}" stroke="var(--dark-frame)"/><path d="M${f(cx - 25)} ${f(base + 6)}h50" stroke="var(--roof)" stroke-width="4"/>
${queue ? `<rect x="${f(cx + 32)}" y="${f(base + 11)}" width="48" height="22" rx="3" fill="var(--plate)"/><text x="${f(cx + 56)}" y="${f(base + 27.5)}" text-anchor="middle" class="mq">${queue}</text>` : ''}
<path d="M${L - 14} ${f(H - 1)}H${W - R + 14}" stroke="var(--roof)" stroke-width="2.5"/>${ring}<g class="mlab">${labels}</g>${hits}
<style>.month text{font:400 13px var(--body);fill:currentColor}.month .tot{font-weight:500}.month .mhr text{font-weight:500;fill:var(--facade-ink)}.month .mq{font:600 15px var(--display);fill:var(--plate-ink)}</style></svg>`;
}
/** Довгий період ділиться на календарні місяці, найновіший перший. */
export function monthGroups(rows, period) {
  if (period !== 'all') return [{ rows }];
  const by = {}; for (const r of rows) (by[r.date.slice(0, 7)] ??= []).push(r);
  return Object.keys(by).sort().reverse().map((k) => ({ rows: by[k], title: dateStr(`${k}-01`, { month: 'long', year: 'numeric' }).replace(/\s*[гр]\.$/, '').replace(/^./, (x) => x.toUpperCase()) }));
}
