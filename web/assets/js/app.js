/* Swapify - router, app shell and session handling */

const App = {
  user: null,
  categories: null,
  routes: [],
  current: null,

  async refreshUser() {
    try {
      const res = await API.get('/api/session');
      this.user = res.user;
      return this.user;
    } catch (e) {
      this.user = null;
      return null;
    }
  }
};

/* --------------------------------------------------------------- routing */
function register(path, view, opts = {}) {
  const keys = [];
  const regex = new RegExp('^' + path.replace(/:[a-zA-Z]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
  App.routes.push({ path, regex, keys, view, auth: !!opts.auth, admin: !!opts.admin, bare: !!opts.bare });
}

register('/', LandingPage, { bare: true });
register('/login', LoginPage, { bare: true });
register('/register', RegisterPage, { bare: true });
register('/verify', VerifyPage, { bare: true });
register('/forgot', ForgotPage, { bare: true });
register('/reset', ResetPage, { bare: true });

register('/home', HomePage, { auth: true });
register('/search', SearchPage, { auth: true });
register('/skills/:id', SkillDetailPage, { auth: true });
register('/matching', MatchingPage, { auth: true });
register('/interests', InterestsPage, { auth: true });
register('/my-skills', MySkillsPage, { auth: true });
register('/sessions', SessionsPage, { auth: true });
register('/sessions/:id', SessionDetailPage, { auth: true });
register('/wallet', WalletPage, { auth: true });
register('/notifications', NotificationsPage, { auth: true });
register('/messages', MessagesPage, { auth: true });
register('/favorites', FavoritesPage, { auth: true });
register('/profile/:id', ProfilePage, { auth: true });
register('/settings', SettingsPage, { auth: true });
register('/report', ReportPage, { auth: true });

register('/admin', AdminDashboardPage, { auth: true, admin: true });
register('/admin/accounts', AdminAccountsPage, { auth: true, admin: true });
register('/admin/reports', AdminReportsPage, { auth: true, admin: true });
register('/admin/activity', AdminActivityPage, { auth: true, admin: true });
register('/admin/settings', AdminSettingsPage, { auth: true, admin: true });
register('/admin/summary', AdminSummaryPage, { auth: true, admin: true });

function parseHash() {
  const raw = (location.hash || '#/').slice(1);
  const [path, qs] = raw.split('?');
  const query = {};
  new URLSearchParams(qs || '').forEach((v, k) => { query[k] = v; });
  return { path: path || '/', query };
}

function go(path) {
  if (('#' + path) === location.hash) rerender();
  else location.hash = '#' + path;
}
window.go = go;

/* ------------------------------------------------------------- app shell */
const STUDENT_NAV = [
  { label: 'Discover', items: [
    { path: '/home', icon: 'home', label: 'Home' },
    { path: '/search', icon: 'search', label: 'Find a skill' },
    { path: '/matching', icon: 'zap', label: 'Smart matching' }
  ]},
  { label: 'My teaching', items: [
    { path: '/my-skills', icon: 'book', label: 'My skills' },
    { path: '/interests', icon: 'sparkles', label: 'Learning interests' }
  ]},
  { label: 'Activity', items: [
    { path: '/sessions', icon: 'calendar', label: 'Sessions' },
    { path: '/messages', icon: 'message', label: 'Messages', count: 'unread_messages' },
    { path: '/favorites', icon: 'heart', label: 'Favourites' }
  ]},
  { label: 'Account', items: [
    { path: '/wallet', icon: 'wallet', label: 'Wallet' },
    { path: '/notifications', icon: 'bell', label: 'Notifications', count: 'unread_notifications' },
    { path: '/settings', icon: 'settings', label: 'Settings' }
  ]}
];

const ADMIN_NAV = [
  { label: 'Governance', items: [
    { path: '/admin', icon: 'chart', label: 'Overview' },
    { path: '/admin/accounts', icon: 'users', label: 'Accounts' },
    { path: '/admin/reports', icon: 'flag', label: 'Reports' },
    { path: '/admin/activity', icon: 'book', label: 'Activity log' },
    { path: '/admin/settings', icon: 'sliders', label: 'Platform settings' },
    { path: '/admin/summary', icon: 'download', label: 'Summary report' }
  ]}
];

function navHTML(sections, path) {
  return sections.map(section => `
    <div class="nav-label">${section.label}</div>
    ${section.items.map(item => {
      const active = item.path === '/admin'
        ? path === '/admin'
        : path === item.path || path.startsWith(item.path + '/') ||
          (item.path === '/sessions' && path.startsWith('/sessions')) ||
          (item.path === '/my-skills' && path.startsWith('/my-skills'));
      const count = item.count && App.user ? App.user[item.count] : 0;
      return `<a class="nav-item ${active ? 'is-active' : ''}" href="#${item.path}">
        ${icon(item.icon)}<span>${item.label}</span>
        ${count ? `<span class="nav-count">${count}</span>` : ''}</a>`;
    }).join('')}`).join('');
}

function shellHTML(path) {
  const u = App.user;
  const isAdmin = u && u.role === 'admin';
  return `
  <div class="shell">
    <aside class="sidebar">
      <a class="logo" href="#/home"><span class="logo-mark">S</span><span>Swapify</span></a>
      <nav class="side-nav">
        ${navHTML(STUDENT_NAV, path)}
        ${isAdmin ? navHTML(ADMIN_NAV, path) : ''}
      </nav>
      <div class="side-foot">
        <div class="side-user" id="side-user">
          ${avatarHTML(u, 'sm')}
          <div style="min-width:0;flex:1">
            <div class="n" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(u ? u.name : '')}</div>
            <div class="r">${u ? (u.role === 'admin' ? 'Administrator' : `${u.credits_available} credits available`) : ''}</div>
          </div>
          <button class="icon-btn" id="logout-btn" title="Sign out">${icon('logout')}</button>
        </div>
      </div>
    </aside>
    <div class="sidebar-scrim" id="scrim"></div>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn menu-btn" id="menu-btn" aria-label="Open menu">${icon('menu')}</button>
        <div class="search-mini">
          ${icon('search')}
          <input class="input" id="global-search" placeholder="Search skills, teachers…"
            value="${esc((parseHash().query.q) || '')}" />
        </div>
        <div class="spacer"></div>
        ${isAdmin ? '' : `<a class="credits-pill" href="#/wallet" title="Open wallet">${icon('wallet')} ${u ? u.credits_available : 0} credits</a>`}
        <a class="icon-btn" href="#/messages" title="Messages">${icon('message')}
          ${u && u.unread_messages ? '<span class="badge-dot"></span>' : ''}</a>
        <a class="icon-btn" href="#/notifications" title="Notifications">${icon('bell')}
          ${u && u.unread_notifications ? '<span class="badge-dot"></span>' : ''}</a>
        <a href="#/profile/${u ? u.id : ''}" title="My profile">${avatarHTML(u, 'sm')}</a>
      </header>
      <main class="content" id="view"></main>
    </div>
  </div>`;
}

/* -------------------------------------------------------------- rendering */
async function renderRoute() {
  const { path, query } = parseHash();
  const route = App.routes.find(r => r.regex.test(path));
  const root = document.getElementById('app');

  if (!route) {
    root.innerHTML = `<div class="auth-main" style="min-height:100vh">
      <div class="auth-card center">
        <h1>Page not found</h1>
        <p class="sub">The page <b>${esc(path)}</b> does not exist.</p>
        <a class="btn" href="#/">Back to the landing page</a>
      </div></div>`;
    return;
  }

  if (route.auth && !App.user) await App.refreshUser();
  if (route.auth && !App.user) {
    toast('Please sign in to continue.', 'warn');
    location.hash = `#/login?next=${encodeURIComponent(path)}`;
    return;
  }
  if (route.admin && (!App.user || App.user.role !== 'admin')) {
    toast('That area is for administrators.', 'err');
    go('/home');
    return;
  }

  const params = {};
  const match = path.match(route.regex);
  route.keys.forEach((k, i) => { params[k] = match[i + 1]; });

  let result;
  try {
    result = await route.view(params, query);
  } catch (err) {
    if (err.status === 401) {
      App.user = null;
      toast('Your session expired. Please sign in again.', 'warn');
      location.hash = '#/login';
      return;
    }
    root.innerHTML = `<div class="content" style="padding:60px 20px;max-width:560px;margin:0 auto">
      ${emptyState('alert', 'Something went wrong', err.message || 'Please try again.',
        `<a class="btn btn-sm" href="#/home">Back to home</a>`)}</div>`;
    return;
  }

  App.current = { route, params, query };

  if (route.bare) {
    root.innerHTML = result.html;
    window.scrollTo(0, 0);
    if (result.mount) result.mount(root);
    return;
  }

  root.innerHTML = shellHTML(path);
  const view = root.querySelector('#view');
  view.innerHTML = result.html;
  window.scrollTo(0, 0);
  bindShell(root);
  if (result.mount) result.mount(view);
}

function bindShell(root) {
  const logout = root.querySelector('#logout-btn');
  if (logout) logout.onclick = async () => {
    const ok = await confirmDialog({ title: 'Sign out?', message: 'You can sign back in at any time.', confirmText: 'Sign out' });
    if (!ok) return;
    try { await API.post('/api/auth/logout', {}); } catch (e) { /* ignore */ }
    App.user = null;
    App.categories = null;
    toast('Signed out.');
    go('/');
  };
  const menu = root.querySelector('#menu-btn');
  if (menu) menu.onclick = () => document.body.classList.toggle('nav-open');
  const scrim = root.querySelector('#scrim');
  if (scrim) scrim.onclick = () => document.body.classList.remove('nav-open');
  root.querySelectorAll('.side-nav .nav-item').forEach(a => {
    a.onclick = () => document.body.classList.remove('nav-open');
  });
  const search = root.querySelector('#global-search');
  if (search) {
    search.onkeydown = (e) => {
      if (e.key === 'Enter') {
        go(`/search?q=${encodeURIComponent(search.value.trim())}`);
        document.body.classList.remove('nav-open');
      }
    };
  }
}

let renderToken = 0;
async function route() {
  const token = ++renderToken;
  await renderRoute();
  if (token !== renderToken) return;
}
function rerender() { route(); }
window.rerender = rerender;

/* ------------------------------------------------------------------- auth */
async function doLogin(email, password) {
  const res = await API.post('/api/auth/login', { email, password });
  App.user = res.user;
  await App.refreshUser();
  const next = parseHash().query.next;
  if (next) go(next);
  else go(App.user && App.user.role === 'admin' ? '/admin' : '/home');
  toast(`Welcome back, ${App.user.name.split(' ')[0]}!`);
}

async function quickLogin(role) {
  const creds = {
    learner: ['mohammed.abdelhamid.2025@aiu.edu.eg', 'Student@123'],
    teacher: ['ahmed.fayad.2025@aiu.edu.eg', 'Student@123'],
    admin: ['admin@aiu.edu.eg', 'Admin@123']
  }[role];
  if (!creds) return;
  toast('Signing in to the demo account…');
  try {
    await API.post('/api/auth/login', { email: creds[0], password: creds[1] });
    await App.refreshUser();
    go(role === 'admin' ? '/admin' : '/home');
    toast(`You are in as ${App.user.name}.`);
  } catch (e) {
    toast(e.message, 'err');
    go('/login');
  }
}

/* ------------------------------------------------------------------- boot */
window.addEventListener('hashchange', route);
window.addEventListener('DOMContentLoaded', async () => {
  await App.refreshUser();
  if (!location.hash) location.hash = App.user ? '#/home' : '#/';
  route();
});
