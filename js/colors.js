// Власні кольори «світло є» та «світла немає» поверх будь-якої теми.
// З двох вибраних кольорів виводить усі пов'язані: рамки, підписи, градієнти графіків.
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const hex = (v) => `#${v.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a, b, k) => { const y = rgb(b); return hex(rgb(a).map((x, i) => x + (y[i] - x) * k)); };
const lum = (c) => { const [r, g, b] = rgb(c).map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function lab(c) { // OKLab: відстань, близька до того, як бачить око
  const [r, g, b] = rgb(c).map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0815 * b); const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b); const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}
export const far = (a, b) => { const y = lab(b); return Math.hypot(...lab(a).map((x, i) => x - y[i])); };
const ink = (bg) => (contrast('#13213f', bg) >= 4.5 ? '#13213f' : contrast('#000000', bg) >= contrast('#ffffff', bg) ? '#000000' : '#ffffff');
function shift(c, deg, light = 0) { // відтінок і світлість, насиченість лишається
  const [r, g, b] = rgb(c).map((x) => x / 255); const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const d = mx - mn; const l0 = (mx + mn) / 2; const l = Math.max(0, Math.min(1, l0 + light));
  if (d < 0.06) return light ? hex([l * 255, l * 255, l * 255]) : c;
  const s = d / (1 - Math.abs(2 * l0 - 1)); const h = ((mx === r ? (g - b) / d + 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + deg + 360) % 360;
  const f = (n) => { const k = (n + h / 30) % 12; return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; };
  return hex([f(0), f(8), f(4)]);
}
const turn = (c, deg) => shift(c, deg);
/** Світлішає або темнішає, поки колір не стане видно на тлі сторінки. */
function visible(c, page) { const by = lum(page) > 0.35 ? -0.04 : 0.04; let v = c; for (let i = 1; contrast(v, page) < 3.1 && i <= 25; i += 1) v = shift(c, 0, by * i); return v; }
export function derive({ lit, dark }, page, night, now) {
  const out = visible(dark, page); const gray = out === turn(out, 40); 
  // відтінок відходить убік від «світла є» і туди, де його не доведеться сильно затемнювати
  const score = (sign) => { const raw = turn(out, 40 * sign); const v = visible(raw, page); return far(v, lit) - 1.5 * far(v, raw); };
  const side = score(-1) >= score(1) ? -1 : 1; const step = (deg, k) => visible(gray ? mix(out, night ? '#ffffff' : '#000000', k) : turn(out, deg * side), page);
 
  const line = [now, '#E5312B', '#FFFFFF', '#13213F', '#00B4FF'].find((c) => far(c, lit) > 0.2 && far(c, dark) > 0.2) ?? now; const may = mix(lit, dark, 0.5);
  return {
    lit, lit2: mix(lit, '#ffffff', 0.45), 'lit-frame': mix(lit, '#000000', 0.55), 'lit-ink': ink(lit),
    dark, dark2: mix(dark, '#ffffff', 0.2), 'dark-frame': night ? mix(dark, '#ffffff', 0.42) : mix(dark, '#000000', 0.4), 'dark-ink': ink(dark),
    maybe: may, 'maybe-ink': ink(may), out, g1: out, g2: step(20, 0.25), g3: step(40, 0.5), gain: visible(lit, page), now: line, 'now-edge': lum(line) < 0.4 ? '#FFFFFF' : '#000000',
  };
}
const root = document.documentElement; const css = (n) => getComputedStyle(root).getPropertyValue(n).trim();
let last = ''; let set = [];
export function applyColors(colors) {
  const key = colors ? `${root.dataset.look}|${root.dataset.theme}|${colors.lit}|${colors.dark}` : ''; if (key === last) return; last = key;
  for (const k of set) root.style.removeProperty(`--${k}`);
  set = []; delete root.dataset.own; if (!colors) return; root.dataset.own = '';
  const flat = !root.dataset.theme.startsWith('glass'); // рівна фарба без переходів
  for (const [k, w] of Object.entries(derive(colors, css('--page'), root.dataset.look === 'night', css('--now')))) { const v = flat && k === 'lit2' ? colors.lit : flat && k === 'dark2' ? colors.dark : w; root.style.setProperty(`--${k}`, v); set.push(k); }
}
export const themeColors = () => ({ lit: css('--lit').toLowerCase(), dark: css('--dark').toLowerCase() });
export const okColor = (c) => /^#[0-9a-f]{6}$/i.test(c ?? '');
export const PAIRS = [['#ffcb1f', '#1c3365'], ['#3ddc84', '#d93a3a'], ['#59c8ff', '#e8622c'], ['#ffe9a8', '#3a3f4a'], ['#ff9f43', '#4b2a7b'], ['#b7f34d', '#5a1f5c'], ['#ffffff', '#000000']];
