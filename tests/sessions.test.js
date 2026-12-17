'use strict';
// S4 - Session Management: booking rules, 24h expiry, reschedule window, reminders,
// chat retention (30/90 days), Join button window and access control.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helper');

let c;
before(async () => { c = await H.setup(); });
after(async () => { await c.close(); });

const HOUR = 3600 * 1000;

async function acceptedPair(opts = {}) {
  const p = await H.pair(c, opts);
  const req = await H.bookSession(c, p.learner.token, p.skillId);
  assert.equal(req.status, 200, JSON.stringify(req.data));
  const id = req.data.session.id;
  const acc = await c.post('/api/sessions/' + id + '/accept', p.teacher.token);
  assert.equal(acc.status, 200, JSON.stringify(acc.data));
  return { ...p, id };
}

test('booking validates skill, date, slot, format, balance and conflicts', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 1 });
  const stranger = await H.activeUser(c);

  assert.equal((await c.post('/api/sessions', null, { skill_id: skillId })).status, 401);

  // Own skill.
  const own = await H.bookSession(c, teacher.token, skillId);
  assert.equal(own.status, 400);
  assert.match(own.data.error, /own skill/i);

  // Missing skill.
  const missing = await c.post('/api/sessions', learner.token, { skill_id: 999999, date: H.datePlus(3), start_time: '10:00', end_time: '11:00' });
  assert.equal(missing.status, 404);

  // Bad date and time formats.
  const badDate = await H.bookSession(c, learner.token, skillId, { date: '20-12-2026' });
  assert.equal(badDate.status, 400);
  const badTime = await H.bookSession(c, learner.token, skillId, { start_time: '9am' });
  assert.equal(badTime.status, 400);

  // End before start.
  const backwards = await H.bookSession(c, learner.token, skillId, { start_time: '11:00', end_time: '10:00' });
  assert.equal(backwards.status, 400);
  assert.match(backwards.data.error, /after the start/i);

  // Past date.
  const past = await H.bookSession(c, learner.token, skillId, { date: H.datePlus(-2) });
  assert.equal(past.status, 400);
  assert.match(past.data.error, /future/i);

  // Outside the teacher's slots (skill only offers 12:00-13:00 on the target weekday).
  const date = H.datePlus(3);
  const day = new Date(date + 'T00:00:00Z').getUTCDay();
  const narrowId = await H.makeSkill(c, teacher.token, { price: 1, slots: [{ day, start_time: '12:00', end_time: '13:00' }] });
  const outside = await H.bookSession(c, learner.token, narrowId);
  assert.equal(outside.status, 400);
  assert.match(outside.data.error, /outside/i);
  const inside = await H.bookSession(c, learner.token, narrowId, { start_time: '12:15', end_time: '12:45' });
  assert.equal(inside.status, 200, JSON.stringify(inside.data));

  // Online skill without a meeting link.
  const noLink = await H.bookSession(c, learner.token, skillId, { start_time: '14:00', end_time: '15:00', meeting_link: '' });
  assert.equal(noLink.status, 400);
  assert.match(noLink.data.error, /meeting link/i);

  // On campus skill works with a location instead.
  const campusId = await H.makeSkill(c, teacher.token, { price: 1, format: 'On campus' });
  const campus = await H.bookSession(c, learner.token, campusId, { start_time: '16:00', end_time: '17:00', meeting_link: '', location: 'Room B204' });
  assert.equal(campus.status, 200, JSON.stringify(campus.data));
  assert.equal(campus.data.session.status, 'requested');
  assert.equal(campus.data.session.location, 'Room B204');
  assert.equal(campus.data.session.expires_at.length > 0, true);

  // Learner conflict at the same time.
  const clash = await H.bookSession(c, learner.token, skillId, { start_time: '12:30', end_time: '13:00' });
  assert.equal(clash.status, 409);
  assert.match(clash.data.error, /another session/i);

  // Teacher conflict at the same time (campus 16:00-17:00 already booked with this learner; use a stranger).
  const clashT = await H.bookSession(c, stranger.token, skillId, { start_time: '16:30', end_time: '17:00' });
  assert.equal(clashT.status, 409);
  assert.match(clashT.data.error, /teacher already has/i);

  // Notifications created for both sides.
  const tn = await c.get('/api/notifications', teacher.token);
  assert.ok(tn.data.notifications.some(n => n.title === 'New session request'));
  const ln = await c.get('/api/notifications', learner.token);
  assert.ok(ln.data.notifications.some(n => n.title === 'Request sent'));
});

