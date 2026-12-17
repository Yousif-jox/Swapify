'use strict';

/* ------------------------------------------------------------------ state */
const App = {
  token: localStorage.getItem('swapify_token') || '',
  user: null,
  views: [],
  cleanup: [],
  navCounts: {},
  route: { path: '', query: {} }
};

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ------------------------------------------------------------------ dom utils */
function esc(v) {
  return String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function qs(sel, root) { return (root || document).querySelector(sel); }
function qsa(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }
function on(root, event, selector, handler) {
  root.addEventListener(event, (e) => {
    const t = e.target.closest(selector);
    if (t && root.contains(t)) handler(e, t);
  });
}
function formValues(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else out[el.name] = el.value;
  }
  return out;
}

/* ------------------------------------------------------------------ icons */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-6h6v6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  sparkles: '<path d="m12 3 1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9Z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9Z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Z"/><circle cx="16.5" cy="13.5" r="1"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 0 0 0-7.8Z"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  shield: '<path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6Z"/><path d="m9 12 2 2 4-4"/>',
  flag: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',
  scales: '<path d="M12 3v18M7 7h10M5 21h14"/><path d="M7 7 4 15h6L7 7ZM17 7l-3 8h6l-3-8Z"/>',
  chart: '<path d="M4 19V5M4 19h16"/><path d="M8 15v-4M12 15V8M16 15v-6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  message: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/>',
  star: '<path d="m12 3 2.6 5.6 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.4l6-.8Z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  video: '<rect x="2" y="6" width="14" height="12" rx="3"/><path d="m22 8-6 4 6 4V8Z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2.2.7 3.5 2.4 3.5 5.2"/>',
  alert: '<path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 8h.01"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  award: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 7 5-3 5 3-1.5-7"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8Z"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  inbox: '<path d="M3 13h5l2 3h4l2-3h5"/><path d="M5 5h14l2 8v6H3v-6Z"/>',
  swap: '<path d="M16 17H4l4-4M8 7h12l-4 4"/>'
};
function icon(name, size) {
  const s = size || 18;
  return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
}
function logoMark(size) {
  const s = size || 34;
  return '<span class="logo-mark" style="width:' + s + 'px;height:' + s + 'px"><svg width="' + Math.round(s * 0.6) + '" height="' + Math.round(s * 0.6) + '" viewBox="0 0 64 64" fill="none"><path d="M14 24h32l-8-8M50 40H18l8 8" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
}

/* ------------------------------------------------------------------ format */
function initials(name) {
  const p = String(name || '?').trim().split(/\s+/);
  return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}
