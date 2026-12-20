// Общие помощники для генераторов задач.
import { getLang } from './i18n.js';

export const L = (ru, kk, en) => { const l = getLang(); return l === 'kk' ? kk : l === 'en' ? en : ru; };
export const R = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
export const frac = (n, d) => { const g = gcd(n, d) || 1; n /= g; d /= g; if (d < 0) { n = -n; d = -d; } return d === 1 ? String(n) : `${n}/${d}`; };
export const fmt = (x) => { const s = String(Math.round(x * 1000) / 1000); return getLang() === 'en' ? s : s.replace('.', ','); };
export const sg = (n) => (n >= 0 ? `+ ${n}` : `− ${-n}`);
export const U = { cm: () => L('см', 'см', 'cm'), dm: () => L('дм', 'дм', 'dm'), m: () => L('м', 'м', 'm'), km: () => L('км', 'км', 'km'), h: () => L('ч', 'сағ', 'h'), kmh: () => L('км/ч', 'км/сағ', 'km/h') };

// Выбор вида задачи: list = [[минУровень, максУровень, () => задача], ...].
// Вид может вернуть null (неудачные числа) — тогда пробуем ещё раз.
export function V(d, list) {
  let ok = list.filter(([lo, hi]) => d >= lo && d <= hi);
  // на лёгком уровне видов мало — добавляем виды следующего уровня, чтобы не было однообразия
  if (ok.length < 3) ok = list.filter(([lo, hi]) => d + 1 >= lo && d <= hi);
  for (let i = 0; i < 30; i++) { const t = pick(ok)[2](); if (t) return t; }
  return ok[0][2]();
}
// Имена: [родительный ru, местный kk, en]
export const NM = () => pick([['Аси', 'Асияда', 'Asya'], ['Тимура', 'Тимурда', 'Timur'], ['Айгерим', 'Айгерімде', 'Aigerim'], ['Данияра', 'Даниярда', 'Daniyar'], ['Мадины', 'Мадинада', 'Madina']]);
export const ITEMS = () => pick([['яблок', 'алма', 'apples'], ['карандашей', 'қарындаш', 'pencils'], ['марок', 'марка', 'stamps'], ['конфет', 'кәмпит', 'sweets']]);