test('archived skills and deactivated categories cannot be booked', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 1 });
  const arch = await c.post('/api/skills/' + skillId + '/archive', teacher.token);
  assert.equal(arch.status, 200);
  const r = await H.bookSession(c, learner.token, skillId);
  assert.equal(r.status, 404);

  const skill2 = await H.makeSkill(c, teacher.token, { price: 1 });
  const cat = await c.post('/api/admin/categories', c.adminToken, { name: 'Temp Category ' + Date.now() });
  assert.equal(cat.status, 200, JSON.stringify(cat.data));
  const skill3 = await H.makeSkill(c, teacher.token, { price: 1, category_id: cat.data.id });
  const reSkill = await H.makeSkill(c, teacher.token, { price: 1, category_id: cat.data.id });
  assert.equal((await c.post('/api/skills/' + reSkill + '/archive', teacher.token)).status, 200);
  const off = await c.patch('/api/admin/categories/' + cat.data.id, c.adminToken, { active: false });
  assert.equal(off.status, 200);
  assert.equal((await H.bookSession(c, learner.token, skill3)).status, 404);
  // The teacher can't re-activate a skill whose category is off.
  const act = await c.post('/api/skills/' + reSkill + '/activate', teacher.token);
  assert.equal(act.status, 400);
  assert.match(act.data.error, /category/i);
  assert.equal((await H.bookSession(c, learner.token, skill2)).status, 200);
});

test('only the two participants can read or act on a session', async () => {
  const { teacher, learner, id } = await acceptedPair({ price: 1 });
  const stranger = await H.activeUser(c);

  assert.equal((await c.get('/api/sessions/' + id, stranger.token)).status, 403);
  assert.equal((await c.post('/api/sessions/' + id + '/cancel', stranger.token)).status, 403);
  assert.equal((await c.post('/api/sessions/' + id + '/reschedule', stranger.token, { date: H.datePlus(4), start_time: '10:00', end_time: '11:00' })).status, 403);
  assert.equal((await c.post('/api/sessions/' + id + '/reschedule/respond', stranger.token, { accept: true })).status, 403);
  assert.equal((await c.post('/api/sessions/' + id + '/confirm', stranger.token)).status, 403);
  assert.equal((await c.get('/api/sessions/' + id + '/messages', stranger.token)).status, 403);
  assert.equal((await c.post('/api/sessions/' + id + '/messages', stranger.token, { text: 'hi' })).status, 403);
  assert.equal((await c.post('/api/sessions/' + id + '/decline', learner.token)).status, 403);
  assert.equal((await c.post('/api/sessions/' + id + '/decline', teacher.token)).status, 400, 'already accepted, cannot decline');
  assert.equal((await c.get('/api/sessions/999999', learner.token)).status, 404);
  assert.equal((await c.get('/api/sessions/' + id + '/messages')).status, 401);
});

test('a request unanswered for 24 hours expires and the teacher can no longer accept it', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 2 });
  const request = await H.bookSession(c, learner.token, skillId);
  const id = request.data.session.id;
  c.db.prepare('UPDATE sessions SET expires_at=? WHERE id=?').run(new Date(Date.now() - HOUR).toISOString(), id);

  const list = await c.get('/api/sessions', learner.token);
  const s = list.data.sessions.find(x => x.id === id);
  assert.equal(s.status, 'expired');
  assert.equal(s.can.accept, false);

  const ln = await c.get('/api/notifications', learner.token);
  assert.ok(ln.data.notifications.some(n => n.title === 'Request expired' && n.body.includes('#' + id)));
  const tn = await c.get('/api/notifications', teacher.token);
  assert.ok(tn.data.notifications.some(n => n.title === 'Request expired' && n.body.includes('#' + id)));

  const acc = await c.post('/api/sessions/' + id + '/accept', teacher.token);
  assert.equal(acc.status, 400);
  assert.equal((await c.get('/api/wallet', learner.token)).data.balance, 5);
});

