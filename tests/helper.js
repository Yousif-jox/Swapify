'use strict';
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');

// Boots the whole API in-process on a throw-away SQLite file so node:test can drive
// real HTTP requests and still inspect/tweak the database directly when a test needs
// to simulate time passing (expired requests, old sessions, 14-day deletions...).
async function setup() {
  const dbFile = path.join(os.tmpdir(), 'swapify-test-' + process.pid + '-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.db');
  process.env.SWAPIFY_DB = dbFile;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_KEY;
  delete process.env.VERCEL;
  const { initDb, getDb } = require('../src/db');
  const { createRouter } = require('../src/router');
  const router = createRouter();
  for (const name of ['account', 'skills', 'discovery', 'sessions', 'credits', 'engagement', 'admin', 'notifications']) {
    require('../src/routes/' + name)(router);
  }
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return router.handle(req, res, url);
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });
  await initDb({ fresh: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;

  async function call(method, p, token, body) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + p, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : {}; } catch (e) { data = text; }
    return { status: res.status, data, headers: res.headers, newToken: res.headers.get('x-swapify-token') };
  }

  const c = {
    base,
    db: getDb(),
    U: require('../src/util'),
    call,
    get: (p, token) => call('GET', p, token),
    post: (p, token, body) => call('POST', p, token, body === undefined ? {} : body),
    patch: (p, token, body) => call('PATCH', p, token, body),
    del: (p, token) => call('DELETE', p, token),
    close: () => new Promise((resolve) => server.close(resolve)),
    adminToken: null,
    catId: null
  };

  const login = await call('POST', '/api/auth/login', null, { email: 'admin@aiu.edu.eg', password: 'Admin@1234' });
  assert.equal(login.status, 200, 'seeded admin can log in');
  c.adminToken = login.data.token;
  const cats = await call('GET', '/api/categories', null);
  c.catId = cats.data.categories[0].id;
  return c;
}

let seq = 0;
async function registerUser(c, opts = {}) {
  seq += 1;
  const email = opts.email || ('test' + Date.now().toString(36) + seq + '@aiu.edu.eg');
  const password = opts.password || 'Passw0rd1';
  const name = opts.name || ('Test Student ' + seq);
  const r = await c.post('/api/auth/register', null, { name, email, password, faculty: 'Engineering', year: 2 });
  assert.equal(r.status, 200, 'register: ' + JSON.stringify(r.data));
  const v = await c.post('/api/auth/verify', null, { email, code: r.data.dev_code });
  assert.equal(v.status, 200, 'verify: ' + JSON.stringify(v.data));
  return { email, password, name, token: v.data.token, id: v.data.user.id };
}

async function activeUser(c, opts = {}) {
  const u = await registerUser(c, opts);
  const a = await c.post('/api/admin/verification/' + u.id + '/approve', c.adminToken, {});
  assert.equal(a.status, 200, 'approve: ' + JSON.stringify(a.data));
  const l = await c.post('/api/auth/login', null, { email: u.email, password: u.password });
  assert.equal(l.status, 200, 'login: ' + JSON.stringify(l.data));
  u.token = l.data.token;
  return u;
}

function cairoWall(ms) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  });
  const p = {};
  for (const part of fmt.formatToParts(new Date(ms))) p[part.type] = part.value;
  return { date: p.year + '-' + p.month + '-' + p.day, time: (p.hour === '24' ? '00' : p.hour) + ':' + p.minute };
}

function datePlus(days) { return cairoWall(Date.now() + days * 24 * 3600 * 1000).date; }

// First date at least minDays ahead whose weekday (UTC-based, same as the slot check) is `weekday`.
function nextWeekday(minDays, weekday) {
  for (let i = minDays; i < minDays + 8; i++) {
    const d = datePlus(i);
    if (new Date(d + 'T00:00:00Z').getUTCDay() === weekday) return d;
  }
  throw new Error('no such weekday');
}

// Cairo wall-clock date/times for a session that started at startMs and ends at endMs.
function span(startMs, endMs) {
  const s = cairoWall(startMs), e = cairoWall(endMs);
  if (s.date === e.date) return { date: e.date, start_time: s.time, end_time: e.time };
  return { date: e.date, start_time: '00:00', end_time: e.time };
}

function fullWeekSlots() {
  const out = [];
  for (let d = 0; d < 7; d++) out.push({ day: d, start_time: '08:00', end_time: '23:00' });
  return out;
}

async function makeSkill(c, teacherToken, opts = {}) {
  const sk = await c.post('/api/skills', teacherToken, {
    title: opts.title || ('Test Skill ' + Date.now()),
    category_id: opts.category_id || c.catId,
    description: opts.description || 'A skill for tests, with enough words',
    price: opts.price || 2,
    level: 'Beginner',
    format: opts.format || 'Online'
  });
  assert.equal(sk.status, 200, 'create skill: ' + JSON.stringify(sk.data));
  const id = sk.data.skill.id;
  for (const sl of (opts.slots || fullWeekSlots())) {
    const r = await c.post('/api/skills/' + id + '/slots', teacherToken, { day: sl.day, start_time: sl.start_time, end_time: sl.end_time });
    assert.equal(r.status, 200, 'add slot: ' + JSON.stringify(r.data));
  }
  return id;
}

function bookSession(c, learnerToken, skillId, o = {}) {
  return c.post('/api/sessions', learnerToken, {
    skill_id: skillId,
    date: o.date || datePlus(3),
    start_time: o.start_time || '10:00',
    end_time: o.end_time || '11:00',
    topic: o.topic || 'Test topic',
    meeting_link: o.meeting_link !== undefined ? o.meeting_link : 'https://meet.example.com/test',
    location: o.location || ''
  });
}

// Teacher + learner + an active online skill, the starting point of most flows.
async function pair(c, opts = {}) {
  const teacher = await activeUser(c, { name: 'Teacher ' + seq });
  const learner = await activeUser(c, { name: 'Learner ' + seq });
  const skillId = await makeSkill(c, teacher.token, opts);
  return { teacher, learner, skillId };
}

function setSessionTimes(c, sessionId, times) {
  c.db.prepare('UPDATE sessions SET date=?, start_time=?, end_time=? WHERE id=?').run(times.date, times.start_time, times.end_time, sessionId);
}

module.exports = {
  setup, registerUser, activeUser, cairoWall, datePlus, nextWeekday, span, fullWeekSlots, makeSkill, bookSession, pair, setSessionTimes
};