function avatar(u, size) {
  if (!u) return '<span class="avatar ' + (size || '') + '" style="background:#94a3b8">?</span>';
  return '<span class="avatar ' + (size || '') + '" style="background:' + esc(u.color || '#6366f1') + '">' + esc(initials(u.name)) + '</span>';
}
function starsHtml(n) {
  let h = '';
  for (let i = 1; i <= 5; i++) h += '<span class="' + (i <= Math.round(n) ? '' : 'off') + '">★</span>';
  return '<span class="stars">' + h + '</span>';
}
function repText(rep) {
  if (!rep || !rep.count) return '<span class="muted tiny">New</span>';
  return '<span class="stars">★</span> <b class="rep-num">' + rep.score.toFixed(2) + '</b> <span class="muted tiny">(' + rep.count + ')</span>';
}
function parseYmd(ymd) {
  const p = String(ymd).split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2]);
}
function isAr() { return !!(window.I18N && window.I18N.lang === 'ar'); }
function iDayName(i) { return window.I18N ? window.I18N.dayName(i) : DAY_NAMES[i]; }
function iDayShort(i) { return window.I18N ? window.I18N.dayShort(i) : DAY_SHORT[i]; }
function iMonth(i) { return window.I18N ? window.I18N.monthName(i) : MONTHS[i]; }
function fmtDate(ymd) {
  if (!ymd) return '—';
  const d = parseYmd(ymd);
  return iDayShort(d.getDay()) + ', ' + d.getDate() + ' ' + iMonth(d.getMonth()) + ' ' + d.getFullYear();
}
function fmtDateShort(ymd) {
  if (!ymd) return '—';
  const d = parseYmd(ymd);
  return iDayShort(d.getDay()) + ' ' + d.getDate() + ' ' + iMonth(d.getMonth());
}
function dateTile(ymd, cls) {
  const d = parseYmd(ymd);
  return '<div class="date-tile ' + (cls || '') + '"><b>' + d.getDate() + '</b><span>' + iMonth(d.getMonth()) + '</span></div>';
}
function dayShort(day) { return iDayShort(day); }
function timeRange(sl) {
  const t = sl.start_time + '–' + sl.end_time;
  return isAr() ? '\u2066' + t + '\u2069' : t;
}
function slotText(sl) { return iDayName(sl.day) + ' ' + timeRange(sl); }
function nextSlotText(ns) {
  if (!ns) return isAr() ? 'مفيش وقت جاي' : 'No upcoming slot';
  const d = parseYmd(ns.date);
  return iDayShort(d.getDay()) + ' ' + d.getDate() + ' ' + iMonth(d.getMonth()) + ' · ' + timeRange(ns);
}
function timeAgo(iso) {
  if (!iso) return '';
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return isAr() ? 'دلوقتي' : 'just now';
  const m = Math.floor(s / 60);
  if (isAr()) {
    if (m < 60) return 'من ' + m + ' دقيقة';
    const h = Math.floor(m / 60); if (h < 24) return 'من ' + h + ' ساعة';
    const d = Math.floor(h / 24); if (d < 7) return 'من ' + d + ' يوم';
    const dt = new Date(iso);
    return dt.getDate() + ' ' + iMonth(dt.getMonth()) + ' ' + dt.getFullYear();
  }
  if (m < 60) return m + ' min ago';
  const h = Math.floor(m / 60); if (h < 24) return h + ' hour' + (h > 1 ? 's' : '') + ' ago';
  const d = Math.floor(h / 24); if (d < 7) return d + ' day' + (d > 1 ? 's' : '') + ' ago';
  const dt = new Date(iso);
  return dt.getDate() + ' ' + MONTHS[dt.getMonth()] + ' ' + dt.getFullYear();
}
function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.getDate() + ' ' + iMonth(d.getMonth()) + ' ' + d.getFullYear() + ', ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
function fmtClock(iso) {
  const d = new Date(iso);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
function statusLabel(s) {
  if (window.I18N) return window.I18N.statusLabel(s);
  return String(s || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
}
function pill(status) { return '<span class="pill pill-' + esc(status) + '">' + esc(statusLabel(status)) + '</span>'; }
function badgeLabel(level) {
  if (isAr()) return level + ' جلسة تم تدريسها';
  return level + ' session' + (level > 1 ? 's' : '') + ' taught';
}

/* ------------------------------------------------------------------ api */
class ApiErr extends Error {
  constructor(message, status, code) { super(message); this.status = status; this.code = code; }
}
async function api(method, path, body) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (App.token) headers.Authorization = 'Bearer ' + App.token;
  let res;
  try {
    res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw new ApiErr('Cannot reach the server. Is it running?', 0, 'NETWORK');
  }
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { error: 'Unexpected response from the server' }; }
  if (!res.ok) {
    if (res.status === 401 && data.code === 'UNAUTHENTICATED') {
      App.token = ''; App.user = null; localStorage.removeItem('swapify_token');
      if (!location.hash.startsWith('#/login')) location.hash = '#/login';
    }
    throw new ApiErr(data.error || 'Request failed', res.status, data.code || null);
  }
  // The server slides the 30-minute session window on every request and returns the new token here.
  const freshToken = res.headers.get('X-Swapify-Token');
  if (freshToken && App.token) { App.token = freshToken; localStorage.setItem('swapify_token', freshToken); }
  return data;
}
function setSession(token, user) {
  App.token = token;
  App.user = user;
  localStorage.setItem('swapify_token', token);
}
function clearSession() {
  App.token = ''; App.user = null;
  localStorage.removeItem('swapify_token');
}
async function refreshMe() {
  App.user = await api('GET', '/api/me');
  updateTopbar();
  return App.user;
}
function guard(fn) {
  return async function (e, ...rest) {
    try { await fn(e, ...rest); }
    catch (err) {
      if (err && err.message) toast(err.message, 'err');
      else console.error(err);
    }
  };
}