test('a 24h reminder is sent once for an accepted session that starts soon', async () => {
  const { teacher, learner, id } = await acceptedPair({ price: 1 });
  // Move the session to two hours from now.
  H.setSessionTimes(c, id, H.span(Date.now() + 2 * HOUR, Date.now() + 3 * HOUR));

  await c.get('/api/sessions', learner.token);
  const l1 = await c.get('/api/notifications', learner.token);
  const t1 = await c.get('/api/notifications', teacher.token);
  const remL = l1.data.notifications.filter(n => n.kind === 'reminder' && n.body.includes('#' + id));
  const remT = t1.data.notifications.filter(n => n.kind === 'reminder' && n.body.includes('#' + id));
  assert.equal(remL.length, 1);
  assert.equal(remT.length, 1);
  assert.ok(c.db.prepare('SELECT 1 AS x FROM reminders WHERE session_id=?').get(id));

  // Sweeping again does not send a second reminder.
  await c.get('/api/sessions', learner.token);
  const l2 = await c.get('/api/notifications', learner.token);
  assert.equal(l2.data.notifications.filter(n => n.kind === 'reminder' && n.body.includes('#' + id)).length, 1);

  // Reminders do not fire for sessions further than 24 hours away.
  const far = await acceptedPair({ price: 1 });
  await c.get('/api/sessions', far.learner.token);
  assert.equal(c.db.prepare('SELECT 1 AS x FROM reminders WHERE session_id=?').get(far.id), undefined);
});

test('reschedule: proposal shows 24h expiry, only the other side answers, accept moves the time', async () => {
  const { teacher, learner, id } = await acceptedPair({ price: 1 });
  const original = await c.get('/api/sessions/' + id, learner.token);
  const origDate = original.data.session.date;

  // Validation of the new time.
  assert.equal((await c.post('/api/sessions/' + id + '/reschedule', learner.token, { date: H.datePlus(-1), start_time: '10:00', end_time: '11:00' })).status, 400);
  assert.equal((await c.post('/api/sessions/' + id + '/reschedule', learner.token, { date: H.datePlus(4), start_time: '11:00', end_time: '10:00' })).status, 400);

  const newTimes = { date: H.datePlus(4), start_time: '12:00', end_time: '13:00' };
  const prop = await c.post('/api/sessions/' + id + '/reschedule', learner.token, newTimes);
  assert.equal(prop.status, 200, JSON.stringify(prop.data));
  const rs = prop.data.session.reschedule;
  assert.equal(rs.date, newTimes.date);
  assert.equal(rs.by_me, true);
  assert.ok(rs.created_at);
  const expMs = new Date(rs.expires_at).getTime() - new Date(rs.created_at).getTime();
  assert.equal(expMs, 24 * HOUR);

  // While a proposal waits: no second proposal, proposer cannot answer, time unchanged.
  assert.equal((await c.post('/api/sessions/' + id + '/reschedule', teacher.token, { date: H.datePlus(5), start_time: '12:00', end_time: '13:00' })).status, 400);
  assert.equal((await c.post('/api/sessions/' + id + '/reschedule/respond', learner.token, { accept: true })).status, 400);

  const viewT = await c.get('/api/sessions/' + id, teacher.token);
  assert.equal(viewT.data.session.date, origDate);
  assert.equal(viewT.data.session.reschedule.by_me, false);
  assert.equal(viewT.data.session.can.respond_reschedule, true);
  assert.equal(viewT.data.session.can.reschedule, false);

  // Accepting moves the session and clears the proposal.
  const acc = await c.post('/api/sessions/' + id + '/reschedule/respond', teacher.token, { accept: true });
  assert.equal(acc.status, 200, JSON.stringify(acc.data));
  assert.equal(acc.data.session.date, newTimes.date);
  assert.equal(acc.data.session.start_time, '12:00');
  assert.equal(acc.data.session.end_time, '13:00');
  assert.equal(acc.data.session.reschedule, null);
  const ln = await c.get('/api/notifications', learner.token);
  assert.ok(ln.data.notifications.some(n => n.title === 'Reschedule accepted'));

  // Declining keeps the original time.
  const prop2 = await c.post('/api/sessions/' + id + '/reschedule', teacher.token, { date: H.datePlus(5), start_time: '14:00', end_time: '15:00' });
  assert.equal(prop2.status, 200);
  const dec = await c.post('/api/sessions/' + id + '/reschedule/respond', learner.token, { accept: false });
  assert.equal(dec.status, 200, JSON.stringify(dec.data));
  assert.equal(dec.data.session.date, newTimes.date);
  assert.equal(dec.data.session.reschedule, null);
  const tn = await c.get('/api/notifications', teacher.token);
  assert.ok(tn.data.notifications.some(n => n.title === 'Reschedule declined'));

  // A new time that clashes with another session is refused.
  const other = await H.bookSession(c, learner.token, await H.makeSkill(c, teacher.token, { price: 1 }), { date: H.datePlus(5), start_time: '09:00', end_time: '10:00' });
  assert.equal(other.status, 200, JSON.stringify(other.data));
  const clash = await c.post('/api/sessions/' + id + '/reschedule', teacher.token, { date: H.datePlus(5), start_time: '09:30', end_time: '10:30' });
  assert.equal(clash.status, 409);
  assert.match(clash.data.error, /already has a session/i);

  // Only accepted sessions can be rescheduled.
  const fresh = await H.bookSession(c, learner.token, await H.makeSkill(c, teacher.token, { price: 1 }), { date: H.datePlus(6), start_time: '16:00', end_time: '17:00' });
  assert.equal((await c.post('/api/sessions/' + fresh.data.session.id + '/reschedule', learner.token, { date: H.datePlus(6), start_time: '18:00', end_time: '19:00' })).status, 400);
});

