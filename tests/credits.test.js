'use strict';
// S5 - Credit System: wallet, ledger, reserves, refunds, transfers, adjustments.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helper');

let c;
before(async () => { c = await H.setup(); });
after(async () => { await c.close(); });

const START = 5; // policy starting credits

async function wallet(token) {
  const r = await c.get('/api/wallet', token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}

test('a fresh account starts with the policy starting credits and a welcome ledger row', async () => {
  const u = await H.activeUser(c);
  const w = await wallet(u.token);
  assert.equal(w.balance, START);
  assert.equal(w.ledger.length, 1);
  assert.equal(w.ledger[0].type, 'welcome');
  assert.equal(w.ledger[0].delta, START);
  assert.equal(w.totals.total_in, START);
  assert.equal(w.totals.reserved, 0);
  assert.equal(w.totals.earned, 0);
  assert.equal(w.policy.min_price, 1);
  assert.equal(w.policy.max_price, 3);
});

test('accepting a request reserves credits, cancelling at least 12h before refunds them', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 2 });
  const req = await H.bookSession(c, learner.token, skillId);
  assert.equal(req.status, 200, JSON.stringify(req.data));
  const id = req.data.session.id;

  // Only the teacher can accept.
  const bad = await c.post('/api/sessions/' + id + '/accept', learner.token);
  assert.equal(bad.status, 403);

  const acc = await c.post('/api/sessions/' + id + '/accept', teacher.token);
  assert.equal(acc.status, 200, JSON.stringify(acc.data));
  assert.equal(acc.data.session.status, 'accepted');

  let lw = await wallet(learner.token);
  assert.equal(lw.balance, START - 2);
  assert.equal(lw.totals.reserved, 2);
  assert.equal(lw.ledger[0].type, 'reserve');
  assert.equal(lw.ledger[0].delta, -2);
  assert.equal((await wallet(teacher.token)).balance, START);

  // Second accept is rejected.
  assert.equal((await c.post('/api/sessions/' + id + '/accept', teacher.token)).status, 400);

  const can = await c.get('/api/sessions/' + id, learner.token);
  assert.equal(can.data.session.can.cancel, true);

  const cancel = await c.post('/api/sessions/' + id + '/cancel', learner.token);
  assert.equal(cancel.status, 200, JSON.stringify(cancel.data));
  assert.equal(cancel.data.session.status, 'cancelled');

  lw = await wallet(learner.token);
  assert.equal(lw.balance, START);
  assert.equal(lw.totals.reserved, 0);
  assert.equal(lw.ledger[0].type, 'refund');
  assert.equal(lw.ledger[0].delta, 2);
});

test('teacher can cancel an accepted session and the learner is refunded', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 1 });
  const id = (await H.bookSession(c, learner.token, skillId)).data.session.id;
  await c.post('/api/sessions/' + id + '/accept', teacher.token);
  assert.equal((await wallet(learner.token)).balance, START - 1);
  const cancel = await c.post('/api/sessions/' + id + '/cancel', teacher.token);
  assert.equal(cancel.status, 200, JSON.stringify(cancel.data));
  assert.equal(cancel.data.session.status, 'cancelled');
  assert.equal((await wallet(learner.token)).balance, START);
  // Cancelling a cancelled session is refused.
  assert.equal((await c.post('/api/sessions/' + id + '/cancel', learner.token)).status, 400);
});

test('cancelling inside the 12h window is blocked with CANCEL_WINDOW', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 2 });
  const id = (await H.bookSession(c, learner.token, skillId)).data.session.id;
  await c.post('/api/sessions/' + id + '/accept', teacher.token);
  // Move the session to two hours from now: inside the 12h window.
  const soon = H.span(Date.now() + 2 * 3600 * 1000, Date.now() + 3 * 3600 * 1000);
  H.setSessionTimes(c, id, soon);
  const r = await c.get('/api/sessions/' + id, learner.token);
  assert.equal(r.data.session.can.cancel, false);
  assert.equal(r.data.session.can.cancel_too_late, true);
  const x = await c.post('/api/sessions/' + id + '/cancel', learner.token);
  assert.equal(x.status, 400);
  assert.equal(x.data.code, 'CANCEL_WINDOW');
  assert.equal((await wallet(learner.token)).balance, START - 2);
});

