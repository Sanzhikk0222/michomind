import { GRADES, TOPICS, CHAPTERS, check } from './curriculum.js';
import { rpc } from './db.js';
import { listen, wordsToAnswer, speechSupported, isListening } from './speech.js';
import { LANGS, setLang, getLang, t, nm, chat } from './i18n.js';

/* ---------- состояние ---------- */
const KEY = 'michomind.v1';
let S = load();
function load() { let s; try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { s = {}; } s.mastery ||= {}; s.tests ||= []; s.xp ||= 0; s.days ||= []; s.profile ||= {}; s.solved ||= 0; s.lang ||= 'ru'; return s; }
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
function fresh(keep = {}) { localStorage.removeItem(KEY); S = load(); Object.assign(S, keep); save(); }
setLang(S.lang);

const $ = (q, el = document) => el.querySelector(q);
const GR = (n) => (getLang() === 'en' ? `Grade ${n}` : `${n} ${t('grade')}`);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const BK = (w, cls = '') => `<img class="bk ${cls}" src="assets/baursak.svg" width="${w}" height="${Math.round(w * 34 / 46)}" alt="">`;
const pct = (p) => Math.round(p * 100);
const today = () => new Date().toISOString().slice(0, 10);
const TT = (id) => nm(id, TOPICS[id].title);
const CT = (id) => nm(id, CHAPTERS[id].title);
const isPhone = () => matchMedia('(max-width: 760px)').matches;
const SPEECH = () => ({ ru: 'ru-RU', kk: 'kk-KZ', en: 'en-US' }[getLang()]);

function ring(p, size = 48, color, label) {
  const r = size / 2 - 4, c = 2 * Math.PI * r, col = color || (p >= .85 ? 'var(--teal)' : p >= .4 ? 'var(--blue)' : 'var(--rose)');
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="4"/>
  <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 ${size / 2} ${size / 2})" style="transition:stroke-dashoffset 1s var(--ease)"/>
  <text x="50%" y="50%" dy=".35em" text-anchor="middle" fill="#EEF2FF" font-family="Montserrat" font-weight="800" font-size="${size * .26}">${label ?? pct(p)}</text></svg>`;
}

/* ---------- модель знаний (BKT) ---------- */
const BKT = { slip: .1, guess: .05, learn: .2 };
function prior(id) { const tp = TOPICS[id], g = S.profile.grade || tp.grade; if ((S.profile.weak || []).includes(id)) return .1; return tp.grade < g ? .55 : .15; }
const pOf = (id) => S.mastery[id]?.p ?? prior(id);
function bkt(id, ok, w = 1) {
  const m = S.mastery[id] ||= { p: prior(id), attempts: 0, correct: 0 };
  const p = m.p, { slip, guess, learn } = BKT;
  const post = ok ? p * (1 - slip) / (p * (1 - slip) + (1 - p) * guess) : p * slip / (p * slip + (1 - p) * (1 - guess));
  const mid = p + (post - p) * w;
  m.p = Math.min(.99, mid + (1 - mid) * learn * w * (ok ? 1 : .3));
  m.attempts++; if (ok) m.correct++; m.last = Date.now();
  if (!S.days.includes(today())) S.days.push(today());
  save(); queueSync();
}
const lastOf = (m) => typeof m.last === 'number' ? m.last : Date.parse(m.last);
function memory(id) { const m = S.mastery[id]; if (!m || !m.attempts) return null; const days = (Date.now() - lastOf(m)) / 864e5; return m.p * Math.exp(-days / (1.5 + m.correct * .7)); }

/* ---------- синхронизация (с очередью для офлайна) ---------- */
let syncT;
function queueSync() { if (!S.token || S.role !== 'student') return; S.dirty = true; save(); clearTimeout(syncT); syncT = setTimeout(sync, 1200); }
async function sync() {
  if (!S.dirty || !S.token || !navigator.onLine) return;
  const items = {}; for (const [k, v] of Object.entries(S.mastery)) items[k] = { p: v.p, attempts: v.attempts, correct: v.correct };
  try { await rpc('mm_save_mastery', { p_token: S.token, p_items: items }); S.dirty = false; save(); } catch (e) { if (e.code === 'no_session') logout(true); }
}
addEventListener('online', sync);

/* ---------- мелочи ---------- */
function toast(msg, ms = 2600) { const el = document.createElement('div'); el.className = 'toast gl'; el.textContent = msg; document.body.append(el); setTimeout(() => el.remove(), ms); }
function burst(el) {
  const r = el.getBoundingClientRect(), cols = ['#5EEAD4', '#8FB0FF', '#FFCF85', '#FF9AA8', '#B9A2FF', '#f2b33d'];
  for (let i = 0; i < 22; i++) { const b = document.createElement('i'); b.className = 'burst'; b.style.left = r.left + r.width / 2 + 'px'; b.style.top = r.top + r.height / 2 + 'px'; b.style.background = pick(cols); const a = Math.random() * 6.28, d = 60 + Math.random() * 120; b.style.setProperty('--dx', Math.cos(a) * d + 'px'); b.style.setProperty('--dy', Math.sin(a) * d - 40 + 'px'); document.body.append(b); setTimeout(() => b.remove(), 950); }
}
const TILTS = [-.9, .7, -.5, 1, -.7, .5, -1.1, .4];
function applyTilt(root) {
  const fine = matchMedia('(hover: hover)').matches;
  $$('.gl', root).forEach((el, i) => {
    if (el.dataset.t === '0' || el.dataset.tilted) return; el.dataset.tilted = 1;
    let base = el.dataset.t ? Number(el.dataset.t) : TILTS[i % TILTS.length]; if (isPhone()) base *= .5;
    el.style.setProperty('--tilt', base + 'deg'); el.classList.add('tilt');
    if (!fine) return;
    const k = el.offsetWidth > 600 ? .5 : 1;
    el.addEventListener('mousemove', (e) => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      el.style.setProperty('--ry', (x * 5 * k).toFixed(2) + 'deg'); el.style.setProperty('--rx', (-y * 5 * k).toFixed(2) + 'deg');
      el.style.setProperty('--tilt', (base * .35).toFixed(2) + 'deg'); el.style.setProperty('--mx', (x + .5) * 100 + '%'); el.style.setProperty('--my', (y + .5) * 100 + '%');
    });
    el.addEventListener('mouseleave', () => { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); el.style.setProperty('--tilt', base + 'deg'); });
  });
}

/* ---------- шапка, языки, нижнее меню ---------- */
const langs = () => `<div class="langs" role="group" aria-label="${t('lang')}">${LANGS.map(([k, l]) => `<button data-lang="${k}" class="${getLang() === k ? 'on' : ''}" aria-pressed="${getLang() === k}">${l}</button>`).join('')}</div>`;
const ICO = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  map: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="8" r="2.5"/><circle cx="9" cy="18" r="2.5"/><path d="M8.5 6.3l7 1.3M16.5 10l-5.7 6M6.5 8.5l2 7"/>',
  review: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/><path d="M12 8v4l3 2"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
};
const svgI = (k) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICO[k]}</svg>`;
function topbar(name) {
  const logo = (href) => `<a class="logo" href="${href}"><img class="logo-mark" src="assets/logo.svg" width="44" height="41" alt=""><span>Micho<em>Mind</em></span></a>`;
  if (name === 'hello') return `<div class="top"><nav class="bar gl" data-t="0">${logo('#/')}<div class="sp"></div>${langs()}</nav></div>`;
  if (!S.role) return `<div class="top"><nav class="bar gl" data-t="0">${logo('#/')}
    <div class="links"><a href="#/?s=themes">${t('nav_topics')}</a><a href="#/?s=how">${t('nav_how')}</a><a href="#/?s=school">${t('nav_school')}</a></div>
    <div class="sp"></div>${langs()}<button class="signin" onclick="location.hash='#/login'">${t('signin')}</button></nav></div>`;
  if (S.role === 'teacher') return `<div class="top"><nav class="bar gl" data-t="0">${logo('#/teacher')}
    <div class="links"><a class="on" href="#/teacher">${t('class_n')} ${esc(S.classCode)}</a></div><div class="sp"></div>${langs()}<button class="signin" data-act="logout">${t('logout')}</button></nav></div>`;
  const L = ['home', 'map', 'review', 'profile'];
  const who = S.profile.name || S.nick || 'G';
  return `<div class="top"><nav class="bar gl" data-t="0">${logo('#/home')}
    <div class="links">${L.map((k) => `<a class="${name === k ? 'on' : ''}" href="#/${k}">${t('nav_' + k)}</a>`).join('')}</div>
    <div class="sp"></div><span class="pill hide-s">✦ <b>${S.xp}</b> ${t('xp')}</span>${langs()}
    ${S.role === 'guest' ? `<button class="signin hide-s" onclick="location.hash='#/login'">${t('save_progress')}</button>` : ''}
    <button class="ava" onclick="location.hash='#/profile'" aria-label="${t('nav_profile')}">${esc(who[0].toUpperCase())}</button></nav></div>`;
}
function tabbar(name) {
  if (!S.role || S.role === 'teacher' || ['hello', 'learn', 'test', 'login'].includes(name)) return '';
  return `<nav class="tabbar gl" data-t="0">${['home', 'map', 'review', 'profile'].map((k) => `<a class="${name === k ? 'on' : ''}" href="#/${k}">${svgI(k)}<span>${t('tab_' + k)}</span></a>`).join('')}</nav>`;
}