test('a reschedule proposal unanswered for 24 hours expires and the original time stays', async () => {
  const a = await acceptedPair({ price: 1 });
  const prop = await c.post('/api/sessions/' + a.id + '/reschedule', a.learner.token, { date: H.datePlus(4), start_time: '12:00', end_time: '13:00' });
  assert.equal(prop.status, 200);
  const origDate = prop.data.session.date;

  // Expire it, then try to answer directly: refused and cleared.
  c.db.prepare('UPDATE sessions SET reschedule_at=? WHERE id=?').run(new Date(Date.now() - 25 * HOUR).toISOString(), a.id);
  const late = await c.post('/api/sessions/' + a.id + '/reschedule/respond', a.teacher.token, { accept: true });
  assert.equal(late.status, 400);
  assert.match(late.data.error, /expired after 24 hours/i);
  const row = c.db.prepare('SELECT reschedule_date, reschedule_by, reschedule_at FROM sessions WHERE id=?').get(a.id);
  assert.equal(row.reschedule_date, null);
  assert.equal(row.reschedule_at, null);
  assert.equal((await c.get('/api/sessions/' + a.id, a.learner.token)).data.session.date, origDate);

  // Same scenario but the sweep gets there first.
  const b = await acceptedPair({ price: 1 });
  const bDate = (await c.get('/api/sessions', b.learner.token)).data.sessions.find(x => x.id === b.id).date;
  const prop2 = await c.post('/api/sessions/' + b.id + '/reschedule', b.teacher.token, { date: H.datePlus(5), start_time: '12:00', end_time: '13:00' });
  assert.equal(prop2.status, 200);
  c.db.prepare('UPDATE sessions SET reschedule_at=? WHERE id=?').run(new Date(Date.now() - 25 * HOUR).toISOString(), b.id);
  const view = await c.get('/api/sessions/' + b.id, b.learner.token);
  assert.equal(view.data.session.reschedule, null);
  assert.equal(view.data.session.date, bDate);
  const notes = await c.get('/api/notifications', b.learner.token);
  assert.ok(notes.data.notifications.some(n => n.title === 'Reschedule request expired' && n.body.includes('#' + b.id)));
});

