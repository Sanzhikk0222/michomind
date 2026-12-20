// Связь с Supabase. Ключ публичный (publishable): таблицы закрыты RLS,
// доступ только через функции mm_*, которые проверяют токен сессии.
const URL = 'https://bmneusjjyehnqampgmji.supabase.co';
const KEY = 'sb_publishable_FOyNmha3hGj53LnizssGQA_BgF4oFYx';

const ERR = {
  nick_invalid: 'Ник: 3–24 символа, латиница, цифры или _',
  pass_short: 'Пароль слишком короткий',
  class_not_found: 'Такого кода класса нет. Спроси учителя или введи MM-DEMO',
  nick_taken: 'Этот ник в классе уже занят',
  bad_login: 'Неверный код класса, ник или пароль',
  no_session: 'Сессия закончилась, войди ещё раз',
  grade_invalid: 'Класс должен быть от 1 до 11',
};

export async function rpc(fn, args) {
  const r = await fetch(`${URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (!r.ok) {
    const code = (data && data.message) || 'error';
    const e = new Error(ERR[code] || 'Нет связи с сервером. Попробуй ещё раз.');
    e.code = code; throw e;
  }
  return data;
}