/* ---------- ЛЕНДИНГ ---------- */
const FANQ = {
  ru: ['Закрась 3/5', 'Где −2?', '15% от 240', 'Найди гипотенузу', 'sin 30° = ?'],
  kk: ['3/5 бөлігін боя', '−2 қайда?', '240-тың 15%-ы', 'Гипотенузаны тап', 'sin 30° = ?'],
  en: ['Shade 3/5', 'Where is −2?', '15% of 240', 'Find the hypotenuse', 'sin 30° = ?'],
};
const FANV = [
  [2, '#8FB0FF', `<svg viewBox="0 0 160 110"><g transform="translate(12,26)">${[0, 1, 2, 3, 4].map((i) => `<rect x="${i * 28}" y="0" width="24" height="58" rx="6" fill="${i < 3 ? '#8FB0FF' : 'rgba(255,255,255,.09)'}"/>`).join('')}</g></svg>`],
  [6, '#FF9AA8', `<svg viewBox="0 0 160 110"><line x1="8" y1="52" x2="152" y2="52" stroke="#6F7BA3" stroke-width="2" stroke-linecap="round"/>${[-3, -2, -1, 0, 1, 2, 3].map((v, i) => `<line x1="${14 + i * 22}" y1="46" x2="${14 + i * 22}" y2="58" stroke="#6F7BA3" stroke-width="2"/><text x="${14 + i * 22}" y="80" text-anchor="middle" fill="#A3AED0" font-size="12" font-family="JetBrains Mono">${v}</text>`).join('')}<circle cx="36" cy="52" r="9" fill="#FF9AA8"/></svg>`],
  [6, '#5EEAD4', `<svg viewBox="0 0 160 110"><circle cx="80" cy="55" r="40" fill="none" stroke="rgba(255,255,255,.09)" stroke-width="14"/><circle cx="80" cy="55" r="40" fill="none" stroke="#5EEAD4" stroke-width="14" stroke-linecap="round" stroke-dasharray="${2 * Math.PI * 40 * .15} 999" transform="rotate(-90 80 55)"/><text x="80" y="63" text-anchor="middle" fill="#EEF2FF" font-family="Montserrat" font-weight="800" font-size="24">36</text></svg>`],
  [8, '#B9A2FF', `<svg viewBox="0 0 160 110"><path d="M40 92 L40 14 L132 92 Z" fill="rgba(185,162,255,.16)" stroke="#B9A2FF" stroke-width="2.5" stroke-linejoin="round"/><rect x="40" y="80" width="12" height="12" fill="none" stroke="#B9A2FF" stroke-width="2"/><text x="26" y="58" fill="#A3AED0" font-family="JetBrains Mono" font-size="14">3</text><text x="82" y="108" fill="#A3AED0" font-family="JetBrains Mono" font-size="14">4</text><text x="92" y="46" fill="#EEF2FF" font-family="Montserrat" font-weight="800" font-size="18">?</text></svg>`],
  [10, '#FFCF85', `<svg viewBox="0 0 160 110"><line x1="8" y1="55" x2="152" y2="55" stroke="rgba(255,255,255,.14)"/><path d="${Array.from({ length: 61 }, (_, i) => `${i ? 'L' : 'M'}${(10 + i * 2.33).toFixed(1)} ${(55 - 34 * Math.sin(i / 60 * 2 * Math.PI)).toFixed(1)}`).join(' ')}" fill="none" stroke="#FFCF85" stroke-width="3" stroke-linecap="round"/><circle cx="21.6" cy="38" r="6" fill="#FF9AA8"/></svg>`],
];
function vLanding(_, q) {
  const arc = [[34, -7], [10, -3.5], [0, 0], [10, 3.5], [34, 7]];
  setTimeout(() => { const s = new URLSearchParams(q).get('s'); if (s) document.getElementById(s)?.scrollIntoView({ behavior: 'smooth' }); }, 60);
  return `<section class="hero rise">
    <h1 style="--i:0">${t('hero_h1a')}<span class="hl">${t('hero_hl')}</span>${t('hero_h1b')}</h1>
    <p style="--i:1">${t('hero_p')}</p>
    <div class="ctas" style="--i:2"><button class="btn big teal" onclick="location.hash='#/login?as=student'">${t('im_student')}</button><button class="btn big ghost" onclick="location.hash='#/login?as=teacher'">${t('im_teacher')}</button></div>
    <div class="badges" style="--i:3">${['b1', 'b2', 'b3', 'b4'].map((b) => `<span class="pill">${t(b)}</span>`).join('')}</div>
  </section>
  <div class="fan" aria-hidden="true">${FANV.map(([g, col, svg], i) => `<div class="fc" style="--i:${i};--k:${i - 2};--y:${arc[i][0]}px;--rz:${arc[i][1]}deg;--c:${col}"><div class="fci"><span class="fchip"><i></i>${GR(g)}</span>${svg}<div class="fq">${FANQ[getLang()][i]}</div></div></div>`).join('')}</div>
  <section class="sec" id="how"><h2>${t('how_h')}</h2><p class="lead">${t('how_p')}</p>
    <div class="steps">${[1, 2, 3].map((i) => `<div class="card gl"><div class="num">${i}</div><h3>${t(`s${i}h`)}</h3><p class="mute">${t(`s${i}p`)}</p></div>`).join('')}</div></section>
  <section class="sec" id="themes"><h2>${t('themes_h')}</h2><p class="lead">${t('themes_p')}</p>
    <div class="grades">${GRADES.map((g) => `<a class="g gl" href="#/login?as=student"><b>${g.n}</b><span>${g.chapters.reduce((a, c) => a + c.topics.length, 0)} ${t('topics_n')}</span></a>`).join('')}</div></section>
  <section class="sec"><div class="duo"><div><div class="eyebrow">${t('pet_eb')}</div><h2 class="duo-h">${t('pet_h')}</h2><p class="mute duo-p">${t('pet_p')}</p></div>
    <div class="card gl duo-card">${BK(170, 'bob')}<div class="bubble"><b class="who">${t('chat_title').toUpperCase()}</b>${t('pet_bubble')}</div></div></div></section>
  <section class="sec" id="school"><h2>${t('school_h')}</h2><p class="lead">${t('school_p')}</p>
    <div style="text-align:center;margin-top:30px"><button class="btn" onclick="location.hash='#/login?as=teacher'">${t('create_class')}</button></div></section>
  <div class="foot">${t('foot')}</div>`;
}