/* ------------------------------------------------------------------ ui bits */
function toast(message, type) {
  const root = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + (type || '');
  el.innerHTML = (type === 'ok' ? icon('check', 18) : type === 'err' ? icon('alert', 18) : icon('info', 18)) + '<div>' + esc(message) + '</div>';
  root.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, type === 'err' ? 5200 : 3400);
}
function openModal(opts) {
  const root = document.getElementById('modalRoot');
  root.innerHTML = '<div class="modal-back"><div class="modal ' + (opts.wide ? 'wide' : '') + '">' +
    '<div class="modal-head"><div><h3>' + esc(opts.title || '') + '</h3>' + (opts.sub ? '<p>' + esc(opts.sub) + '</p>' : '') + '</div>' +
    '<button class="modal-x" data-modal-x type="button">' + icon('x', 16) + '</button></div>' +
    '<div class="modal-body">' + (opts.body || '') + '</div>' +
    (opts.footer ? '<div class="modal-foot">' + opts.footer + '</div>' : '') + '</div></div>';
  const back = root.firstElementChild;
  const close = () => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  qs('[data-modal-x]', back).addEventListener('click', close);
  return { el: back, close, body: qs('.modal-body', back), foot: qs('.modal-foot', back) };
}
function confirmDialog(title, text, okLabel, danger) {
  return new Promise((resolve) => {
    const m = openModal({
      title,
      body: '<p class="small" style="margin:0;color:#475569">' + esc(text) + '</p>',
      footer: '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn ' + (danger ? 'btn-danger' : 'btn-primary') + '" data-ok type="button">' + esc(okLabel || 'Confirm') + '</button>'
    });
    qs('[data-cancel]', m.el).addEventListener('click', () => { m.close(); resolve(false); });
    qs('[data-ok]', m.el).addEventListener('click', () => { m.close(); resolve(true); });
  });
}
function withBusy(btn, fn) {
  if (!btn) return fn();
  const old = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = 'Please wait…';
  return Promise.resolve().then(fn).finally(() => { btn.disabled = false; btn.innerHTML = old; });
}
function emptyBox(iconName, title, text, actionHtml) {
  return '<div class="empty"><div class="e-ico">' + icon(iconName, 26) + '</div><b>' + esc(title) + '</b><p>' + esc(text || '') + '</p>' + (actionHtml || '') + '</div>';
}
function starsPicker(name, value) {
  let h = '<div class="star-pick" data-star-pick="' + name + '">';
  for (let i = 1; i <= 5; i++) h += '<button type="button" data-v="' + i + '" class="' + (i <= value ? 'on' : '') + '">★</button>';
  h += '</div><input type="hidden" name="' + name + '" value="' + value + '">';
  return h;
}
function wireStarPickers(root) {
  qsa('[data-star-pick]', root).forEach((box) => {
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const v = Number(b.dataset.v);
      const input = box.parentElement ? box.parentElement.querySelector('input[name="' + box.dataset.starPick + '"]') : null;
      if (input) input.value = v;
      qsa('button', box).forEach(x => x.classList.toggle('on', Number(x.dataset.v) <= v));
    });
  });
}
function dayOptions(selected) {
  return DAY_NAMES.map((d, i) => '<option value="' + i + '"' + (i === Number(selected) ? ' selected' : '') + '>' + iDayName(i) + '</option>').join('');
}

