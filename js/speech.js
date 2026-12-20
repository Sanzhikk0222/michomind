// Распознавание речи: ученик говорит ответ, мы превращаем слова в число.
// Работает через Web Speech API браузера. Мы ничего не записываем и не храним;
// но в Chrome сам браузер может отправлять звук на свой сервер для распознавания.

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const speechSupported = !!SR;

// Слова-числа на трёх языках. «жүз», «hundred» умножают, «сто», «двести» прибавляют.
const UNITS = {
  'ноль': 0, 'нуль': 0, 'один': 1, 'одна': 1, 'одну': 1, 'два': 2, 'две': 2, 'три': 3, 'четыре': 4, 'пять': 5, 'шесть': 6, 'семь': 7, 'восемь': 8, 'девять': 9, 'десять': 10, 'одиннадцать': 11, 'двенадцать': 12, 'тринадцать': 13, 'четырнадцать': 14, 'пятнадцать': 15, 'шестнадцать': 16, 'семнадцать': 17, 'восемнадцать': 18, 'девятнадцать': 19,
  'двадцать': 20, 'тридцать': 30, 'сорок': 40, 'пятьдесят': 50, 'шестьдесят': 60, 'семьдесят': 70, 'восемьдесят': 80, 'девяносто': 90,
  'сто': 100, 'двести': 200, 'триста': 300, 'четыреста': 400, 'пятьсот': 500, 'шестьсот': 600, 'семьсот': 700, 'восемьсот': 800, 'девятьсот': 900,
  'нөл': 0, 'бір': 1, 'екі': 2, 'үш': 3, 'төрт': 4, 'бес': 5, 'алты': 6, 'жеті': 7, 'сегіз': 8, 'тоғыз': 9, 'он': 10, 'жиырма': 20, 'отыз': 30, 'қырық': 40, 'елу': 50, 'алпыс': 60, 'жетпіс': 70, 'сексен': 80, 'тоқсан': 90,
  'zero': 0, 'oh': 0, 'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10, 'eleven': 11, 'twelve': 12, 'thirteen': 13, 'fourteen': 14, 'fifteen': 15, 'sixteen': 16, 'seventeen': 17, 'eighteen': 18, 'nineteen': 19,
  'twenty': 20, 'thirty': 30, 'forty': 40, 'fifty': 50, 'sixty': 60, 'seventy': 70, 'eighty': 80, 'ninety': 90,
};
const HUNDRED = new Set(['жүз', 'hundred']);
const THOUSAND = new Set(['тысяча', 'тысячи', 'тысяч', 'мың', 'thousand']);
const MINUS = new Set(['минус', 'minus', 'negative']);
const POINT = new Set(['запятая', 'целых', 'целая', 'бүтін', 'point']);
const SLASH = new Set(['дробь', 'делить', 'разделить', 'бөлу', 'бөлінген', 'over', 'divided']);
const SKIP = new Set(['на', 'by']); // «делить на», «divided by»
const DEN = { 'вторых': 2, 'половина': 2, 'третьих': 3, 'треть': 3, 'четвертых': 4, 'четверть': 4, 'пятых': 5, 'шестых': 6, 'седьмых': 7, 'восьмых': 8, 'девятых': 9, 'десятых': 10, 'сотых': 100,
  'half': 2, 'halves': 2, 'third': 3, 'thirds': 3, 'quarter': 4, 'quarters': 4, 'fourths': 4, 'fifths': 5, 'sixths': 6, 'sevenths': 7, 'eighths': 8, 'ninths': 9, 'tenths': 10 };

export function wordsToAnswer(text) {
  const t = text.toLowerCase().replace(/ё/g, 'е').replace(/[!?;:«»"]/g, ' ').replace(/\.(?!\d)/g, ' ').replace(/[−–—]/g, '-').trim();
  // уже цифрами: «36», «-4», «3/5», «2,5», «минус 4»
  const direct = t.replace(/\s+/g, '').replace(/минус|minus/g, '-').replace(/запятая|целых|point/g, ',');
  if (/^-?\d+([.,]\d+)?(\/\d+)?$/.test(direct)) return direct;
  // знак сравнения — только если в ответе нет чисел
  const hasNum = /\d/.test(t) || t.split(/\s+/).some((w) => w in UNITS);
  if (!hasNum) {
    if (/больше|үлкен|greater|bigger|more/.test(t)) return '>';
    if (/меньше|кіші|less|smaller/.test(t)) return '<';
    if (/равно|тең|equal/.test(t)) return '=';
  }
  // числа словами
  let out = '', cur = 0, total = 0, has = false;
  const flush = () => { if (has) { out += String(total + cur); cur = 0; total = 0; has = false; } };
  for (const w of t.split(/[\s-]+/).filter(Boolean)) {
    if (/^\d+([.,]\d+)?$/.test(w)) { flush(); out += w; continue; }
    if (MINUS.has(w)) { flush(); if (!out) out = '-'; continue; }
    if (POINT.has(w)) { flush(); out += ','; continue; }
    if (SLASH.has(w)) { flush(); if (!out.endsWith('/')) out += '/'; continue; }
    if (SKIP.has(w)) continue;
    if (w in DEN) { flush(); if (!out || /[-,/]$/.test(out)) out += '1'; out += '/' + DEN[w]; continue; }
    if (HUNDRED.has(w)) { cur = (cur || 1) * 100; has = true; continue; }
    if (THOUSAND.has(w)) { total += (cur || 1) * 1000; cur = 0; has = true; continue; }
    if (w in UNITS) {
      const v = UNITS[w];
      // «двадцать пять», «сто двадцать», «он бес» — одно число; «пять шесть» — два
      const join = has && ((cur === 0 && total > 0) || (cur >= 100 && cur % 100 === 0 && v < 100) || (cur >= 10 && cur % 10 === 0 && v < 10));
      if (join) { cur += v; continue; }
      flush(); cur = v; has = true; continue;
    }
  }
  flush();
  // «две целых пять десятых» → 2,5
  out = out.replace(/,(\d+)\/(10|100)$/, ',$1');
  return out.replace(/,$/, '').replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
}

let active = null;
export const isListening = () => !!active;
export function stopListening() { try { active?.stop(); } catch {} }

export function listen(lang = 'ru-RU') {
  return new Promise((resolve, reject) => {
    if (!SR) return reject(new Error('unsupported'));
    if (active) { stopListening(); return resolve(''); } // повторное нажатие — остановить
    const r = new SR();
    r.lang = lang; r.interimResults = false; r.continuous = false; r.maxAlternatives = 3;
    let done = false, best = '';
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); active = null; fn(v); };
    r.onresult = (e) => {
      // берём вариант, который лучше всего превращается в число
      const alts = [...e.results[0]].map((x) => x.transcript.trim());
      best = alts.find((a) => /\d/.test(wordsToAnswer(a))) || alts[0] || '';
      finish(resolve, best);
    };
    r.onerror = (e) => finish(e.error === 'no-speech' || e.error === 'aborted' ? resolve : reject, e.error === 'no-speech' || e.error === 'aborted' ? '' : new Error(e.error));
    r.onend = () => finish(resolve, best);
    const timer = setTimeout(() => stopListening(), 9000);
    try { r.start(); active = r; } catch (err) { finish(reject, new Error('start')); }
  });
}