test('withdrawing a request before it is accepted moves no credits', async () => {
  const { learner, skillId, teacher } = await H.pair(c, { price: 3 });
  const id = (await H.bookSession(c, learner.token, skillId)).data.session.id;
  const w = await c.post('/api/sessions/' + id + '/cancel', learner.token);
  assert.equal(w.status, 200);
  assert.equal(w.data.session.status, 'cancelled');
  assert.equal((await wallet(learner.token)).balance, START);
  // A cancelled request cannot be accepted.
  assert.equal((await c.post('/api/sessions/' + id + '/accept', teacher.token)).status, 400);
});

test('declining a request moves no credits', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 2 });
  const id = (await H.bookSession(c, learner.token, skillId)).data.session.id;
  assert.equal((await c.post('/api/sessions/' + id + '/decline', learner.token)).status, 403);
  const d = await c.post('/api/sessions/' + id + '/decline', teacher.token, { reason: 'Busy that day' });
  assert.equal(d.status, 200, JSON.stringify(d.data));
  assert.equal(d.data.session.status, 'declined');
  assert.equal(d.data.session.decline_reason, 'Busy that day');
  assert.equal((await wallet(learner.token)).balance, START);
  assert.equal((await wallet(teacher.token)).balance, START);
  // Declining twice is refused.
  assert.equal((await c.post('/api/sessions/' + id + '/decline', teacher.token)).status, 400);
  const notes = await c.get('/api/notifications', learner.token);
  assert.ok(notes.data.notifications.some(n => n.title === 'Request declined' && n.body.includes('Busy that day')));
});

test('a learner without enough credits cannot request, and accept auto-declines if the balance dropped', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 3 });

  // Balance 5 -> request 3 is fine; push balance down to 2 before the teacher answers.
  const first = await H.bookSession(c, learner.token, skillId);
  assert.equal(first.status, 200, JSON.stringify(first.data));
  const adj = await c.post('/api/admin/credits/adjust', c.adminToken, { user_id: learner.id, delta: -3, reason: 'Test drop' });
  assert.equal(adj.status, 200, JSON.stringify(adj.data));
  assert.equal((await wallet(learner.token)).balance, 2);

  const rq = await c.post('/api/sessions', learner.token, { skill_id: skillId, date: H.datePlus(4), start_time: '10:00', end_time: '11:00', meeting_link: 'https://meet.example.com/x' });
  assert.equal(rq.status, 400);
  assert.equal(rq.data.code, 'INSUFFICIENT');

  const acc = await c.post('/api/sessions/' + first.data.session.id + '/accept', teacher.token);
  assert.equal(acc.status, 400);
  const row = c.db.prepare('SELECT status, decline_reason FROM sessions WHERE id=?').get(first.data.session.id);
  assert.equal(row.status, 'declined');
  assert.equal(row.decline_reason, 'Learner no longer has enough credits');
  assert.equal((await wallet(learner.token)).balance, 2);
  assert.equal((await wallet(teacher.token)).balance, START);
});