/* ------------------------------------------------------------------ shell */
const NAV_STUDENT = [
  { label: 'Learn' },
  { href: '/app', icon: 'home', text: 'Dashboard', title: 'Dashboard' },
  { href: '/app/explore', icon: 'search', text: 'Explore skills', title: 'Explore skills' },
  { href: '/app/matches', icon: 'sparkles', text: 'Matches', title: 'Matches for you' },
  { href: '/app/interests', icon: 'star', text: 'Interests', title: 'Learning interests' },
  { href: '/app/sessions', icon: 'calendar', text: 'Sessions', title: 'My sessions', count: 'sessions' },
  { href: '/app/favourites', icon: 'heart', text: 'Favourites', title: 'Favourite teachers' },
  { label: 'Teach' },
  { href: '/app/skills', icon: 'book', text: 'My skills', title: 'My skills' },
  { label: 'Account' },
  { href: '/app/wallet', icon: 'wallet', text: 'Wallet', title: 'My wallet' },
  { href: '/app/notifications', icon: 'bell', text: 'Notifications', title: 'Notifications', count: 'notifications' },
  { href: '/app/profile', icon: 'user', text: 'My profile', title: 'My profile' },
  { href: '/app/settings', icon: 'settings', text: 'Settings', title: 'Account settings' }
];
const NAV_ADMIN = [
  { label: 'Administration' },
  { href: '/app/admin', icon: 'home', text: 'Overview', title: 'Admin overview' },
  { href: '/app/admin/verify', icon: 'shield', text: 'Verification', title: 'Verification queue', count: 'verify' },
  { href: '/app/admin/users', icon: 'users', text: 'Users', title: 'User management' },
  { href: '/app/admin/reports', icon: 'flag', text: 'Reports', title: 'Reports', count: 'reports' },
  { href: '/app/admin/appeals', icon: 'scales', text: 'Appeals', title: 'Appeals', count: 'appeals' },
  { label: 'Configuration' },
  { href: '/app/admin/categories', icon: 'list', text: 'Categories', title: 'Skill categories' },
  { href: '/app/admin/policy', icon: 'wallet', text: 'Credit policy', title: 'Credit policy' },
  { href: '/app/admin/analytics', icon: 'chart', text: 'Analytics & export', title: 'Analytics and reporting' },
  { href: '/app/admin/audit', icon: 'clock', text: 'Audit log', title: 'Audit log' }
];
const PUBLIC_TITLES = {
  '/app/users': 'Teacher profile', '/app/sessions': 'Session'
};

