'use strict';
// S7/S10 - Admin panel: overview, users, categories, credit policy, analytics, export, audit.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helper');

let c;
before(async () => { c = await H.setup(); });
after(async () => { await c.close(); });

test('admin endpoints require an admin', async () => {
  const u = await H.activeUser(c);
  for (const p of ['/api/admin/overview', '/api/admin/verification', '/api/admin/users', '/api/admin/reports', '/api/admin/appeals', '/api/admin/categories', '/api/admin/policy', '/api/admin/analytics', '/api/admin/audit']) {
    const r = await c.get(p, u.token);
    assert.equal(r.status, 403, p);
  }
  assert.equal((await c.get('/api/admin/overview')).status, 401);
  assert.equal((await c.post('/api/admin/export', u.token)).status, 403);
});

test('overview returns the counters the admin dashboard needs', async () => {
  const r = await c.get('/api/admin/overview', c.adminToken);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.users.total >= 1);
  assert.ok(r.data.users.active >= 1);
  assert.equal(typeof r.data.users.pending, 'number');
  assert.equal(typeof r.data.users.suspended, 'number');
  assert.equal(typeof r.data.sessions, 'object');
  assert.equal(typeof r.data.credits_in_circulation, 'number');
  assert.equal(typeof r.data.open_reports, 'number');
  assert.equal(typeof r.data.appeals, 'number');
  assert.equal(typeof r.data.pending_verification, 'number');
  assert.ok(Array.isArray(r.data.recent_audit));
});

test('admin users list supports search and shows balances', async () => {
  const name = 'Zebra Searchable ' + Date.now().toString(36);
  const u = await H.activeUser(c, { name });
  const all = await c.get('/api/admin/users', c.adminToken);
  assert.equal(all.status, 200);
  assert.ok(all.data.users.some(x => x.id === u.id && x.balance === 5 && x.reputation.score === 3.5));
  const q = await c.get('/api/admin/users?q=Zebra', c.adminToken);
  assert.ok(q.data.users.length >= 1);
  assert.ok(q.data.users.every(x => x.name.includes('Zebra') || x.email.includes('zebra')));
  assert.equal((await c.get('/api/admin/users?q=' + encodeURIComponent(u.email), c.adminToken)).data.users[0].id, u.id);
});

test('categories can be added, renamed and deactivated', async () => {
  const listed = await c.get('/api/admin/categories', c.adminToken);
  assert.equal(listed.status, 200);
  assert.ok(listed.data.categories.length >= 8);
  assert.ok(listed.data.categories.every(x => typeof x.skills === 'number'));

  assert.equal((await c.post('/api/admin/categories', c.adminToken, { name: 'x' })).status, 400);
  assert.equal((await c.post('/api/admin/categories', c.adminToken, { name: listed.data.categories[0].name.toUpperCase() })).status, 409);
  const name = 'Robotics ' + Date.now().toString(36);
  const add = await c.post('/api/admin/categories', c.adminToken, { name });
  assert.equal(add.status, 200, JSON.stringify(add.data));
  const id = add.data.id;

  const pub = await c.get('/api/categories');
  assert.ok(pub.data.categories.some(x => x.id === id));

  const dupRename = await c.patch('/api/admin/categories/' + id, c.adminToken, { name: listed.data.categories[0].name });
  assert.equal(dupRename.status, 409);
  const ren = await c.patch('/api/admin/categories/' + id, c.adminToken, { name: name + ' Lab' });
  assert.equal(ren.status, 200, JSON.stringify(ren.data));
  assert.ok((await c.get('/api/categories')).data.categories.some(x => x.name === name + ' Lab'));

  const off = await c.patch('/api/admin/categories/' + id, c.adminToken, { active: false });
  assert.equal(off.status, 200);
  assert.ok(!(await c.get('/api/categories')).data.categories.some(x => x.id === id));
  // New skills can't pick an inactive category.
  const u = await H.activeUser(c);
  const badSkill = await c.post('/api/skills', u.token, { title: 'Robotics Basics', category_id: id, price: 2 });
  assert.equal(badSkill.status, 400);
  assert.equal((await c.patch('/api/admin/categories/999999', c.adminToken, { name: 'Ghost' })).status, 404);
  // Deactivated category still shows in the admin list.
  assert.ok((await c.get('/api/admin/categories', c.adminToken)).data.categories.some(x => x.id === id && x.active === 0));
});