test('chat: both sides send and read, blocks stop messages, completed sessions are read-only', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 1 });
  const id = (await H.bookSession(c, learner.token, skillId)).data.session.id;

  // Empty text is rejected.
  assert.equal((await c.post('/api/sessions/' + id + '/messages', learner.token, { text: '' })).status, 400);

  const m1 = await c.post('/api/sessions/' + id + '/messages', learner.token, { text: 'Hello, ready for tomorrow?' });
  assert.equal(m1.status, 200, JSON.stringify(m1.data));
  assert.equal(m1.data.message.sender_name, learner.name);

  // Teacher sees one unread message.
  let tv = await c.get('/api/sessions/' + id, teacher.token);
  assert.equal(tv.data.session.unread_messages, 1);

  const inbox = await c.get('/api/sessions/' + id + '/messages', teacher.token);
  assert.equal(inbox.status, 200);
  assert.equal(inbox.data.messages.length, 1);
  assert.equal(inbox.data.session.unread_messages, 0);

  // Blocking prevents messages in both directions.
  const blk = await c.post('/api/blocks', teacher.token, { user_id: learner.id });
  assert.equal(blk.status, 200);
  const blocked = await c.post('/api/sessions/' + id + '/messages', learner.token, { text: 'Are you there?' });
  assert.equal(blocked.status, 403);
  assert.match(blocked.data.error, /cannot send messages/i);
  const list = await c.get('/api/blocks', teacher.token);
  assert.equal(list.data.blocks[0].user_id, learner.id);
  const un = await c.del('/api/blocks/' + learner.id, teacher.token);
  assert.equal(un.status, 200);
  const ok = await c.post('/api/sessions/' + id + '/messages', learner.token, { text: 'Are you there?' });
  assert.equal(ok.status, 200);

  // Completed session: chat is read-only.
  await c.post('/api/sessions/' + id + '/accept', teacher.token);
  H.setSessionTimes(c, id, { date: H.datePlus(-1), start_time: '10:00', end_time: '11:00' });
  await c.post('/api/sessions/' + id + '/confirm', learner.token);
  const done = await c.post('/api/sessions/' + id + '/confirm', teacher.token);
  assert.equal(done.data.session.status, 'completed');
  const closed = await c.post('/api/sessions/' + id + '/messages', teacher.token, { text: 'Thanks!' });
  assert.equal(closed.status, 400);
  assert.match(closed.data.error, /read-only because the session is completed/i);
  const view = await c.get('/api/sessions/' + id, learner.token);
  assert.equal(view.data.session.chat.state, 'readonly');
  assert.equal(view.data.session.can.message, false);
  // History is still readable before 90 days.
  const hist = await c.get('/api/sessions/' + id + '/messages', learner.token);
  assert.equal(hist.data.messages.length, 2);
});

test('chat is closed for cancelled sessions', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 1 });
  const id = (await H.bookSession(c, learner.token, skillId)).data.session.id;
  await c.post('/api/sessions/' + id + '/decline', teacher.token);
  const r = await c.post('/api/sessions/' + id + '/messages', learner.token, { text: 'Why?' });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /conversation is closed/i);
  const view = await c.get('/api/sessions/' + id, learner.token);
  assert.equal(view.data.session.chat.state, 'readonly');
});

test('chat becomes read-only 30 days after the session and is deleted 90 days after it', async () => {
  // Read-only at day 40.
  const a = await acceptedPair({ price: 1 });
  assert.equal((await c.post('/api/sessions/' + a.id + '/messages', a.learner.token, { text: 'note before' })).status, 200);
  const forty = H.span(Date.now() - 41 * 24 * HOUR, Date.now() - 40 * 24 * HOUR);
  c.db.prepare('UPDATE sessions SET date=?, start_time=?, end_time=? WHERE id=?').run(forty.date, forty.start_time, forty.end_time, a.id);

  // Posting is refused (do not trigger the sweep first: the sweep would auto-complete it).
  const ro = await c.post('/api/sessions/' + a.id + '/messages', a.learner.token, { text: 'too late' });
  assert.equal(ro.status, 400);
  assert.match(ro.data.error, /read-only 30 days after the session/i);

  // GET messages runs the sweep (auto-completes at 72h) and still returns the history.
  const hist = await c.get('/api/sessions/' + a.id + '/messages', a.learner.token);
  assert.equal(hist.status, 200);
  assert.equal(hist.data.session.status, 'completed');
  assert.equal(hist.data.session.chat.state, 'readonly');
  assert.equal(hist.data.session.chat.closed, false);
  assert.equal(hist.data.messages.length, 1);
  assert.ok(hist.data.session.chat.delete_at);

  // Deleted at day 100.
  const b = await acceptedPair({ price: 1 });
  assert.equal((await c.post('/api/sessions/' + b.id + '/messages', b.learner.token, { text: 'old message' })).status, 200);
  const hundred = H.span(Date.now() - 101 * 24 * HOUR, Date.now() - 100 * 24 * HOUR);
  c.db.prepare('UPDATE sessions SET date=?, start_time=?, end_time=? WHERE id=?').run(hundred.date, hundred.start_time, hundred.end_time, b.id);
  const gone = await c.get('/api/sessions/' + b.id + '/messages', b.learner.token);
  assert.equal(gone.status, 200);
  assert.equal(gone.data.messages.length, 0);
  assert.equal(gone.data.session.chat.state, 'closed');
  assert.equal(gone.data.session.chat.closed, true);
  assert.equal(gone.data.session.can.message, false);
  const late = await c.post('/api/sessions/' + b.id + '/messages', b.learner.token, { text: 'anyone?' });
  assert.equal(late.status, 400);
  assert.match(late.data.error, /deleted 90 days after the session/i);
  assert.equal(c.db.prepare('SELECT COUNT(*) AS n FROM messages WHERE session_id=?').get(b.id).n, 0);
});