function navFor(user) { return user && user.role === 'admin' ? NAV_ADMIN : NAV_STUDENT; }
function titleFor(path, user) {
  if (path.startsWith('/app/users/')) return 'Profile';
  if (path.startsWith('/app/sessions/')) return 'Session details';
  const nav = navFor(user);
  let best = null;
  for (const item of nav) {
    if (!item.href) continue;
    if ((path === item.href || path.startsWith(item.href + '/')) && (!best || item.href.length > best.href.length)) best = item;
  }
  return best ? best.title : 'Swapify';
}
function isNavActive(href, path) {
  if (href === '/app') return path === '/app';
  if (href === '/app/admin') return path === '/app/admin';
  return path === href || path.startsWith(href + '/');
}
function mountShell(path) {
  const root = document.getElementById('root');
  const user = App.user;
  const nav = navFor(user);
  const isAdmin = user.role === 'admin';
  const links = nav.map((item) => {
    if (item.label) return '<div class="side-label">' + esc(item.label) + '</div>';
    const active = isNavActive(item.href, path) ? ' active' : '';
    const count = item.count && App.navCounts[item.count] ? '<span class="side-count' + (item.count === 'notifications' || item.count === 'reports' || item.count === 'appeals' ? ' hot' : '') + '" data-count="' + item.count + '">' + App.navCounts[item.count] + '</span>'
      : item.count ? '<span class="side-count" data-count="' + item.count + '" style="display:none"></span>' : '';
    return '<a class="side-link' + active + '" href="#' + item.href + '">' + icon(item.icon, 18) + '<span>' + esc(item.text) + '</span>' + count + '</a>';
  }).join('');

  root.innerHTML =
    '<div class="sidebar-backdrop" id="sideBack"></div>' +
    '<div class="shell">' +
      '<aside class="sidebar" id="sidebar">' +
        '<a class="side-logo" href="/">' + logoMark(32) + 'Swapify<span class="side-role ' + (isAdmin ? 'admin' : '') + '">' + (isAdmin ? 'Admin' : 'Student') + '</span></a>' +
        links +
        '<div class="side-bottom">' +
          '<div class="side-user">' + avatar(user) + '<div><b>' + esc(user.name) + '</b><span>' + esc(isAdmin ? 'Platform admin' : (user.faculty || 'Student')) + '</span></div></div>' +
          '<button class="side-logout" id="logoutBtn" type="button">' + icon('logout', 17) + 'Log out</button>' +
        '</div>' +
      '</aside>' +
      '<div class="main-col">' +
        '<header class="topbar">' +
          '<button class="hamburger" id="hamburger" type="button" aria-label="Menu">' + icon('list', 18) + '</button>' +
          '<h1 id="pageTitle">' + esc(titleFor(path, user)) + '</h1>' +
          '<div class="top-right">' +
            (!isAdmin ? '<a class="chip-balance" href="#/app/wallet" title="Your credits"><span class="chip-coin">C</span><b>' + user.balance + '</b><span class="bl">credit' + (user.balance === 1 ? '' : 's') + '</span></a>' : '') +
            '<a class="icon-btn" href="#/app/notifications" title="Notifications">' + icon('bell', 18) + (user.unread ? '<span class="dot-badge" data-count="bell">' + user.unread + '</span>' : '<span class="dot-badge" data-count="bell" style="display:none"></span>') + '</a>' +
            '<a href="#/app/' + (isAdmin ? 'admin' : 'profile') + '" title="' + esc(user.name) + '" style="text-decoration:none">' + avatar(user) + '</a>' +
          '</div>' +
        '</header>' +
        '<main class="view" id="view"></main>' +
      '</div>' +
    '</div>';

  const sidebar = document.getElementById('sidebar');
  const back = document.getElementById('sideBack');
  const closeSide = () => { sidebar.classList.remove('open'); back.classList.remove('show'); };
  document.getElementById('hamburger').addEventListener('click', () => { sidebar.classList.add('open'); back.classList.add('show'); });
  back.addEventListener('click', closeSide);
  sidebar.addEventListener('click', (e) => { if (e.target.closest('.side-link')) closeSide(); });
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    try { await api('POST', '/api/auth/logout'); } catch (e) { /* already logged out */ }
    clearSession();
    location.hash = '#/login';
  });
  return document.getElementById('view');
}
function updateTopbar() {
  const u = App.user;
  if (!u || !document.querySelector('.shell')) return;
  const balanceEl = qs('.chip-balance');
  if (balanceEl) balanceEl.innerHTML = '<span class="chip-coin">C</span><b>' + u.balance + '</b><span class="bl">credit' + (u.balance === 1 ? '' : 's') + '</span>';
  const bell = qs('[data-count="bell"]');
  if (bell) { bell.textContent = u.unread || ''; bell.style.display = u.unread ? '' : 'none'; }
  const av = qs('.topbar a[href^="#/app/"] .avatar');
  if (av && !av.closest('.top-right')) { /* noop */ }
}
function updateNavBadges() {
  qsa('[data-count]').forEach((el) => {
    const key = el.dataset.count;
    if (key === 'bell') return;
    const n = App.navCounts[key] || 0;
    el.textContent = n || '';
    el.style.display = n ? '' : 'none';
  });
}
async function refreshNavCounts() {
  if (!App.user) return;
  try {
    if (App.user.role === 'admin') {
      const o = await api('GET', '/api/admin/overview');
      App.navCounts = { verify: o.pending_verification, reports: o.open_reports, appeals: o.appeals };
    } else {
      const [n, s] = await Promise.all([api('GET', '/api/notifications'), api('GET', '/api/sessions')]);
      const actionNeeded = s.sessions.filter(x => x.can.accept || x.can.respond_reschedule || (x.can.confirm && !x.confirmed.me)).length;
      App.navCounts = { notifications: n.unread, sessions: actionNeeded };
    }
    updateNavBadges();
  } catch (e) { /* badges are optional */ }
}