/* ---------- ВХОД ---------- */
function vLogin(_, q) {
  const as = new URLSearchParams(q).get('as') === 'teacher' ? 'teacher' : 'student';
  return `<div class="auth">
   <div class="rise auth-hero"><div class="eyebrow" style="--i:0">${t('login_eb')}</div><h1 style="--i:1;margin-top:14px">${t('login_h')}</h1>
   <div class="auth-bk" style="--i:2">${BK(130, 'bob')}<div class="bubble gl" data-t="0"><b class="who">${t('chat_title').toUpperCase()}</b>${t('login_bub')} <b class="mono">MM-DEMO</b>.</div></div></div>
   <div class="card gl auth-card" data-t="-1.2"><div class="tabs"><button data-tab="student" class="${as === 'student' ? 'on' : ''}">${t('tab_student')}</button><button data-tab="teacher" class="${as === 'teacher' ? 'on' : ''}">${t('tab_teacher')}</button></div><div id="authform"></div></div></div>`;
}
function authForm(tab, mode) {
  const f = $('#authform'); if (!f) return;
  if (tab === 'student') f.innerHTML = `<h2 class="af-h">${mode === 'new' ? t('new_acc') : t('st_login')}</h2>
    <label class="field"><span>${t('f_code')}</span><input class="inp mono" id="f-code" value="${esc(S.lastClass || '')}" placeholder="MM-DEMO" autocomplete="off" autocapitalize="characters"></label>
    <label class="field"><span>${t('f_nick')}</span><input class="inp" id="f-nick" placeholder="sky_pilot" autocomplete="username" autocapitalize="none"></label>
    <label class="field"><span>${t('f_pass')}</span><input class="inp" id="f-pass" type="password" placeholder="${t('f_pass_ph')}" autocomplete="${mode === 'new' ? 'new-password' : 'current-password'}"></label>
    <div class="err" id="f-err"></div><button class="btn" style="width:100%" id="f-go">${mode === 'new' ? t('create_acc') : t('signin')}</button>
    <p class="small mute af-links"><a href="#" data-mode="${mode === 'new' ? 'in' : 'new'}" style="color:var(--blue)">${mode === 'new' ? t('have_acc') : t('create_acc')}</a><span>${t('forgot')}</span></p>
    <hr class="hr"><button class="btn ghost" style="width:100%" id="f-guest">${t('guest')}</button>
    <p class="small mute2" style="text-align:center;margin-top:12px">${t('privacy')}</p>`;
  else f.innerHTML = `<h2 class="af-h">${mode === 'new' ? t('t_create') : t('t_login')}</h2>
    ${mode === 'new' ? `<label class="field"><span>${t('t_name')}</span><input class="inp" id="f-nick"></label>` : `<label class="field"><span>${t('f_code')}</span><input class="inp mono" id="f-code" placeholder="AB3K9Z" autocapitalize="characters"></label>`}
    <label class="field"><span>${t('t_pass')}</span><input class="inp" id="f-pass" type="password" placeholder="${t('t_pass_ph')}"></label>
    <div class="err" id="f-err"></div><button class="btn" style="width:100%" id="f-go">${mode === 'new' ? t('t_go_new') : t('signin')}</button>
    <p class="small mute" style="margin-top:16px"><a href="#" data-mode="${mode === 'new' ? 'in' : 'new'}" style="color:var(--blue)">${mode === 'new' ? t('t_have') : t('t_new')}</a></p>
    <p class="small mute2" style="margin-top:14px">${t('t_parent')}</p>`;
  $$('[data-mode]', f).forEach((a) => a.onclick = (e) => { e.preventDefault(); authForm(tab, a.dataset.mode); });
  const go = async () => {
    const v = (id) => $('#' + id)?.value.trim() ?? '', err = $('#f-err'), btn = $('#f-go'); err.textContent = ''; btn.disabled = true;
    try {
      const lang = S.lang;
      if (tab === 'student') {
        const code = v('f-code').toUpperCase(), nick = v('f-nick').toLowerCase(), pass = $('#f-pass').value;
        const tok = await rpc(mode === 'new' ? 'mm_register' : 'mm_login', { p_class: code, p_nick: nick, p_pass: pass });
        const keep = S.role === 'guest' ? { mastery: S.mastery, profile: S.profile, xp: S.xp, days: S.days, tests: S.tests, solved: S.solved, onboarded: S.onboarded } : {};
        fresh({ ...keep, lang, token: tok, role: 'student', nick, classCode: code, lastClass: code });
        if (mode !== 'new') { const me = await rpc('mm_me', { p_token: tok }); for (const [k, m] of Object.entries(me.mastery || {})) S.mastery[k] = { p: m.p, attempts: m.attempts, correct: m.correct, last: Date.parse(m.last) }; if (me.grade) { S.profile.grade = me.grade; S.profile.weak = me.weak; S.profile.minutes = me.minutes; S.onboarded = true; } S.tests = (me.tests || []).map((x) => ({ chapter: x.chapter, score: x.score, total: x.total })); }
        else if (S.onboarded) { await rpc('mm_save_profile', { p_token: tok, p_grade: S.profile.grade, p_weak: S.profile.weak || [], p_minutes: S.profile.minutes || 15 }); queueSync(); }
        save(); location.hash = S.onboarded ? '#/home' : '#/hello';
      } else if (mode === 'new') { const r = await rpc('mm_teacher_create', { p_nick: v('f-nick'), p_pass: $('#f-pass').value }); fresh({ lang, token: r.token, role: 'teacher', classCode: r.code }); location.hash = '#/teacher'; }
      else { const code = v('f-code').toUpperCase(); const tok = await rpc('mm_teacher_login', { p_class: code, p_pass: $('#f-pass').value }); fresh({ lang, token: tok, role: 'teacher', classCode: code }); location.hash = '#/teacher'; }
    } catch (e) { err.textContent = e.message; btn.disabled = false; }
  };
  $('#f-go').onclick = go;
  $$('input', f).forEach((i) => i.onkeydown = (e) => { if (e.key === 'Enter') go(); });
  $('#f-guest') && ($('#f-guest').onclick = () => { S.role = 'guest'; save(); location.hash = S.onboarded ? '#/home' : '#/hello'; });
}
function afterLogin(_, q) {
  authForm(new URLSearchParams(q).get('as') === 'teacher' ? 'teacher' : 'student', 'in');
  $$('[data-tab]').forEach((b) => b.onclick = () => { $$('[data-tab]').forEach((x) => x.classList.toggle('on', x === b)); authForm(b.dataset.tab, 'in'); });
}

/* ---------- ОПРОС С ЛЕТАЮЩИМ БАУРСАКОМ ---------- */
const HELLO = { i: 0, d: {} };
const FLY = [[4, 40], [62, 70], [10, 90], [58, 30], [22, 60], [66, 80], [40, 20]];
function vHello() { HELLO.i = 0; HELLO.d = { ...S.profile, weak: [...(S.profile.weak || [])], minutes: S.profile.minutes || 15 }; return `<div class="hello"><div class="flyer" id="flyer">${BK(150)}<div class="say bubble gl" data-t="0" id="say"></div></div><div class="stage gl" data-t="-.8" id="stage"></div></div>`; }
function helloSteps() {
  const d = HELLO.d, n = esc(d.name || '');
  const opts = (arr, cur, cls = '') => `<div class="opts">${arr.map(([v, l]) => `<button class="opt ${cls} ${String(cur) === String(v) ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const single = (key, num) => () => $$('.opt').forEach((b) => b.onclick = () => { d[key] = num ? Number(b.dataset.v) : b.dataset.v; $$('.opt').forEach((x) => x.classList.toggle('on', x === b)); });
  return [
    { q: t('h0q'), body: `<h2>${t('h0h')}</h2><div class="two"><label class="field"><span>${t('h_name')}</span><input class="inp" id="h-name" maxlength="30" value="${n}" autocomplete="given-name"></label><label class="field"><span>${t('h_sur')}</span><input class="inp" id="h-sur" maxlength="40" value="${esc(d.surname || '')}" autocomplete="family-name"></label></div>`, ok: () => { d.name = $('#h-name').value.trim(); d.surname = $('#h-sur').value.trim(); return d.name ? '' : t('h_need_name'); } },
    { q: t('h1q', { n }), body: `<h2>${t('h1h')}</h2><input class="inp" id="h-bd" type="date" max="${today()}" value="${esc(d.birthday || '')}" style="max-width:280px;margin:24px auto 0;display:block">`, ok: () => { d.birthday = $('#h-bd').value; return ''; } },
    { q: t('h2q'), body: `<h2>${t('h2h')}</h2>${opts([['boy', t('boy')], ['girl', t('girl')], ['nosay', t('nosay')]], d.gender)}`, bind: single('gender'), ok: () => '' },
    { q: t('h3q'), body: `<h2>${t('h3h')}</h2>${opts(GRADES.map((g) => [g.n, g.n]), d.grade, 'g')}`, bind: single('grade', true), ok: () => d.grade ? '' : t('h_need_grade') },
    { q: t('h4q'), body: `<h2>${t('h4h')}</h2><p class="mute">${t('h4p')}</p><div class="chips">${GRADES.filter((g) => g.n <= d.grade && g.n >= d.grade - 2).reverse().map((g) => `<h4>${GR(g.n)}</h4><div class="opts" style="justify-content:flex-start;margin-top:0">${g.chapters.flatMap((c) => c.topics).map((tp) => `<button class="opt ${d.weak.includes(tp.id) ? 'on' : ''}" data-v="${tp.id}">${TT(tp.id)}</button>`).join('')}</div>`).join('')}</div>`, bind: () => $$('.opt').forEach((b) => b.onclick = () => { const i = d.weak.indexOf(b.dataset.v); i < 0 ? d.weak.push(b.dataset.v) : d.weak.splice(i, 1); b.classList.toggle('on'); }), ok: () => '' },
    { q: t('h5q'), body: `<h2>${t('h5h')}</h2>${opts([10, 15, 20, 30].map((m) => [m, `${m} ${t('min')}`]), d.minutes)}`, bind: single('minutes', true), ok: () => '' },
    { q: t('h6q', { n }), body: `<h2>${t('h6h')}</h2><p class="mute" style="margin-top:12px">${t('h6p')}</p>`, ok: () => '', last: true },
  ];
}
function helloStep() {
  const steps = helloSteps(), st = steps[HELLO.i], stage = $('#stage'); if (!stage) return;
  const [x, y] = FLY[HELLO.i % FLY.length], fl = $('#flyer'), ph = isPhone();
  fl.style.left = (ph ? (HELLO.i % 2 ? 6 : 0) : x) + '%'; fl.style.top = (ph ? 10 + (HELLO.i % 3) * 8 : y) + 'px';
  fl.style.transform = `rotate(${HELLO.i % 2 ? 6 : -6}deg)`; fl.classList.toggle('flip', !ph && x > 50);
  const say = $('#say'); say.innerHTML = `<b class="who">${t('chat_title').toUpperCase()}</b><span></span>`; const sp = say.querySelector('span'); let k = 0; clearInterval(HELLO.tw);
  const q = st.q.replace(/&amp;/g, '&');
  HELLO.tw = setInterval(() => { sp.textContent = q.slice(0, ++k); if (k >= q.length) clearInterval(HELLO.tw); }, 22);
  stage.innerHTML = `<div class="stepin"><div class="dots">${steps.map((_, i) => `<i class="${i <= HELLO.i ? 'on' : ''}"></i>`).join('')}</div>${st.body}<div class="err" id="h-err"></div>
   <div class="hello-btns">${HELLO.i ? `<button class="btn ghost" id="h-back">${t('back')}</button>` : ''}<button class="btn ${st.last ? 'teal big' : ''}" id="h-next">${st.last ? t('fly') : t('next')}</button></div></div>`;
  st.bind?.(); if (!ph) $('input', stage)?.focus();
  const next = () => {
    const e = st.ok(); if (e) { $('#h-err').textContent = e; return; }
    if (st.last) { const d = HELLO.d; S.profile = { name: d.name, surname: d.surname, birthday: d.birthday, gender: d.gender, grade: d.grade, weak: d.weak, minutes: d.minutes }; S.onboarded = true; save(); if (S.token) rpc('mm_save_profile', { p_token: S.token, p_grade: d.grade, p_weak: d.weak, p_minutes: d.minutes }).catch(() => {}); location.hash = '#/home'; return; }
    HELLO.i++; helloStep();
  };
  $('#h-next').onclick = next; $('#h-back') && ($('#h-back').onclick = () => { HELLO.i--; helloStep(); });
  stage.onkeydown = (e) => { if (e.key === 'Enter') next(); };
}

