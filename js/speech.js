// Распознавание речи: ученик говорит ответ, мы превращаем слова в число.
// Работает через Web Speech API браузера. Мы ничего не записываем и не храним;
// но в Chrome сам браузер может отправлять звук на свой сервер для распознавания.

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const speechSupported = !!SR;

const UNITS = { 'ноль': 0, 'нуль': 0, 'один': 1, 'одна': 1, 'одну': 1, 'два': 2, 'две': 2, 'три': 3, 'четыре': 4, 'пять': 5, 'шесть': 6, 'семь': 7, 'восемь': 8, 'девять': 9, 'десять': 10, 'одиннадцать': 11, 'двенадцать': 12, 'тринадцать': 13, 'четырнадцать': 14, 'пятнадцать': 15, 'шестнадцать': 16, 'семнадцать': 17, 'восемнадцать': 18, 'девятнадцать': 19 };
const TENS = { 'двадцать': 20, 'тридцать': 30, 'сорок': 40, 'пятьдесят': 50, 'шестьдесят': 60, 'семьдесят': 70, 'восемьдесят': 80, 'девяносто': 90 };
const HUND = { 'сто': 100, 'двести': 200, 'триста': 300, 'четыреста': 400, 'пятьсот': 500, 'шестьсот': 600, 'семьсот': 700, 'восемьсот': 800, 'девятьсот': 900 };
const DEN = { 'вторых': 2, 'вторая': 2, 'половина': 2, 'третьих': 3, 'треть': 3, 'третья': 3, 'четвёртых': 4, 'четвертых': 4, 'четверть': 4, 'пятых': 5, 'пятая': 5, 'шестых': 6, 'шестая': 6, 'седьмых': 7, 'седьмая': 7, 'восьмых': 8, 'восьмая': 8, 'девятых': 9, 'девятая': 9, 'десятых': 10, 'десятая': 10 };

export function wordsToAnswer(text) {
  let t = text.toLowerCase().replace(/ё/g, 'е').replace(/[.!?]/g, ' ').trim();
  // уже цифрами: «36», «-4», «3/5», «2,5»
  const direct = t.replace(/\s+/g, '').replace(/минус/g, '-').replace(/запятая|целых/g, ',');
  if (/^-?\d+([.,]\d+)?(\/\d+)?$/.test(direct)) return direct;
  if (/больше/.test(t)) return '>'; if (/меньше/.test(t)) return '<'; if (/равно/.test(t)) return '=';
  const words = t.split(/\s+/);
  let out = '', num = null, acc = 0;
  const flush = () => { if (num !== null) { out += String(acc); num = null; acc = 0; } };
  for (const w of words) {
    if (/^-?\d+$/.test(w)) { flush(); out += w; continue; }
    if (w === 'минус') { flush(); out += '-'; continue; }
    if (w === 'запятая' || w === 'целых' || w === 'целая') { flush(); out += ','; continue; }
    if (w === 'дробь' || w === 'делить' || w === 'на' || w === 'разделить') { flush(); if (!out.endsWith('/')) out += '/'; continue; }
    if (w in DEN) { flush(); out += '/' + DEN[w]; continue; }
    if (w === 'тысяча' || w === 'тысячи' || w === 'тысяч') { acc = (num === null ? 1 : acc) * 1000; num = 1; continue; }
    const v = UNITS[w] ?? TENS[w] ?? HUND[w];
    if (v !== undefined) { acc += v; num = 1; continue; }
  }
  flush();
  // «две целых пять десятых» → 2,5
  out = out.replace(/,(\d+)\/(10|100)$/, ',$1');
  return out.replace(/,$/, '').replace(/\/+/g, '/');
}

export function listen(lang = 'ru-RU') {
  return new Promise((resolve, reject) => {
    if (!SR) return reject(new Error('unsupported'));
    const r = new SR();
    r.lang = lang; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e) => resolve(e.results[0][0].transcript);
    r.onerror = (e) => reject(new Error(e.error));
    r.onend = () => resolve('');
    r.start();
  });
}
