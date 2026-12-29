// Список тем. Кольори — у css/themes.css під тими самими іменами.
// [назва українською, русское название]
export const LIGHT = {
  'glass-day': ['Скло: день', 'Стекло: день'], 'glass-dawn': ['Скло: світанок', 'Стекло: рассвет'],
  sun: ['Сонце', 'Солнце'], sky: ['Небо', 'Небо'], mint: ['М’ята', 'Мята'], peach: ['Персик', 'Персик'], lilac: ['Бузок', 'Сирень'], paper: ['Папір', 'Бумага'],
};
export const DARK = {
  'glass-night': ['Скло: ніч', 'Стекло: ночь'], 'glass-aurora': ['Скло: сяйво', 'Стекло: сияние'], 'glass-ember': ['Скло: захід', 'Стекло: закат'], 'glass-smoke': ['Скло: дим', 'Стекло: дым'],
  night: ['Синя ніч', 'Синяя ночь'], black: ['Чорна', 'Чёрная'], graphite: ['Графіт', 'Графит'], candle: ['Свічка', 'Свеча'], forest: ['Хвоя', 'Хвоя'], plum: ['Слива', 'Слива'],
  cherry: ['Вишня', 'Вишня'], polar: ['Сяйво', 'Сияние'], neon: ['Неон', 'Неон'], copper: ['Мідь', 'Медь'], red: ['Червоне світло', 'Красный свет'], mono: ['Монохром', 'Монохром'],
};
/** Маленький приклад: чотири вікна й риска «зараз» у кольорах теми. */
export function sample(id) {
  const w = (x, y, on) => `<rect x="${x}" y="${y}" width="15" height="18" fill="var(--${on ? 'lit' : 'dark'})" stroke="var(--${on ? 'lit' : 'dark'}-frame)"/>`;
  return `<span class="pic" data-theme="${id}"><svg viewBox="0 0 132 78" aria-hidden="true"><rect x="68" y="14" width="54" height="64" fill="var(--facade)"/><rect x="65" y="10" width="60" height="5" fill="var(--roof)"/>${w(76, 22, 1)}${w(99, 22, 1)}${w(76, 48, 0)}${w(99, 48, 1)}<rect x="10" y="14" width="42" height="9" rx="1.5" fill="var(--on-sky)"/><rect x="10" y="29" width="28" height="5" rx="1" fill="var(--on-sky)" opacity=".7"/><rect x="10" y="56" width="24" height="13" rx="2" fill="var(--plate)"/></svg></span>`;
}
