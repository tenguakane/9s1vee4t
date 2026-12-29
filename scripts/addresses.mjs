// Збирає довідник «адреса → черга» для Дніпропетровської області у data/addr/.
// Джерело: відкрита база проєкту Koly (MIT), гілка houses-cache:
// вулиці й будинки з пошуку на сайтах ДТЕК і YASNO.
//
// Запуск:  node scripts/addresses.mjs
import { gunzipSync } from 'node:zlib';
import { mkdir, writeFile, rm } from 'node:fs/promises';

const BASE = 'https://raw.githubusercontent.com/vkardin/koly/houses-cache/cache/';
const OUT = new URL('../data/addr/', import.meta.url);

// Великі міста лежать в окремих файлах, решта населених пунктів — у спільному.
const OWN_FILE = { 'дніпро': 'dnipro', 'кривий ріг': 'kryvyi-rih', 'кам’янське': 'kamianske' };

async function load(name) {
  const res = await fetch(BASE + name);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return JSON.parse(gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8'));
}

const SMALL = new Set(['вулиця', 'провулок', 'проспект', 'бульвар', 'площа', 'тупик', 'узвіз', 'проїзд',
  'шосе', 'набережна', 'алея', 'мікрорайон', 'квартал', 'вул.', 'пров.', 'просп.', 'імені', 'та', 'і', 'й', 'на', 'масив']);
function title(s) {
  const words = s.split(' ').map((w) =>
    SMALL.has(w) || /^\d/.test(w) ? w : w.replace(/(^|[-«"(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()));
  const out = words.join(' ');
  return out.charAt(0).toUpperCase() + out.slice(1);
}

const numeric = (a, b) => a.localeCompare(b, 'uk', { numeric: true });

const [dtek, cek] = await Promise.all([load('dtek-dnem.json.gz'), load('yasno-cek.json.gz')]);
const cities = new Map(); // місто → вулиця → "op:черга[+черга]" → [будинки]
let asOf = '';
let houses = 0;
for (const [op, db] of [['d', dtek], ['c', cek]]) {
  for (const [key, val] of Object.entries(db)) {
    if (!val.g?.length) continue;
    const [, city, street, house] = key.split('|');
    if (!city || !street || !house || /[a-z]/i.test(street)) continue;
    if (val.t > asOf) asOf = val.t;
    const streets = cities.get(city) ?? cities.set(city, new Map()).get(city);
    const groups = streets.get(street) ?? streets.set(street, new Map()).get(street);
    const q = `${op}${[...val.g].sort(numeric).join('+')}`;
    (groups.get(q) ?? groups.set(q, []).get(q)).push(house);
    houses += 1;
  }
}
if (houses < 20000) throw new Error(`Замало адрес (${houses}): джерело, схоже, змінилося. Довідник не чіпаю.`);

const files = {};
const index = { v: 1, asOf, houses, cities: {} };
for (const [city, streets] of [...cities].sort((a, b) => a[0].localeCompare(b[0], 'uk'))) {
  const file = OWN_FILE[city] ?? 'oblast';
  const name = title(city);
  const out = {};
  let n = 0;
  for (const [street, groups] of [...streets].sort((a, b) => a[0].localeCompare(b[0], 'uk'))) {
    out[title(street)] = Object.fromEntries([...groups].map(([q, list]) => {
      n += list.length;
      return [q, list.sort(numeric).join(',')];
    }));
  }
  (files[file] ??= {})[name] = out;
  index.cities[name] = [file, streets.size, n];
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await writeFile(new URL('index.json', OUT), JSON.stringify(index));
for (const [file, data] of Object.entries(files)) {
  await writeFile(new URL(`${file}.json`, OUT), JSON.stringify(data));
}
console.log(`Адрес: ${houses}, населених пунктів: ${cities.size}, дані станом на ${asOf}`);