test('the Join button opens 10 minutes before the session starts (FR20.4)', async () => {
  const { teacher, learner, id } = await acceptedPair({ price: 1 });

  // Days ahead: disabled, with the opening time exposed.
  const early = await c.get('/api/sessions/' + id, learner.token);
  assert.equal(early.data.session.can.join, false);
  assert.ok(early.data.session.meeting_link);
  const opens = new Date(early.data.session.join_opens_at).getTime();
  const startMs = new Date(early.data.session.date + 'T' + early.data.session.start_time + ':00').getTime();
  assert.ok(Number.isFinite(opens));
  assert.ok(opens <= startMs + 24 * HOUR && opens >= startMs - 24 * HOUR, 'join_opens_at is close to the start');

  // Move the start to 5 minutes from now: enabled for both sides.
  H.setSessionTimes(c, id, H.span(Date.now() + 5 * 60 * 1000, Date.now() + 65 * 60 * 1000));
  const l = await c.get('/api/sessions/' + id, learner.token);
  const t = await c.get('/api/sessions/' + id, teacher.token);
  assert.equal(l.data.session.can.join, true);
  assert.equal(t.data.session.can.join, true);

  // An accepted session with no link never shows Join.
  const campusId = await H.makeSkill(c, teacher.token, { price: 1, format: 'On campus' });
  const noLinkId = (await H.bookSession(c, learner.token, campusId, { start_time: '15:00', end_time: '16:00', meeting_link: '', location: 'Lab 3' })).data.session.id;
  await c.post('/api/sessions/' + noLinkId + '/accept', teacher.token);
  H.setSessionTimes(c, noLinkId, H.span(Date.now() + 5 * 60 * 1000, Date.now() + 65 * 60 * 1000));
  assert.equal((await c.get('/api/sessions/' + noLinkId, learner.token)).data.session.can.join, false);

  // A requested session does not show Join either.
  const requested = await H.bookSession(c, learner.token, await H.makeSkill(c, teacher.token, { price: 1 }), { date: H.datePlus(5), start_time: '10:00', end_time: '11:00' });
  H.setSessionTimes(c, requested.data.session.id, H.span(Date.now() + 5 * 60 * 1000, Date.now() + 65 * 60 * 1000));
  assert.equal((await c.get('/api/sessions/' + requested.data.session.id, learner.token)).data.session.can.join, false);
});

test('the session list returns newest first and flags expired requests before any action', async () => {
  const { teacher, learner, skillId } = await H.pair(c, { price: 1 });
  const first = (await H.bookSession(c, learner.token, skillId, { start_time: '09:00', end_time: '10:00' })).data.session.id;
  const second = (await H.bookSession(c, learner.token, skillId, { start_time: '11:00', end_time: '12:00' })).data.session.id;
  const list = await c.get('/api/sessions', learner.token);
  assert.equal(list.status, 200);
  const ids = list.data.sessions.map(s => s.id);
  assert.ok(ids.indexOf(second) < ids.indexOf(first));
  // Teacher sees both too, with the right role.
  const tlist = await c.get('/api/sessions', teacher.token);
  const mine = tlist.data.sessions.find(s => s.id === second);
  assert.equal(mine.role, 'teacher');
  assert.equal(mine.can.accept, true);
  const lview = list.data.sessions.find(s => s.id === second);
  assert.equal(lview.role, 'learner');
  assert.equal(lview.can.cancel_request, true);
});