test('both confirmations transfer the credits to the teacher; ratings and badges unlock', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 2 });
  const id = (await H.bookSession(c, learner.token, skillId)).data.session.id;
  assert.equal((await c.post('/api/sessions/' + id + '/accept', teacher.token)).status, 200);
  H.setSessionTimes(c, id, { date: H.datePlus(-1), start_time: '10:00', end_time: '11:00' });

  const before = await c.get('/api/sessions/' + id, learner.token);
  assert.equal(before.data.session.can.confirm, true);
  const first = await c.post('/api/sessions/' + id + '/confirm', learner.token);
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data.completed, false);
  assert.equal((await wallet(teacher.token)).balance, START, 'credits stay reserved after one confirmation');
  assert.equal((await c.post('/api/sessions/' + id + '/confirm', learner.token)).status, 400, 'cannot confirm twice');

  const second = await c.post('/api/sessions/' + id + '/confirm', teacher.token);
  assert.equal(second.status, 200, JSON.stringify(second.data));
  assert.equal(second.data.completed, true);
  assert.equal(second.data.session.status, 'completed');

  const lw = await wallet(learner.token);
  assert.equal(lw.balance, START - 2);
  assert.equal(lw.totals.reserved, 0);
  const tw = await wallet(teacher.token);
  assert.equal(tw.balance, START + 2);
  assert.equal(tw.totals.earned, 2);
  assert.equal(tw.ledger[0].type, 'transfer');
  assert.equal(tw.ledger[0].delta, 2);

  // Confirming after completion is refused.
  assert.equal((await c.post('/api/sessions/' + id + '/confirm', teacher.token)).status, 400);

  // Badge for 1 taught session.
  const me = await c.get('/api/me', teacher.token);
  assert.ok(me.data.badges.some(b => Number(b.badge) === 1), JSON.stringify(me.data.badges));

  // Ratings: both sides, 1-5 stars, once per session.
  assert.equal((await c.post('/api/sessions/' + id + '/rate', learner.token, { stars: 6, review: 'x' })).status, 400);
  const r1 = await c.post('/api/sessions/' + id + '/rate', learner.token, { stars: 5, review: 'Excellent teacher' });
  assert.equal(r1.status, 200, JSON.stringify(r1.data));
  assert.equal(r1.data.session.rated.learner, true);
  assert.equal((await c.post('/api/sessions/' + id + '/rate', learner.token, { stars: 4 })).status, 409);
  const r2 = await c.post('/api/sessions/' + id + '/rate', teacher.token, { stars: 4, review: 'Attentive learner' });
  assert.equal(r2.status, 200, JSON.stringify(r2.data));
  assert.equal(r2.data.session.rated.teacher, true);

  const list = await c.get('/api/users/' + teacher.id + '/ratings', learner.token);
  assert.equal(list.status, 200);
  assert.equal(list.data.ratings.length, 1);
  assert.equal(list.data.ratings[0].stars, 5);
  // Bayesian score: (5 * 3.5 + 5) / 6 = 3.75
  assert.equal(list.data.reputation.score, 3.75);

  // A completed session cannot be rated by a stranger, nor a non-completed session.
  const stranger = await H.activeUser(c);
  assert.equal((await c.post('/api/sessions/' + id + '/rate', stranger.token, { stars: 5 })).status, 403);
  const other = await H.pair(c);
  const openId = (await H.bookSession(c, other.learner.token, other.skillId)).data.session.id;
  assert.equal((await c.post('/api/sessions/' + openId + '/rate', other.learner.token, { stars: 5 })).status, 400);
});

test('a no-show after the session ends refunds the learner and notifies the admin', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 2 });
  const id = (await H.bookSession(c, learner.token, skillId)).data.session.id;
  await c.post('/api/sessions/' + id + '/accept', teacher.token);
  assert.equal((await wallet(learner.token)).balance, START - 2);

  // Before the end time the report is refused.
  assert.equal((await c.post('/api/sessions/' + id + '/noshow', learner.token)).status, 400);

  // End the session one hour ago.
  H.setSessionTimes(c, id, H.span(Date.now() - 90 * 60 * 1000, Date.now() - 40 * 60 * 1000));
  const view = await c.get('/api/sessions/' + id, learner.token);
  assert.equal(view.data.session.can.noshow, true);

  assert.equal((await c.post('/api/sessions/' + id + '/noshow', teacher.token)).status, 403);
  const r = await c.post('/api/sessions/' + id + '/noshow', learner.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.session.status, 'no_show');

  const lw = await wallet(learner.token);
  assert.equal(lw.balance, START);
  assert.equal(lw.totals.reserved, 0);
  assert.equal(lw.ledger[0].type, 'refund');
  assert.equal((await wallet(teacher.token)).balance, START);
  const adminNotes = await c.get('/api/notifications', c.adminToken);
  assert.ok(adminNotes.data.notifications.some(n => n.title === 'No-show report' && n.body.includes('#' + id)));
});

