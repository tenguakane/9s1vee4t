// Картинка для месенджерів: день або статистика.
import { hoursOff, intervals, hhmm } from './core.js';
import { dateStr, dur, num, t } from './i18n.js';
import { house } from './views.js';

const W = 1080; const H = 1350;
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
async function fontData(f) {
  const u8 = new Uint8Array(await (await fetch(`fonts/${f}`)).arrayBuffer());
  let s = ''; for (const c of u8) s += String.fromCharCode(c);
  return `data:font/woff2;base64,${btoa(s)}`;
}
async function base() {
  await Promise.all(['800 60px "Fixel Display"', '600 30px "Fixel Text"', '400 30px "Fixel Text"'].map((f) => document.fonts.load(f, 'Aя')));
  const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }); const x = cv.getContext('2d');
  const bg = x.createLinearGradient(0, 0, W * 0.6, H); bg.addColorStop(0, css('--sky')); bg.addColorStop(1, css('--sky2')); x.fillStyle = bg; x.fillRect(0, 0, W, H); x.fillStyle = css('--on-sky'); x.textBaseline = 'alphabetic';
  return { cv, x };
}
function fit(x, text, font, size, max) { do { x.font = font.replace('$', size); size -= 2; } while (x.measureText(text).width > max && size > 20); return text; }
async function out(cv, name) {
  const blob = await new Promise((r) => { cv.toBlob(r, 'image/png'); }); const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer:coarse)').matches) {
    try { await navigator.share({ files: [file] }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancel'; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'saved';
}
export async function shareDay({ bits, date, title, queue }) {
  const { cv, x } = await base(); const off = hoursOff(bits);
  x.font = '600 38px "Fixel Text"'; x.fillText(`${title}, ${dateStr(date)}`, 80, 118);
  fit(x, off ? `${dur(off * 60)} ${t('kTotal')}` : t('factClean'), '800 $px "Fixel Display"', 92, W - 160);
  x.fillText(off ? `${dur(off * 60)} ${t('kTotal')}` : t('factClean'), 76, 212);
  const list = intervals(bits).filter((s) => s.state === '1').map((s) => `${hhmm(s.from)}–${hhmm(s.to)}`).join('   ');
  if (list) { fit(x, list, '600 $px "Fixel Text"', 40, W - 160); x.fillText(list, 80, 276); }
  const [d, tx] = await Promise.all([fontData('fixel-display-latin-800-normal.woff2'), fontData('fixel-text-latin-600-normal.woff2')]);
  let svg = house(bits, { queue }).replace(/var\((--[\w-]+)\)/g, (_, v) => css(v).replace(/"/g, "'"));
  svg = svg.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="1220" height="1650" `)
    .replace('<style>', `<style>@font-face{font-family:'Fixel Display';font-weight:800;src:url(${d})}@font-face{font-family:'Fixel Text';font-weight:600;src:url(${tx})}`);
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await img.decode();
  const [vw, vh] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg).slice(1).map(Number); const h = 990; const w = (h * vw) / vh;
  x.drawImage(img, (W - w) / 2, H - h, w, h);
  return out(cv, `svitlo-${date}.png`);
}
export async function shareStats({ me, queue }) {
  const { cv, x } = await base(); const r = me.rows; const n = r.length; const d = (s) => dateStr(s, { day: 'numeric', month: 'short' });
  x.font = '600 38px "Fixel Text"'; x.fillText(`${t('queue', { q: queue })}, ${d(r[0].date)}–${d(r[n - 1].date)}`, 80, 118);
  x.font = '800 200px "Fixel Display"'; x.fillText(`${num(me.total)} ${t('hour')}`, 68, 310);
  x.font = '600 46px "Fixel Text"'; x.fillText(`${t('kTotal')}, ${num((me.total / n / 24) * 100, 0)} %`, 80, 404);
  const max = Math.max(8, ...r.map((v) => v.hours)); const y0 = 1010; const h = 540; const bw = (W - 160) / n;
  const g = x.createLinearGradient(80, 0, W - 80, 0); g.addColorStop(0, css('--g1')); g.addColorStop(0.55, css('--g2')); g.addColorStop(1, css('--g3'));
  const panel = css('--page'); x.fillStyle = panel; x.globalAlpha = 0.86; x.beginPath(); x.roundRect(48, y0 - h - 40, W - 96, h + 118, 36); x.fill(); x.globalAlpha = 1;
  r.forEach((v, i) => {
    const bh = (v.hours / max) * h; const w = Math.max(3, bw * 0.78); const px = 80 + i * bw;
    x.fillStyle = g; x.beginPath(); if (bh) x.roundRect(px, y0 - bh, w, bh, [Math.min(8, w / 2, bh), Math.min(8, w / 2, bh), 0, 0]); x.fill();
  });
  x.fillStyle = css('--ink'); x.fillRect(80, y0, W - 160, 4); x.font = '400 30px "Fixel Text"';
  x.fillText(d(r[0].date), 80, y0 + 46); x.textAlign = 'right'; x.fillText(d(r[n - 1].date), W - 80, y0 + 46); x.textAlign = 'left'; x.fillStyle = css('--on-sky');
  [[`${num(me.avg)} ${t('hour')}`, t('kAvg')], [`${num(me.longest)} ${t('hour')}`, t('kLong')], [`${me.clean}`, t('kCleanS')]].forEach(([v, l], i) => {
    const px = 80 + i * 318; x.font = '800 62px "Fixel Display"'; x.fillText(v, px - 2, 1186);
    fit(x, l, '400 $px "Fixel Text"', 28, 300); x.fillText(l, px, 1232);
  });
  return out(cv, `svitlo-stats-${queue}.png`);
}