/* ------------------------------------------------------------------ router */
function view(pattern, handler, opts) {
  App.views.push({ parts: pattern.split('/').filter(Boolean), handler, opts: opts || {} });
}
function runCleanup() {
  for (const fn of App.cleanup) { try { fn(); } catch (e) { /* ignore */ } }
  App.cleanup = [];
}
function onLeave(fn) { App.cleanup.push(fn); }
function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const i = raw.indexOf('?');
  const path = (i >= 0 ? raw.slice(0, i) : raw) || '/';
  const query = Object.fromEntries(new URLSearchParams(i >= 0 ? raw.slice(i + 1) : ''));
  return { path, query };
}
function matchRoute(path) {
  const segs = path.split('/').filter(Boolean);
  for (const v of App.views) {
    if (v.parts.length !== segs.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < segs.length; i++) {
      const p = v.parts[i];
      if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(segs[i]);
      else if (p !== segs[i]) { ok = false; break; }
    }
    if (ok) return { view: v, params };
  }
  return null;
}
async function render() {
  runCleanup();
  document.getElementById('modalRoot').innerHTML = '';
  const { path, query } = parseHash();
  App.route = { path, query };

  if (!location.hash || location.hash === '#' || location.hash === '#/') {
    location.replace(App.token ? '#/app' : '#/login');
    return;
  }
  const m = matchRoute(path);
  const root = document.getElementById('root');
  if (!m) {
    if (App.token && App.user) {
      const c = mountShell(path);
      c.innerHTML = emptyBox('search', 'Page not found', 'The page you were looking for does not exist.', '<a class="btn btn-primary" href="#/app">Back to dashboard</a>');
    } else {
      root.innerHTML = '<div class="auth-main" style="min-height:100vh">' + emptyBox('search', 'Page not found', 'The page you were looking for does not exist.', '<a class="btn btn-primary" href="#/login">Go to login</a>') + '</div>';
    }
    return;
  }
  const { view: v, params } = m;
  try {
    if (v.opts.bare) {
      root.innerHTML = '';
      await v.handler({ root, params, query, path });
      return;
    }
    if (App.token && !App.user) {
      try { await refreshMe(); } catch (e) { if (!App.token) { location.hash = '#/login'; return; } }
    }
    if (!App.user) {
      location.hash = '#/login';
      return;
    }
    const u = App.user;
    if (u.role !== 'admin' && u.status !== 'active') {
      if (v.opts.statePage) {
        root.innerHTML = '';
        await v.handler({ root, params, query, path });
        return;
      }
      location.hash = (u.status === 'pending' || u.status === 'expired') ? '#/pending' : '#/appeal';
      return;
    }
    if (path.startsWith('/app/admin') && u.role !== 'admin') {
      const c = mountShell(path);
      c.innerHTML = emptyBox('lock', 'Admins only', 'This area is for platform administrators.', '<a class="btn btn-primary" href="#/app">Back to dashboard</a>');
      return;
    }
    if (u.role === 'admin' && path.startsWith('/app/') && !path.startsWith('/app/admin')) {
      location.hash = '#/app/admin';
      return;
    }
    const c = mountShell(path);
    await v.handler({ root: c, params, query, path });
    refreshNavCounts();
    c.scrollTop = 0;
  } catch (err) {
    console.error(err);
    const msg = err && err.message ? err.message : 'Something went wrong';
    const c = document.getElementById('view') || root;
    if (c) {
      c.innerHTML = '<div class="card">' + emptyBox('alert', 'Something went wrong', msg, '<button class="btn btn-primary" type="button" onclick="render()">Try again</button>') + '</div>';
    }
  }
}
function go(hash) { location.hash = hash; }
function reload() { render(); }