/* ---------- ПЛАН И ГЛАВНАЯ ---------- */
function topicsOfGrade(n) { return GRADES.find((g) => g.n === n).chapters.flatMap((c) => c.topics.map((x) => x.id)); }
function buildPlan() {
  const g = S.profile.grade || 5, out = [], has = (id) => out.some((o) => o[0] === id);
  const weak = (S.profile.weak || []).filter((id) => TOPICS[id] && pOf(id) < .85).sort((a, b) => TOPICS[a].grade - TOPICS[b].grade);
  if (weak[0]) out.push([weak[0], 'gap']);
  const cur = topicsOfGrade(g).find((id) => pOf(id) < .85 && !has(id)); if (cur) out.push([cur, 'new']);
  const rev = Object.keys(S.mastery).filter((id) => TOPICS[id] && memory(id) !== null && memory(id) < .75 && !has(id)).sort((a, b) => memory(a) - memory(b))[0];
  if (rev) out.push([rev, 'rev']);
  for (const id of [...weak.slice(1), ...topicsOfGrade(g), ...(g > 1 ? topicsOfGrade(g - 1) : [])]) { if (out.length >= 3) break; if (!has(id) && pOf(id) < .85) out.push([id, TOPICS[id].grade < g ? 'gap' : 'new']); }
  return out;
}
const KIND = { gap: ['k_gap', 'rose'], new: ['k_new', ''], rev: ['k_rev', 'amber'] };
function vHome() {
  const plan = buildPlan(), f = plan[0] ? TOPICS[plan[0][0]] : TOPICS[topicsOfGrade(S.profile.grade || 5)[0]], task = f.gen.call(f, 1), d = new Date(), name = esc(S.profile.name || S.nick || 'pilot');
  const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); const iso = x.toISOString().slice(0, 10); return `<div class="d gl ${S.days.includes(iso) ? 'on' : ''} ${iso === today() ? 'today' : ''}" data-t="0">${t('wk')[i]}<i></i></div>`; }).join('');
  return `<div class="home"><div class="rise">
    <div class="eyebrow" style="--i:0">${t('wd')[d.getDay()]}, ${d.getDate()} ${t('mo')[d.getMonth()]} · ${GR(S.profile.grade || '?')}</div>
    <h1 style="--i:1;margin-top:16px">${t('greet')}, ${name}.<br><span style="color:var(--blue)">${S.profile.minutes || 15} ${t('today_min')}</span> ${t('on_today')}</h1>
    <p class="mute lead-s" style="--i:2">${plan.length ? t('first', { a: TT(plan[0][0]) }) + (plan[1] ? t('then', { b: TT(plan[1][0]) }) : '') + '.' : t('all_done')}</p>
    <div class="row-btns" style="--i:3"><a class="btn" href="#/learn/${f.id}">${t('start')}</a><a class="btn ghost" href="#/map/${S.profile.grade || 5}">${t('nav_map')}</a></div>
    <div class="plan gl" style="--i:4">${plan.map(([id, k]) => `<a class="it" href="#/learn/${id}">${ring(pOf(id), 52)}<span class="tx"><b>${TT(id)}</b><span class="small mute">${GR(TOPICS[id].grade)}</span></span><span class="tag ${KIND[k][1]}">${t(KIND[k][0])}</span></a>`).join('') || `<p class="mute" style="padding:16px">${t('plan_empty')}</p>`}</div>
  </div>
  <div class="rise"><div class="focus gl" data-t="-2.2" style="--i:1">
    <div class="focus-bk">${BK(120, 'bob')}</div>
    <div class="eyebrow">${t('next_task')} · ${TT(f.id)}</div><h2 class="${task.q.length > 30 ? 'long' : ''}">${esc(task.q)}</h2>
    <div class="pills"><a class="pill" href="#/learn/${f.id}">${t('type_ans')}</a><a class="pill" href="#/learn/${f.id}">${t('say_ans')}</a><a class="pill" href="#/learn/${f.id}">${t('hint')}</a></div>
    <div class="focus-m"><div><div class="small mute">${t('mastery')}</div><div class="big-n">${pct(pOf(f.id))}%</div></div><div class="small mute">${t('goal')}</div></div>
    <div class="meter" style="margin-top:10px"><i style="width:${pct(pOf(f.id))}%;background:var(--teal)"></i></div></div>
    <div class="week" style="--i:3;margin-top:22px">${week}</div>
    ${getLang() !== 'ru' ? `<p class="small mute2" style="margin-top:14px">${t('tasks_ru')}</p>` : ''}</div></div>`;
}

/* ---------- КАРТА НАВЫКОВ ---------- */
function vMap(arg) {
  const n = Number(arg) || S.profile.grade || 5, g = GRADES.find((x) => x.n === n) || GRADES[4];
  return `<div class="rise"><div class="map-head" style="--i:0"><div><div class="eyebrow">${t('nav_map')}</div><h1 class="page-h">${GR(g.n)}</h1></div>
   <div class="gtabs">${GRADES.map((x) => `<button class="${x.n === g.n ? 'on' : ''}" onclick="location.hash='#/map/${x.n}'">${x.n}</button>`).join('')}</div></div>
   <div class="chapters">${g.chapters.map((c, ci) => { const best = Math.max(0, ...S.tests.filter((x) => x.chapter === c.id).map((x) => x.score)); return `<div class="chapter gl" style="--i:${ci + 1}"><div class="eyebrow">${t('chapter')} ${ci + 1}</div><h3>${CT(c.id)}</h3>
     ${c.topics.map((tp) => `<a class="topic" href="#/learn/${tp.id}">${ring(pOf(tp.id), 54)}<span class="tx"><b>${TT(tp.id)}</b><span class="small mute">${S.mastery[tp.id]?.attempts || 0} ${t('solved_n')}</span></span><span class="tag">${pOf(tp.id) >= .85 ? t('done') : t('learn')}</span></a>`).join('')}
     <div class="testbar"><span style="font-size:22px">★</span><span style="flex:1"><b>${t('ch_test')}</b><span class="small mute" style="display:block">${best ? t('best', { s: best }) : t('fix_ch')}</span></span><a class="btn sm" href="#/test/${c.id}">${t('begin')}</a></div></div>`; }).join('')}</div></div>`;
}