test('the no-show window closes 24 hours after the session ends', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 1 });
  const id = (await H.bookSession(c, learner.token, skillId)).data.session.id;
  await c.post('/api/sessions/' + id + '/accept', teacher.token);
  H.setSessionTimes(c, id, { date: H.datePlus(-3), start_time: '10:00', end_time: '11:00' });
  // Do not trigger the sweep before calling noshow: the session must still be accepted.
  const r = await c.post('/api/sessions/' + id + '/noshow', learner.token);
  assert.equal(r.status, 400);
  assert.match(r.data.error, /window/i);
});

test('a session still accepted 72 hours after it ends is auto-completed and the teacher is paid', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 2 });
  const id = (await H.bookSession(c, learner.token, skillId)).data.session.id;
  await c.post('/api/sessions/' + id + '/accept', teacher.token);
  H.setSessionTimes(c, id, { date: H.datePlus(-5), start_time: '10:00', end_time: '11:00' });

  const list = await c.get('/api/sessions', learner.token); // triggers the sweep
  assert.equal(list.status, 200);
  const s = list.data.sessions.find(x => x.id === id);
  assert.equal(s.status, 'completed');
  assert.ok(s.completed_at);
  assert.equal((await wallet(teacher.token)).balance, START + 2);
  assert.equal((await wallet(teacher.token)).totals.earned, 2);
  const lw = await wallet(learner.token);
  assert.equal(lw.balance, START - 2);
  assert.equal(lw.totals.reserved, 0);
  const notes = await c.get('/api/notifications', teacher.token);
  assert.ok(notes.data.notifications.some(n => n.title.includes('completed') || n.body.includes('#' + id)));
});

test('admin credit adjustments validate input, log an audit row and notify the student', async () => {
  const u = await H.activeUser(c);
  const auth = await c.post('/api/admin/credits/adjust', u.token, { user_id: u.id, delta: 5, reason: 'hack' });
  assert.equal(auth.status, 403);

  assert.equal((await c.post('/api/admin/credits/adjust', c.adminToken, { user_id: u.id, delta: 0, reason: 'zero test' })).status, 400);
  assert.equal((await c.post('/api/admin/credits/adjust', c.adminToken, { user_id: u.id, delta: 99, reason: 'too much' })).status, 400);
  assert.equal((await c.post('/api/admin/credits/adjust', c.adminToken, { user_id: u.id, delta: 3, reason: 'no' })).status, 400);
  assert.equal((await c.post('/api/admin/credits/adjust', c.adminToken, { user_id: 999999, delta: 3, reason: 'ghost user' })).status, 404);
  assert.equal((await c.post('/api/admin/credits/adjust', c.adminToken, { user_id: u.id, delta: -50, reason: 'negative test' })).status, 400);

  const plus = await c.post('/api/admin/credits/adjust', c.adminToken, { user_id: u.id, delta: 7, reason: 'Helped with the workshop' });
  assert.equal(plus.status, 200, JSON.stringify(plus.data));
  assert.equal(plus.data.balance, START + 7);
  const minus = await c.post('/api/admin/credits/adjust', c.adminToken, { user_id: u.id, delta: -2, reason: 'Duplicate credit' });
  assert.equal(minus.status, 200, JSON.stringify(minus.data));
  assert.equal(minus.data.balance, START + 5);

  const w = await wallet(u.token);
  assert.equal(w.balance, START + 5);
  assert.equal(w.totals.total_in, START + 7);
  assert.equal(w.totals.total_out, 2);
  assert.equal(w.ledger[0].type, 'adjustment');
  assert.equal(w.ledger[0].note, 'Duplicate credit');

  const notes = await c.get('/api/notifications', u.token);
  assert.ok(notes.data.notifications.some(n => n.title === 'Credit adjustment' && n.body.includes('Helped with the workshop')));

  const audit = await c.get('/api/admin/audit', c.adminToken);
  assert.equal(audit.status, 200);
  assert.ok(audit.data.entries.some(e => e.action === 'credits.adjust' && String(e.target) === 'user:' + u.id));
});

test('the wallet requires an active account', async () => {
  const pending = await H.registerUser(c);
  const r = await c.get('/api/wallet', pending.token);
  assert.equal(r.status, 403);
  assert.equal(r.data.code, 'PENDING');
  assert.equal((await c.get('/api/wallet')).status, 401);
});