test('analytics returns session stats, top lists and the last 7 days in Cairo time', async () => {
  const r = await c.get('/api/admin/analytics', c.adminToken);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.users.total >= 1);
  assert.ok(r.data.sessions.total >= 0);
  assert.equal(typeof r.data.sessions.completion_rate, 'number');
  assert.ok(Array.isArray(r.data.top_categories));
  assert.ok(Array.isArray(r.data.top_teachers));
  assert.ok(Array.isArray(r.data.ledger_totals));
  assert.equal(r.data.signups_last_7_days.length, 7);
  const today = c.U.localDate(new Date());
  const last = r.data.signups_last_7_days[6];
  assert.equal(last.day, today);
  assert.ok(last.signups >= 1, 'today includes the accounts created during the tests');
  const yesterday = r.data.signups_last_7_days[5];
  assert.ok(yesterday.day < last.day);
});

test('the CSV export link is private, expires, and is logged', async () => {
  const created = await c.post('/api/admin/export', c.adminToken);
  assert.equal(created.status, 200, JSON.stringify(created.data));
  assert.match(created.data.url, /^\/api\/export\/[0-9a-f]+$/);
  assert.ok(created.data.expires_at);

  const csv = await c.get(created.data.url);
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type') || '', /text\/csv/);
  assert.match(csv.headers.get('content-disposition') || '', /attachment; filename="swapify-export\.csv"/);
  assert.ok(csv.data.includes('USERS\n'));
  assert.ok(csv.data.includes('SESSIONS\n'));
  assert.ok(csv.data.includes('LEDGER\n'));
  assert.ok(csv.data.includes('RATINGS\n'));
  assert.ok(csv.data.includes('admin@aiu.edu.eg'));

  assert.equal((await c.get('/api/export/deadbeef')).status, 404);

  // Expired link.
  const second = await c.post('/api/admin/export', c.adminToken);
  const token = second.data.url.split('/').pop();
  c.db.prepare('UPDATE exports SET expires_at=? WHERE token=?').run(new Date(Date.now() - 1000).toISOString(), token);
  const expired = await c.get('/api/export/' + token);
  assert.equal(expired.status, 410);
  assert.match(expired.data.error, /expired/i);

  const audit = await c.get('/api/admin/audit', c.adminToken);
  assert.ok(audit.data.entries.some(e => e.action === 'export.create'));
  assert.ok(audit.data.entries.length <= 120 && audit.data.entries.length > 0);
});

test('publishing a new credit policy validates values and drives new limits', async () => {
  const pub = await c.get('/api/policy');
  assert.equal(pub.status, 200);
  const v1 = pub.data.policy;
  assert.equal(v1.version, 1);

  const hist = await c.get('/api/admin/policy', c.adminToken);
  assert.equal(hist.status, 200);
  assert.ok(hist.data.versions.length >= 1);
  assert.ok(hist.data.versions[0].author_name);

  assert.equal((await c.post('/api/admin/policy', c.adminToken, { starting_credits: 5, min_price: 1, max_price: 3 })).status, 400, 'nothing changed');
  assert.equal((await c.post('/api/admin/policy', c.adminToken, { starting_credits: 5, min_price: 4, max_price: 2 })).status, 400);
  assert.equal((await c.post('/api/admin/policy', c.adminToken, { starting_credits: 0, min_price: 1, max_price: 3 })).status, 400);

  // Publish the real change: 7 starting credits, price 2-4.
  const next = await c.post('/api/admin/policy', c.adminToken, { starting_credits: 7, min_price: 2, max_price: 4 });
  assert.equal(next.status, 200, JSON.stringify(next.data));
  assert.equal(next.data.policy.version, 2);
  assert.equal(next.data.policy.starting_credits, 7);
  assert.equal(next.data.policy.min_price, 2);
  assert.equal(next.data.policy.max_price, 4);
  assert.equal((await c.get('/api/policy')).data.policy.version, 2);

  // A new student gets 7 welcome credits.
  const u = await H.activeUser(c);
  const w = await c.get('/api/wallet', u.token);
  assert.equal(w.status, 200);
  assert.equal(w.data.balance, 7);
  assert.equal(w.data.policy.version, 2);

  // Skill prices are checked against the new 2-4 range.
  const cat = (await c.get('/api/categories')).data.categories[0].id;
  const tooCheap = await c.post('/api/skills', u.token, { title: 'Cheap Skill', category_id: cat, price: 1 });
  assert.equal(tooCheap.status, 400);
  assert.match(tooCheap.data.error, /between 2 and 4/i);
  const ok = await c.post('/api/skills', u.token, { title: 'Fine Skill', category_id: cat, price: 4 });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const tooDear = await c.post('/api/skills', u.token, { title: 'Dear Skill', category_id: cat, price: 5 });
  assert.equal(tooDear.status, 400);

  const hist2 = await c.get('/api/admin/policy', c.adminToken);
  assert.equal(hist2.data.versions[0].version, 2);
  const audit = await c.get('/api/admin/audit', c.adminToken);
  assert.ok(audit.data.entries.some(e => e.action === 'policy.publish' && e.target === 'policy:v2'));
});
