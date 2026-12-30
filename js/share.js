// Картинка для месенджерів: день або статистика.
import { hoursOff, intervals, hhmm } from './core.js';
import { dateStr, hrs, num, t } from './i18n.js';
import { donut } from './views.js';
import { monthHouse } from './month.js';

const W = 1080; const H = 1350;
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
async function base() {
  await Promise.all(['600 60px "Fixel Display"', '500 30px "Fixel Text"', '400 30px "Fixel Text"'].map((f) => document.fonts.load(f, 'Aя')));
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
/** Малює графік унизу картки, вписуючи його у висоту h і ширину maxW.
    Написи пише сам canvas: шрифти всередині SVG-картинки не завжди встигають завантажитися. */
async function drawing(x, code, h, maxW, bottom = 0) {
  const [vx, vy, vw, vh] = /viewBox="([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)"/.exec(code).slice(1).map(Number); const k = Math.min(h / vh, maxW / vw); const X = (W - vw * k) / 2; const Y = H - bottom - vh * k;
  const host = Object.assign(document.createElement('div'), { innerHTML: code, className: 'hero' }); host.style.cssText = `position:absolute;left:-9999px;top:0;width:${vw}px;color:${css('--on-sky')}`; document.body.append(host);
  const words = [...host.querySelectorAll('text')].map((e) => { const c = getComputedStyle(e); return { s: e.textContent, x: +e.getAttribute('x'), y: +e.getAttribute('y'), align: { middle: 'center', end: 'right' }[c.textAnchor] ?? 'left', fill: c.fill, font: `${c.fontWeight} ${parseFloat(c.fontSize) * k}px ${c.fontFamily}` }; });
  const own = getComputedStyle(host.firstElementChild); const val = (n) => own.getPropertyValue(n).trim() || css(n);
  const svg = code.replace(/<style>[^]*?<\/style>/, '').replace(/<text[^>]*>[^<]*<\/text>/g, '').replace(/var\((--[\w-]+)\)/g, (_, v) => val(v).replace(/"/g, "'"));
  host.remove();
  const pic = svg
    .replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(vw * k * 1.5)}" height="${Math.round(vh * k * 1.5)}" style="color:${css('--on-sky')}" `);
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pic)}`; await img.decode();
  x.drawImage(img, X, Y, vw * k, vh * k); x.save();
  for (const w of words) { x.font = w.font; x.fillStyle = w.fill; x.textAlign = w.align; x.fillText(w.s, X + (w.x - vx) * k, Y + (w.y - vy) * k); }
  x.restore();
}
export async function shareDay({ bits, date, title, queue }) {
  const { cv, x } = await base(); const off = hoursOff(bits);
  x.font = '500 38px "Fixel Text"'; x.fillText(`${title}, ${dateStr(date)}, ${t('queueShort', { q: queue })}`, 80, 118);
  fit(x, off ? `${hrs(off)} ${t('kTotal')}` : t('factClean'), '600 $px "Fixel Display"', 92, W - 160);
  x.fillText(off ? `${hrs(off)} ${t('kTotal')}` : t('factClean'), 76, 212);
  const list = intervals(bits).filter((s) => s.state === '1').map((s) => `${hhmm(s.from)}–${hhmm(s.to)}`).join('   ');
  if (list) { fit(x, list, '500 $px "Fixel Text"', 40, W - 160); x.fillText(list, 80, 276); }
  await drawing(x, donut(bits, title, null), 930, W, 70);
  return out(cv, `svitlo-${date}.png`);
}
export async function shareStats({ me, queue }) {
  const { cv, x } = await base(); const r = me.rows; const n = r.length; const d = (s) => dateStr(s, { day: 'numeric', month: 'short' });
  x.font = '500 38px "Fixel Text"'; x.fillText(`${t('queue', { q: queue })}, ${d(r[0].date)}–${d(r[n - 1].date)}`, 80, 118);
  x.font = '600 170px "Fixel Display"'; x.fillText(`${num(me.total)} ${t('hour')}`, 70, 278);
  x.font = '500 40px "Fixel Text"'; x.fillText(`${t('kTotal')}, ${num((me.total / n / 24) * 100, 0)} %`, 80, 340);
  await drawing(x, monthHouse(r, { queue, W: 620 }), 980, W - 90);
  return out(cv, `svitlo-stats-${queue}.png`);
}