/* ---------- ЗАНЯТИЕ И ТЕСТ ---------- */
let RUN = null;
// Клавиатура: цифровой блок как у калькулятора + полоса символов.
const PAD = ['7', '8', '9', '⌫', '4', '5', '6', '−', '1', '2', '3', '/', 'C', '0', ',', '✓'];
const SYM = ['(', ')', '%', '<', '>', '=', '√', '^', 'π'];
function newRun(kind, arg) {
  if (kind === 'test') {
    const ch = CHAPTERS[arg]; if (!ch) return null; const ts = ch.topics.map((x) => x.id), ds = [2, 2, 3, 2, 3, 2, 3, 3];
    return { kind, chapter: arg, title: t('test_of', { c: CT(arg) }), n: 8, i: 0, res: [], queue: ds.map((d, i) => ({ id: ts[i % ts.length], d })), before: Object.fromEntries(ts.map((id) => [id, pOf(id)])) };
  }
  let ids;
  if (arg === 'mix') { ids = Object.keys(S.mastery).filter((id) => TOPICS[id] && memory(id) !== null).sort((a, b) => memory(a) - memory(b)).slice(0, 4); if (!ids.length) return null; }
  else { if (!TOPICS[arg]) return null; ids = [arg]; }
  const p = pOf(ids[0]);
  return { kind, ids, title: arg === 'mix' ? t('mix') : TT(arg), n: 12, i: 0, res: [], d: p < .3 ? 1 : p < .65 ? 2 : 3, streak: 0, before: Object.fromEntries(ids.map((id) => [id, pOf(id)])) };
}
function nextTask() {
  const R = RUN; let id, d;
  if (R.kind === 'test') ({ id, d } = R.queue[R.i]); else { id = R.ids[R.i % R.ids.length]; d = R.d; }
  // не повторяем подряд одну и ту же задачу
  let task, tries = 0; do task = TOPICS[id].gen.call(TOPICS[id], d); while (tries++ < 8 && R.cur && task.q === R.cur.task.q);
  R.cur = { id, d, task, hint: 0 };
  R.phase = 'ask'; R.boost = null;
}
function vRun(kind, arg) {
  RUN = newRun(kind, arg);
  if (!RUN) return `<div class="result gl">${BK(150, 'bob')}<h2 style="margin-top:20px">${kind === 'learn' && arg === 'mix' ? t('nothing_rev') : t('no_topic')}</h2><p class="mute">${t('solve_some')}</p><a class="btn" href="#/map">${t('to_map')}</a></div>`;
  nextTask(); return `<div id="run"></div>`;
}
function renderRun() {
  const R = RUN, el = $('#run'); if (!el) return;
  if (R.i >= R.n) return renderResult();
  const { id, task } = R.cur, T = TOPICS[id], long = task.q.length > 34;
  const segs = Array.from({ length: R.n }, (_, i) => `<i class="${R.res[i] === true ? 'ok' : R.res[i] === false ? 'bad' : i === R.i ? 'cur' : ''}"></i>`).join('');
  const sym = [...new Set([...(task.keys || []), ...SYM])];
  const kb = (k, cls) => `<button type="button" data-k="${k}" class="${cls}" aria-label="${k === '⌫' ? 'delete' : k === '✓' ? t('check') : k === 'C' ? 'clear' : k}">${k}</button>`;
  el.innerHTML = `<div class="run-head"><a class="btn sm ghost" href="#/map/${T.grade}">${t('exit')}</a><span class="eyebrow run-title">${esc(R.title)} · ${R.i + 1} ${t('of')} ${R.n}</span><div class="prog">${segs}</div></div>
  <div class="learn"><div class="task gl" data-t="-.6"><div class="task-tags"><span class="eyebrow">${R.kind === 'test' ? t('test_q') : t('find')}</span><span class="tag ${R.cur.d === 1 ? 'teal' : R.cur.d === 3 ? 'amber' : ''}">${t('lv')[R.cur.d]}</span>${R.ids && R.ids.length > 1 ? `<span class="tag">${TT(id)}</span>` : ''}</div>
    <div class="q ${long ? 'long' : ''}">${esc(task.q)}</div>
    <div class="ans"><input class="inp" id="ans" autocomplete="off" inputmode="${isPhone() ? 'none' : 'decimal'}" placeholder="${t('your_ans')}" aria-label="${t('your_ans')}"><button class="mic" id="mic" aria-label="${t('say_ans')}"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#EEF2FF" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button><button class="btn" id="go">${t('check')}</button></div>
    <div class="keys"><div class="sym">${sym.map((k) => kb(k, (task.keys || []).includes(k) ? 'op hot' : 'op')).join('')}</div><div class="pad">${PAD.map((k) => kb(k, /[0-9]/.test(k) ? '' : k === '✓' ? 'enter' : 'op')).join('')}</div></div>
    <div id="fb"></div><div id="tsay" class="tsay" role="button" tabindex="0" aria-label="${t('chat_open')}" hidden></div></div>
   <div class="side"><div class="card gl side-topic">${ring(pOf(id), 66)}<div><b style="font-size:18px">${TT(id)}</b><div class="small mute">${GR(T.grade)} · ${t('topic_p')}</div></div></div>
    <div class="card gl"><div class="eyebrow">${t('hints')}</div><div id="hints"></div><button class="btn sm ghost" id="hint" style="margin-top:12px">${t('show_hint')}</button></div></div></div>`;
  applyTilt(el);
  const inp = $('#ans'); if (!isPhone()) inp.focus();
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); R.phase === 'ask' ? submit() : R.phase === 'done' ? advance() : null; } };
  $('#go').onclick = submit;
  $$('[data-k]').forEach((b) => b.onclick = () => { const k = b.dataset.k; if (k === '✓') { R.phase === 'ask' ? submit() : R.phase === 'done' ? advance() : null; return; } if (inp.readOnly) return; if (k === '⌫') inp.value = inp.value.slice(0, -1); else if (k === 'C') inp.value = ''; else inp.value += k === '−' ? '-' : k; if (!isPhone()) inp.focus(); });
  $('#hint').onclick = () => giveHint();
  $('#tsay').onclick = () => chatOpen();
  $('#mic').onclick = () => mic(inp, $('#mic'));
  if (R.i === 0) petSay(pick(T.say), 4500);
}
// Подсказки по ступеням: 1) идея и почему, 2) первый шаг с этими числами, 3) как проверить себя.
// Готовое решение не показываем — оно видно только после ответа.
function giveHint() {
  const R = RUN, h = $('#hints'), hs = R && (R.cur.task.h || [R.cur.task.hint]); if (!R || !h || R.cur.hint >= hs.length) return null;
  const text = hs[R.cur.hint]; R.cur.hint++;
  h.innerHTML += `<div class="hint"><b class="hint-n">${R.cur.hint}/${hs.length}</b> ${esc(text)}</div>`;
  const btn = $('#hint'); if (btn) { if (R.cur.hint >= hs.length) btn.disabled = true; else btn.textContent = t('more_hint'); }
  return text;
}
// понятная причина, если распознавание не сработало
const micErr = (e) => toast(({ 'not-allowed': t('mic_perm'), 'service-not-allowed': t('mic_perm'), 'audio-capture': t('mic_dev'), network: t('mic_net'), 'language-not-supported': t('mic_lang') })[e?.message] || t('mic_miss'));
async function mic(inp, btn) {
  if (!speechSupported) return toast(t('mic_no'));
  if (isListening()) return listen(); // второе нажатие — стоп
  btn.classList.add('rec'); toast(t('mic_speak'));
  try {
    const said = await listen(SPEECH());
    if (said) { const a = wordsToAnswer(said); inp.value = a || said; toast(`${t('heard')}: «${said}»${a && a !== said ? ` → ${a}` : ''}`); }
    else toast(t('mic_miss'));
  } catch (e) { micErr(e); }
  btn.classList.remove('rec');
}
function submit() {
  const R = RUN, inp = $('#ans'), v = inp.value.trim(); if (!v || R.phase !== 'ask') return;
  const { id, task } = R.cur, ok = check(v, task.a, task.exact), T = TOPICS[id];
  R.res[R.i] = ok; R.phase = 'fb'; bkt(id, ok, R.cur.hint ? .6 : 1); S.solved++;
  $('.prog i:nth-child(' + (R.i + 1) + ')').className = ok ? 'ok' : 'bad';
  inp.classList.add(ok ? 'ok' : 'bad'); inp.readOnly = true; $('#go').disabled = true;
  const fb = $('#fb');
  if (ok) {
    S.xp += 10; save(); burst(inp); petSay(pick(T.say), 3500, 'happy');
    if (R.kind === 'learn') { R.streak = Math.max(0, R.streak) + 1; if (R.streak >= 2 && R.d < 3) { R.d++; R.streak = 0; } }
    fb.innerHTML = `<div class="fb ok"><h3>${t('right')}</h3><div class="sol mute">${esc(task.sol)}</div><button class="btn teal" id="nx" style="margin-top:14px">${t('nextb')}</button></div>`;
    R.phase = 'done'; $('#nx').onclick = advance; setTimeout(() => $('#nx')?.focus(), 30);
  } else {
    if (R.kind === 'learn') { R.streak = 0; if (R.d > 1) R.d--; }
    R.boost = TOPICS[id].gen.call(TOPICS[id], Math.max(1, R.cur.d - 1));
    fb.innerHTML = `<div class="fb bad"><h3>${t('almost')} <span class="mono">${esc(String(task.a))}</span></h3><div class="sol">${esc(task.sol)}</div>
      <div class="boost"><div class="eyebrow" style="color:var(--amber)">${R.kind === 'test' ? t('boost_t') : t('boost_l')}</div>
      <div class="boost-q">${esc(R.boost.q)}</div><div class="small mute" style="margin-bottom:10px">${t('hint')}: ${esc(R.boost.hint)}</div>
      <div class="ans"><input class="inp" id="bans" style="font-size:22px;padding:12px 16px" autocomplete="off" inputmode="decimal" placeholder="${t('ans_ph')}"><button class="btn sm" id="bgo">${t('check')}</button></div><div id="bfb" class="small" style="margin-top:8px"></div></div></div>`;
    petSay(t('err_info'), 4500);
    const bi = $('#bans'); if (!isPhone()) bi.focus(); else fb.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const bcheck = () => {
      if (!bi.value.trim()) return; const bok = check(bi.value, R.boost.a, R.boost.exact); bkt(id, bok, .5);
      bi.classList.add(bok ? 'ok' : 'bad'); bi.readOnly = true; $('#bgo').remove();
      $('#bfb').innerHTML = (bok ? `<b style="color:var(--teal)">${t('got_it')}</b>` : `${t('answer')}: <span class="mono">${esc(String(R.boost.a))}</span>. ${esc(R.boost.sol)}`) + `<br><button class="btn sm" id="nx" style="margin-top:12px">${t('nextb')}</button>`;
      if (bok) { S.xp += 5; save(); burst(bi); }
      R.phase = 'done'; $('#nx').onclick = advance; $('#nx').focus();
    };
    $('#bgo').onclick = bcheck; bi.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); bcheck(); } };
  }
}
function advance() { RUN.i++; if (RUN.i < RUN.n) nextTask(); renderRun(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
function renderResult() {
  const R = RUN, score = R.res.filter(Boolean).length, el = $('#run');
  const ids = R.kind === 'test' ? Object.keys(R.before) : R.ids, first = TOPICS[ids[0]];
  if (R.kind === 'test') { S.tests.push({ chapter: R.chapter, score, total: R.n }); save(); if (S.token && S.role === 'student') rpc('mm_save_test', { p_token: S.token, p_chapter: R.chapter, p_score: score, p_total: R.n }).catch(() => {}); }
  sync();
  const pass = R.kind === 'test' ? score >= 6 : score >= 9, ch = CHAPTERS[first.chapter], allTried = ch.topics.every((x) => S.mastery[x.id]?.attempts);
  el.innerHTML = `<div class="result gl" data-t="-1">${BK(150, 'bob')}<div class="eyebrow" style="margin-top:18px">${esc(R.title)}</div><h1>${score} ${t('of')} ${R.n}</h1>
   <p class="mute" style="font-size:18px">${R.kind === 'test' ? (pass ? t('r_test_ok') : t('r_test_no')) : (pass ? t('r_ok') : t('r_no'))}</p>
   <div class="res-rings">${ids.map((id) => `<div>${ring(pOf(id), 90)}<div class="small mute" style="margin-top:6px">${TT(id)}<br>${t('was')} ${pct(R.before[id])}% → ${pct(pOf(id))}%</div></div>`).join('')}</div>
   <div class="res-btns">${R.kind === 'learn' ? `<a class="btn" href="#/learn/${R.ids.length > 1 ? 'mix' : first.id}?r=${Date.now()}">${t('more', { n: R.n })}</a>${allTried ? `<a class="btn teal" href="#/test/${ch.id}">${t('ch_test')}</a>` : ''}` : `<a class="btn" href="#/test/${R.chapter}?r=${Date.now()}">${t('again')}</a>`}<a class="btn ghost" href="#/home">${t('to_home')}</a></div></div>`;
  applyTilt(el); if (pass) { burst($('.result h1')); petSay(R.kind === 'test' ? t('r_test_ok') : t('r_ok'), 4000, 'happy'); }
}

/* ---------- ПОВТОРЕНИЕ ---------- */
function plural(n) { const w = t('topics_w'); const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? w[0] : a >= 2 && a <= 4 && (b < 12 || b > 14) ? w[1] : w[2]; }
function vReview() {
  const list = Object.keys(S.mastery).filter((id) => TOPICS[id] && memory(id) !== null).sort((a, b) => memory(a) - memory(b));
  const due = list.filter((id) => memory(id) < .75);
  return `<div class="rise"><div class="eyebrow" style="--i:0">${t('rev_eb')}</div><h1 class="page-h" style="--i:1">${due.length ? `${t('rev_h')} <span style="color:var(--teal)">${due.length} ${plural(due.length)}</span>` : t('rev_ok')}</h1>
   <p class="mute lead-s" style="--i:2">${t('rev_p')}</p>
   ${list.length ? `<a class="btn" href="#/learn/mix" style="margin-top:22px;--i:3">${t('rev_all')}</a>` : ''}
   <div class="rev-list">${list.map((id, i) => { const m = memory(id), days = Math.round((Date.now() - lastOf(S.mastery[id])) / 864e5); return `<a class="rev gl" href="#/learn/${id}" style="--i:${i + 3}"><span class="tx"><b>${TT(id)}</b><span class="small mute" style="display:block">${GR(TOPICS[id].grade)} · ${days ? `${days} ${t('days_ago')}` : t('today')}</span></span><span class="rev-m"><span class="small mute">${t('memory')} ${pct(m)}%</span><div class="meter"><i style="width:${pct(m)}%;background:${m < .5 ? 'var(--rose)' : m < .75 ? 'var(--amber)' : 'var(--teal)'}"></i></div></span><span class="tag ${m < .5 ? 'rose' : m < .75 ? 'amber' : 'teal'}">${m < .5 ? t('urgent') : m < .75 ? t('today') : t('remember')}</span></a>`; }).join('') || `<div class="card gl empty-rev">${BK(110, 'bob')}<p class="mute">${t('rev_empty')}</p></div>`}</div></div>`;
}

/* ---------- ПРОФИЛЬ ---------- */
function vProfile() {
  const lvl = Math.floor(S.xp / 200) + 1, inLvl = S.xp % 200, mastered = Object.values(S.mastery).filter((m) => m.p >= .85).length, passed = new Set(S.tests.filter((x) => x.score >= 6).map((x) => x.chapter)).size, P = S.profile;
  const ach = [['a1', S.solved >= 1], ['a2', S.solved >= 10], ['a3', passed >= 1], ['a4', mastered >= 5], ['a5', S.days.length >= 3]];
  const gender = { boy: t('boy'), girl: t('girl'), nosay: t('nosay') }[P.gender] || '—';
  return `<div class="prof rise"><div class="card gl pet-card" style="--i:0"><div class="eyebrow">${t('your_pet')}</div><h1 class="pet-name">${t('chat_title')}</h1><div class="mute">${t('level')} ${lvl} · ${t('ranks')[Math.min(4, lvl - 1)]}</div>
    <div class="pet-big">${BK(240, 'bob')}</div>
    <div style="display:flex;justify-content:space-between" class="small mute"><span>${t('to_lvl')} ${lvl + 1}</span><span>${inLvl} / 200 ${t('xp')}</span></div><div class="meter" style="margin-top:8px"><i style="width:${inLvl / 2}%;background:var(--amber)"></i></div>
    <div class="stats3"><div class="stat"><b>${S.solved}</b><span class="small mute">${t('tasks')}</span></div><div class="stat"><b>${mastered}</b><span class="small mute">${t('mastered_n')}</span></div><div class="stat"><b>${passed}</b><span class="small mute">${t('ch_fixed')}</span></div></div></div>
   <div class="grid"><div class="card gl" style="--i:1"><h2 style="font-size:24px">${t('achs')}</h2><div class="achs">${ach.map(([k, on]) => `<div class="stat" style="opacity:${on ? 1 : .45}"><div style="font-size:26px">${on ? '★' : '☆'}</div><b style="font-size:14px;margin-top:6px">${t(k)}</b><span class="small mute">${t(k + 's')}</span></div>`).join('')}</div></div>
    <div class="card gl" style="--i:2"><h2 style="font-size:24px">${t('my_data')}</h2>
     <div class="row"><span>${t('name')}</span><span class="mute">${esc([P.name, P.surname].filter(Boolean).join(' ') || '—')}</span></div>
     <div class="row"><span>${t('bday')}</span><span class="mute">${esc(P.birthday || '—')}</span></div>
     <div class="row"><span>${t('h2h')}</span><span class="mute">${gender}</span></div>
     <div class="row"><span>${t('class_n')}</span><span class="mute">${P.grade || '—'}</span></div>
     <div class="row"><span>${S.role === 'guest' ? t('mode') : t('nick_code')}</span><span class="mute mono">${S.role === 'guest' ? t('guest_mode') : esc(S.nick + ' · ' + S.classCode)}</span></div>
     <div class="row"><span>${t('lang')}</span><span>${langs()}</span></div>
     <p class="small mute2" style="margin-top:8px">${t('data_note')}</p>
     <div class="row-btns" style="margin-top:16px"><a class="btn sm ghost" href="#/hello">${t('redo')}</a>${S.role === 'guest' ? `<a class="btn sm" href="#/login">${t('save_acc')}</a>` : ''}<button class="btn sm ghost" data-act="logout">${t('logout')}</button><button class="btn sm ghost" data-act="delete" style="color:var(--rose)">${S.role === 'guest' ? t('erase') : t('del_acc')}</button></div></div></div></div>`;
}

/* ---------- УЧИТЕЛЬ ---------- */
const RAMP = ['#16224d', '#1c3a6e', '#1f5a87', '#22809b', '#3aa9a7', '#6fd3b8'];
function vTeacher() { return `<div id="tch" class="rise"><div class="card gl" style="--i:0;display:flex;align-items:center;gap:18px">${BK(70, 'bob')}<span class="mute">${t('loading')}</span></div></div>`; }
async function afterTeacher(arg) {
  let rep; try { rep = await rpc('mm_class_report', { p_token: S.token }); } catch (e) { if (e.code === 'no_session') return logout(true); $('#tch').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  const grades = [...new Set(rep.students.map((s) => s.grade).filter(Boolean))].sort((a, b) => a - b), g = Number(arg) || grades[0] || 5, ids = topicsOfGrade(g);
  const st = rep.students.filter((s) => !grades.length || s.grade === g || !s.grade);
  const cell = (p) => p === undefined ? '<td class="c" style="background:rgba(255,255,255,.04);color:var(--ink3)">—</td>' : `<td class="c" style="background:${RAMP[Math.min(5, Math.floor(p * 6))]};color:${p > .55 ? '#0A1030' : '#EEF2FF'}">${pct(p)}</td>`;
  const help = st.map((s) => [s, ids.filter((id) => s.mastery[id] !== undefined && s.mastery[id] < .4)]).filter(([, w]) => w.length);
  $('#tch').innerHTML = `<div class="map-head"><div><div class="eyebrow">${rep.students.length} ${t('students')}</div><h1 class="page-h">${t('class_h')}</h1></div>
    <div class="card gl code-card" data-t="1.2"><div class="small mute">${t('code_for')}</div><div class="mono code-big">${esc(rep.code)}</div></div></div>
   <div class="gtabs" style="margin-top:24px">${GRADES.map((x) => `<button class="${x.n === g ? 'on' : ''}" onclick="location.hash='#/teacher/${x.n}'">${x.n}</button>`).join('')}</div>
   <div class="tch-grid"><div class="card gl" data-t="-.5"><div class="eyebrow">${GR(g)} · ${t('mastery_pct')}</div>
    ${st.length ? `<div class="heat"><table><tr><th></th>${ids.map((id) => `<th title="${esc(TT(id))}">${TT(id)}</th>`).join('')}</tr>${st.map((s) => `<tr><td class="n">${esc(s.nick)}</td>${ids.map((id) => cell(s.mastery[id])).join('')}</tr>`).join('')}</table></div>
     <div class="small mute legend">0% ${RAMP.map((c) => `<i style="background:${c}"></i>`).join('')} 100% · ${t('not_solved')}</div>` : `<p class="mute" style="margin-top:16px">${t('nobody')} <b class="mono">${esc(rep.code)}</b>${t('nobody2')}</p>`}</div>
    <div class="card gl"><div class="eyebrow">${t('help_h')}</div>${help.map(([s, w]) => `<div class="row"><span class="mono">${esc(s.nick)}</span><span class="small mute">${w.map((id) => TT(id)).join(', ')}</span></div>`).join('') || `<p class="small mute" style="margin-top:12px">${t('help_none')}</p>`}
     <p class="small mute2" style="margin-top:16px">${t('nicks_only')}</p></div></div>`;
  applyTilt($('#tch'));
}

/* ---------- БАУРСАК ПОВЕРХ ВСЕХ ОКОН + ЧАТ ---------- */
const CH = { open: false, hist: [] };
function petInit() {
  const pet = document.createElement('div'); pet.id = 'pet';
  pet.innerHTML = `<div class="petsay gl" data-t="0" hidden></div><button class="petbtn" aria-label="${t('chat_open')}">${BK(92, 'bob')}</button>`;
  const box = document.createElement('section'); box.id = 'chat'; box.className = 'gl'; box.dataset.t = '0'; box.hidden = true;
  document.body.append(pet, box);
  $('.petbtn', pet).onclick = () => (CH.open ? chatClose() : chatOpen());
  $('.petsay', pet).onclick = () => chatOpen();
}
let sayT;
function petSay(text, ms = 4000, mood) {
  const b = $('#pet .petsay'); if (!b || CH.open || $('#pet').hidden) return;
  // на телефоне в задаче облачко закрыло бы условие: пишем реплику строкой в карточке
  const ts = $('#tsay'); if (ts && isPhone()) { ts.innerHTML = `<span class="tsay-bk">${BK(34, '')}</span><span>${esc(text)}</span>`; ts.hidden = false; ts.classList.remove('pop'); void ts.offsetWidth; ts.classList.add('pop'); $('#pet .petbtn').classList.toggle('happy', mood === 'happy'); return; }
  b.textContent = text; b.hidden = false; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  $('#pet .petbtn').classList.toggle('happy', mood === 'happy');
  clearTimeout(sayT); sayT = setTimeout(() => { b.hidden = true; $('#pet .petbtn').classList.remove('happy'); }, ms);
}
function inRun() { return RUN && RUN.cur && RUN.phase === 'ask' && /^#\/(learn|test)/.test(location.hash) ? RUN : null; }
function chatRender() {
  const box = $('#chat'), chips = inRun() ? chat('chips_run') : chat('chips');
  box.setAttribute('aria-label', t('chat_open'));
  box.innerHTML = `<header class="chat-h">${BK(44, 'bob')}<div style="flex:1;min-width:0"><b>${t('chat_title')}</b><div class="small mute">${t('chat_sub')}</div></div><button class="chat-x" aria-label="${t('close')}">✕</button></header>
   <div class="chat-log" id="clog" aria-live="polite">${CH.hist.map((m) => `<div class="msg ${m.me ? 'me' : ''}">${m.html}</div>`).join('')}</div>
   <div class="chat-chips">${chips.map((c, i) => `<button data-chip="${i}">${esc(c)}</button>`).join('')}</div>
   <form class="chat-in" id="cform"><input class="inp" id="cmsg" placeholder="${t('chat_ph')}" autocomplete="off" maxlength="200"><button type="button" class="mic" id="cmic" aria-label="${t('say_ans')}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#EEF2FF" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button><button class="btn sm send" aria-label="send">➤</button></form>`;
  $('.chat-x', box).onclick = chatClose;
  $$('[data-chip]', box).forEach((b) => b.onclick = () => ask(chips[b.dataset.chip]));
  $$('.msg a', box).forEach((a) => a.addEventListener('click', () => { if (isPhone()) chatClose(); }));
  $('#cform').onsubmit = (e) => { e.preventDefault(); const v = $('#cmsg').value.trim(); if (v) ask(v); };
  $('#cmic').onclick = async () => { if (!speechSupported) return toast(t('mic_no')); if (isListening()) return listen(); $('#cmic').classList.add('rec'); try { const s = await listen(SPEECH()); if (s) ask(s); else toast(t('mic_miss')); } catch (e) { micErr(e); } $('#cmic')?.classList.remove('rec'); };
  const log = $('#clog'); log.scrollTop = log.scrollHeight;
  if (!isPhone()) $('#cmsg').focus();
}
function chatOpen() {
  CH.open = true; clearTimeout(sayT); $('#pet .petsay').hidden = true; $('#chat').hidden = false; document.body.classList.add('chat-on');
  if (!CH.hist.length) CH.hist.push({ html: esc(pick(chat('hi'))) });
  chatRender();
}
function chatClose() { CH.open = false; $('#chat').hidden = true; document.body.classList.remove('chat-on'); }
const KW = { 'дроб': 'g5-fracadd', 'бөлшек': 'g5-fracadd', 'fraction': 'g5-fracadd', 'процент': 'g6-pct', 'пайыз': 'g6-pct', 'percent': 'g6-pct', 'уравнен': 'g7-eq', 'теңдеу': 'g7-eq', 'equation': 'g7-eq', 'таблиц': 'g3-table', 'кесте': 'g3-table', 'times': 'g3-table', 'корен': 'g8-sqrt', 'корн': 'g8-sqrt', 'түбір': 'g8-sqrt', 'root': 'g8-sqrt', 'пифагор': 'g8-pyth', 'pythag': 'g8-pyth', 'отрицат': 'g6-negadd', 'теріс': 'g6-negadd', 'negative': 'g6-negadd', 'степен': 'g7-pow', 'дәреже': 'g7-pow', 'power': 'g7-pow', 'производн': 'g10-dpow', 'туынды': 'g10-dpow', 'derivativ': 'g10-dpow', 'логариф': 'g11-log', 'logarithm': 'g11-log', 'вероятн': 'g11-prob', 'ықтимал': 'g11-prob', 'probab': 'g11-prob', 'интеграл': 'g11-int', 'integral': 'g11-int', 'синус': 'g10-trig', 'косинус': 'g10-trig', 'тригоном': 'g10-trig', 'trig': 'g10-trig', 'площад': 'g4-area', 'аудан': 'g4-area', 'area': 'g4-area', 'периметр': 'g3-perim', 'perimeter': 'g3-perim', 'скорост': 'g4-speed', 'жылдамд': 'g4-speed', 'speed': 'g4-speed', 'десятичн': 'g5-dec', 'ондық': 'g5-dec', 'decimal': 'g5-dec', 'округл': 'g5-round', 'дөңгелек': 'g5-round', 'rounding': 'g5-round', 'пропорц': 'g6-prop', 'proportion': 'g6-prop', 'прогресс': 'g9-ap', 'sequence': 'g9-ap', 'неравен': 'g9-ineq', 'теңсіздік': 'g9-ineq', 'inequal': 'g9-ineq', 'систем': 'g9-sys', 'жүйе': 'g9-sys', 'system': 'g9-sys', 'квадратн': 'g8-quad', 'quadratic': 'g8-quad', 'остат': 'g3-rem', 'қалдық': 'g3-rem', 'remainder': 'g3-rem', 'умнож': 'g3-table', 'көбейт': 'g3-table', 'multipl': 'g3-table', 'делен': 'g2-div', 'бөлу': 'g2-div', 'divis': 'g2-div', 'функц': 'g7-lin', 'function': 'g7-lin', 'радиан': 'g10-rad', 'radian': 'g10-rad', 'сравн': 'g1-compare', 'салыстыр': 'g1-compare', 'compar': 'g1-compare' };
function findTopic(s) {
  let best = null, score = 0;
  for (const [k, id] of Object.entries(KW)) if (s.includes(k) && k.length > score) { score = k.length; best = id; }
  // ещё ищем по названию темы на текущем языке
  if (!best) for (const id of Object.keys(TOPICS)) { const name = TT(id).toLowerCase(); if (name.length > 4 && s.includes(name.slice(0, Math.max(5, name.length - 3)))) { best = id; break; } }
  return best;
}
function replyTo(text) {
  const s = text.toLowerCase(), R = inRun(), out = (html, act) => ({ html: html + (act ? `<a class="btn sm msg-act" href="${act[0]}">${act[1]}</a>` : '') });
  const plan = () => { const p = buildPlan()[0]; return p ? out(esc(chat('plan').replace('{t}', TT(p[0])).replace('{k}', t(KIND[p[1]][0]))), [`#/learn/${p[0]}`, chat('go')]) : out(esc(chat('plan_none')), ['#/review', t('nav_review')]); };
  if (!S.role && /учить|план|сегодня|оқ|бүгін|study|today|plan|успех|прогресс|жетістік|progress/.test(s)) return out(esc(chat('hi')[0]), ['#/login?as=student', t('signin')]);
  if (/ответ|жауап|answer/.test(s)) return R ? out(esc(chat('no_answer').replace('{h}', R.cur.task.hint))) : out(esc(chat('no_task')), ['#/map', t('nav_map')]);
  if (/шаг|қадам|step/.test(s)) return R ? out(esc(chat('step_run').replace('{s}', (R.cur.task.h || [R.cur.task.hint])[1] || R.cur.task.hint))) : out(esc(chat('no_task')), ['#/map', t('nav_map')]);
  if (R && /подсказ|помоги|помощ|не понима|кеңес|көмек|түсінбе|hint|help|don.t get/.test(s)) { const hs = R.cur.task.h || [R.cur.task.hint]; const hx = giveHint() || hs[hs.length - 1]; return out(esc(chat('hint_run').replace('{h}', hx))); }
  const tp = findTopic(s);
  if (tp || /объясни|түсіндір|explain/.test(s)) {
    if (!tp) return out(esc(chat('explain_ask')));
    const T = TOPICS[tp], ex = T.gen.call(T, 1);
    return out(esc(chat('explain').replace('{t}', TT(tp)).replace('{g}', T.grade).replace('{a}', T.say[0]).replace('{b}', T.say[2])) + `<div class="msg-ex mono">${esc(ex.q)} → ${esc(String(ex.a))}</div>`, S.role ? [`#/learn/${tp}`, chat('go')] : null);
  }
  if (/привет|сәлем|салем|здравств|hello|\bhi\b|hey/.test(s)) return out(esc(pick(chat('hi'))));
  if (/кто ты|ты кто|сен кім|who are you/.test(s)) return out(esc(chat('who')[0]));
  if (/учить|план|сегодня|оқ|бүгін|study|today|plan/.test(s)) return plan();
  if (/успех|прогресс|жетістік|progress/.test(s)) { const m = Object.values(S.mastery).filter((x) => x.p >= .85).length; return out(esc(chat('progress').replace('{n}', S.solved).replace('{m}', m).replace('{x}', S.xp)), ['#/profile', t('nav_profile')]); }
  if (/устал|скучн|не хочу|лень|шаршад|жалық|tired|bored|lazy/.test(s)) return out(esc(pick(chat('tired'))));
  if (/шутк|анекдот|әзіл|joke|funny/.test(s)) return out(esc(pick(chat('joke'))));
  if (/спасиб|рахмет|thank/.test(s)) return out(esc(pick(chat('thanks'))));
  if (/подсказ|кеңес|hint|help|помоги/.test(s)) return S.role ? plan() : out(esc(chat('explain_ask')));
  return out(esc(chat('fallback')));
}
let typingT;
function ask(text) {
  CH.hist.push({ me: true, html: esc(text) }); chatRender();
  const log = $('#clog'), typing = document.createElement('div'); typing.className = 'msg typing'; typing.innerHTML = '<i></i><i></i><i></i>'; log.append(typing); log.scrollTop = log.scrollHeight;
  clearTimeout(typingT);
  typingT = setTimeout(() => { CH.hist.push(replyTo(text)); if (CH.hist.length > 40) CH.hist.splice(0, CH.hist.length - 40); if (CH.open) chatRender(); }, 550);
}

/* ---------- выход и удаление ---------- */
function logout(expired) { if (S.token) rpc('mm_logout', { p_token: S.token }).catch(() => {}); fresh({ lastClass: S.lastClass, lang: S.lang }); CH.hist = []; if (expired) toast(t('expired')); location.hash = '#/'; }
async function del() {
  if (!confirm(S.role === 'guest' ? t('confirm_guest') : t('confirm_del'))) return;
  if (S.token && S.role === 'student') { try { await rpc('mm_delete_me', { p_token: S.token }); } catch (e) { return toast(e.message); } }
  fresh({ lang: S.lang }); CH.hist = []; location.hash = '#/'; toast(t('deleted'));
}
document.addEventListener('click', (e) => {
  const l = e.target.closest('[data-lang]');
  if (l) { if (l.dataset.lang === S.lang) return; S.lang = l.dataset.lang; save(); setLang(S.lang); CH.hist = []; if (CH.open) chatClose(); $('#pet .petbtn')?.setAttribute('aria-label', t('chat_open')); route(); return; }
  const a = e.target.closest('[data-act]'); if (!a) return; if (a.dataset.act === 'logout') logout(); if (a.dataset.act === 'delete') del();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && CH.open) chatClose(); });

/* ---------- роутер ---------- */
const ROUTES = {
  '': [vLanding], login: [vLogin, afterLogin], hello: [vHello, helloStep, true], home: [vHome, null, true], map: [vMap, null, true],
  learn: [(a) => vRun('learn', a), renderRun, true], test: [(a) => vRun('test', a), renderRun, true], review: [vReview, null, true], profile: [vProfile, null, true], teacher: [vTeacher, afterTeacher],
};
let greeted = '', landed = false;
function route() {
  const raw = location.hash.replace(/^#\/?/, ''), [path, q = ''] = raw.split('?'), [name, arg] = path.split('/');
  const r = ROUTES[name] ? name : '';
  if (S.role === 'teacher' && r !== 'teacher') { location.hash = '#/teacher'; return; }
  if (r === 'teacher' && S.role !== 'teacher') { location.hash = '#/login?as=teacher'; return; }
  if (ROUTES[r][2] && !S.role) { location.hash = '#/login'; return; }
  if (S.role && S.role !== 'teacher' && !S.onboarded && r !== 'hello' && r !== 'login' && r !== '') { location.hash = '#/hello'; return; }
  if (r === '' && S.role) { location.hash = S.role === 'teacher' ? '#/teacher' : '#/home'; return; }
  const [view, after] = ROUTES[r];
  document.body.dataset.route = r || 'landing';
  $('#top').innerHTML = topbar(r);
  $('#tabs').innerHTML = tabbar(r);
  $('#app').innerHTML = `<div class="view">${view(arg, q)}</div>`;
  window.scrollTo({ top: 0 });
  after?.(arg, q); applyTilt(document);
  $('#pet').hidden = r === 'hello' || S.role === 'teacher';
  if ($('#pet').hidden && CH.open) chatClose();
  if (CH.open) chatRender();
  if (r === 'home' && greeted !== today()) { greeted = today(); setTimeout(() => petSay(chat('hi')[0], 5000), 1400); }
  if (r === '' && !landed) { landed = true; setTimeout(() => petSay(chat('hi')[0], 5000), 2200); }
  const label = { home: 'nav_home', map: 'nav_map', review: 'nav_review', profile: 'nav_profile', teacher: 'teacher', test: 'ch_test' }[r];
  document.title = 'MichoMind' + (label ? ' · ' + t(label) : r === 'learn' && RUN ? ' · ' + RUN.title : '');
}
addEventListener('hashchange', route);
petInit(); route(); sync();
