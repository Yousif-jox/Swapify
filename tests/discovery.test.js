'use strict';
// S3 Search, S11 Matching (FR6.2 ranking), S8 Favourites, reports, blocks,
// public profiles and notification preferences.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helper');

let c;
before(async () => { c = await H.setup(); });
after(async () => { await c.close(); });

async function newCategory(name) {
  const r = await c.post('/api/admin/categories', c.adminToken, { name: name + ' ' + Date.now().toString(36) });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.id;
}

async function completeAndRate(teacher, learner, skillId, stars, o = {}) {
  const req = await H.bookSession(c, learner.token, skillId, o);
  assert.equal(req.status, 200, JSON.stringify(req.data));
  const id = req.data.session.id;
  const acc = await c.post('/api/sessions/' + id + '/accept', teacher.token);
  assert.equal(acc.status, 200, JSON.stringify(acc.data));
  H.setSessionTimes(c, id, { date: H.datePlus(-1), start_time: '10:00', end_time: '11:00' });
  assert.equal((await c.post('/api/sessions/' + id + '/confirm', learner.token)).status, 200);
  assert.equal((await c.post('/api/sessions/' + id + '/confirm', teacher.token)).status, 200);
  const rate = await c.post('/api/sessions/' + id + '/rate', learner.token, { stars, review: 'From the test' });
  assert.equal(rate.status, 200, JSON.stringify(rate.data));
  return id;
}

test('search filters by text, category, price, weekday and rating, and sorts the results', async () => {
  const catId = await newCategory('SearchCat');
  const t1 = await H.activeUser(c);
  const t2 = await H.activeUser(c);
  const viewer = await H.activeUser(c);
  const full = H.fullWeekSlots();
  const withoutTuesday = full.filter(s => s.day !== 2);
  const sk1 = await H.makeSkill(c, t1.token, { title: 'Alpha Guitar Basics', category_id: catId, price: 1, slots: withoutTuesday });
  const sk2 = await H.makeSkill(c, t2.token, { title: 'Beta Guitar Pro', category_id: catId, price: 3, slots: [{ day: 2, start_time: '08:00', end_time: '23:00' }] });

  const all = await c.get('/api/search?q=Guitar&category=' + catId, viewer.token);
  assert.equal(all.status, 200);
  assert.equal(all.data.count, 2);
  assert.deepEqual(all.data.results.map(r => r.id).sort(), [sk1, sk2].sort());
  assert.ok(all.data.results.every(r => r.teacher.id !== viewer.id));

  const cheap = await c.get('/api/search?category=' + catId + '&maxPrice=1', viewer.token);
  assert.deepEqual(cheap.data.results.map(r => r.id), [sk1]);
  const expensive = await c.get('/api/search?category=' + catId + '&minPrice=2&maxPrice=3', viewer.token);
  assert.deepEqual(expensive.data.results.map(r => r.id), [sk2]);

  // Tuesday only exists on sk2, Monday only on sk1.
  const tue = await c.get('/api/search?category=' + catId + '&day=2', viewer.token);
  assert.deepEqual(tue.data.results.map(r => r.id), [sk2]);
  const mon = await c.get('/api/search?category=' + catId + '&day=1', viewer.token);
  assert.deepEqual(mon.data.results.map(r => r.id), [sk1]);
  const tueCheap = await c.get('/api/search?category=' + catId + '&day=2&maxPrice=2', viewer.token);
  assert.equal(tueCheap.data.count, 0);

  const asc = await c.get('/api/search?category=' + catId + '&sort=price_asc', viewer.token);
  assert.deepEqual(asc.data.results.map(r => r.id), [sk1, sk2]);
  const desc = await c.get('/api/search?category=' + catId + '&sort=price_desc', viewer.token);
  assert.deepEqual(desc.data.results.map(r => r.id), [sk2, sk1]);

  const text = await c.get('/api/search?q=Alpha', viewer.token);
  assert.ok(text.data.results.some(r => r.id === sk1));
  assert.ok(!text.data.results.some(r => r.id === sk2));
  const byTeacher = await c.get('/api/search?q=' + encodeURIComponent(t2.name), viewer.token);
  assert.ok(byTeacher.data.results.some(r => r.id === sk2));

  // A teacher does not see their own skill in search.
  const self = await c.get('/api/search?category=' + catId, t1.token);
  assert.deepEqual(self.data.results.map(r => r.id), [sk2]);

  // Rating filter and rating sort: after a 5-star review t1 is 3.75, t2 stays at 3.5.
  const learner = await H.activeUser(c);
  await completeAndRate(t1, learner, sk1, 5);
  const rated = await c.get('/api/search?category=' + catId + '&minRating=3.6', viewer.token);
  assert.deepEqual(rated.data.results.map(r => r.id), [sk1]);
  const byRating = await c.get('/api/search?category=' + catId + '&sort=rating', viewer.token);
  assert.deepEqual(byRating.data.results.map(r => r.id), [sk1, sk2]);
  assert.equal(byRating.data.results[0].teacher.reputation.score, 3.75);
  assert.equal(byRating.data.results[0].teacher.reputation.count, 1);

  // Archived skills and deactivated categories drop out of search.
  await c.post('/api/skills/' + sk2 + '/archive', t2.token);
  assert.equal((await c.get('/api/search?category=' + catId, viewer.token)).data.count, 1);

  // Unauthenticated search is refused.
  assert.equal((await c.get('/api/search')).status, 401);
});

test('favourites flag teachers with and without a free slot this week (FR18.3)', async () => {
  const learner = await H.activeUser(c);
  const busy = await H.activeUser(c);
  const free = await H.activeUser(c);
  await H.makeSkill(c, busy.token, { title: 'No Slots Skill', slots: [] });
  await H.makeSkill(c, free.token, { title: 'Open Slots Skill' });

  assert.equal((await c.post('/api/favourites', learner.token, { teacher_id: learner.id })).status, 400);
  assert.equal((await c.post('/api/favourites', learner.token, { teacher_id: 999999 })).status, 404);
  assert.equal((await c.post('/api/favourites', learner.token, { teacher_id: busy.id })).status, 200);
  assert.equal((await c.post('/api/favourites', learner.token, { teacher_id: free.id })).status, 200);
  // Adding twice is harmless.
  assert.equal((await c.post('/api/favourites', learner.token, { teacher_id: free.id })).status, 200);

  const list = await c.get('/api/favourites', learner.token);
  assert.equal(list.status, 200);
  assert.equal(list.data.favourites.length, 2);
  const busyCard = list.data.favourites.find(f => f.id === busy.id);
  const freeCard = list.data.favourites.find(f => f.id === free.id);
  assert.equal(busyCard.has_free_slot, false);
  assert.equal(busyCard.skills[0].next_slot, null);
  assert.equal(freeCard.has_free_slot, true);
  assert.ok(freeCard.skills[0].next_slot);
  assert.ok(freeCard.skills[0].next_slot.date >= H.datePlus(0));
  assert.equal(freeCard.reputation.score, 3.5);

  // Removing works; unknown ids are a no-op.
  assert.equal((await c.del('/api/favourites/' + busy.id, learner.token)).status, 200);
  assert.equal((await c.get('/api/favourites', learner.token)).data.favourites.length, 1);
  assert.equal((await c.del('/api/favourites/424242', learner.token)).status, 200);
  assert.equal((await c.get('/api/favourites')).status, 401);
});

test('matches rank by rating, then shared free slots, then response rate (FR6.2)', async () => {
  const catId = await newCategory('MatchCat');
  const learner = await H.activeUser(c, { name: 'Matcher' });
  const helper = await H.activeUser(c, { name: 'Booking Helper' });

  // Four teachers in the new category.
  const A = await H.activeUser(c, { name: 'Teacher A' });
  const B = await H.activeUser(c, { name: 'Teacher B' });
  const C = await H.activeUser(c, { name: 'Teacher C' });
  const D = await H.activeUser(c, { name: 'Teacher D' });
  const skA = await H.makeSkill(c, A.token, { title: 'Skill A', category_id: catId, price: 1, slots: [{ day: 2, start_time: '08:00', end_time: '23:00' }] });
  const skB = await H.makeSkill(c, B.token, { title: 'Skill B', category_id: catId, price: 1, slots: [{ day: 1, start_time: '11:00', end_time: '13:00' }] });
  const skC = await H.makeSkill(c, C.token, { title: 'Skill C', category_id: catId, price: 1, slots: [{ day: 2, start_time: '08:00', end_time: '23:00' }] });
  const skD = await H.makeSkill(c, D.token, { title: 'Skill D', category_id: catId, price: 1, slots: [{ day: 2, start_time: '08:00', end_time: '23:00' }] });

  // The learner offers a skill with a Monday 10:00-12:00 slot: only B's Monday 11:00-13:00 slot overlaps it.
  await H.makeSkill(c, learner.token, { title: 'My Monday Skill', category_id: catId, price: 1, slots: [{ day: 1, start_time: '10:00', end_time: '12:00' }] });
  const interest = await c.post('/api/interests', learner.token, { category_id: catId, skill_name: '' });
  assert.equal(interest.status, 200, JSON.stringify(interest.data));

  // A: higher rating (one 5-star review -> score 3.75).
  const monday = H.nextWeekday(2, 1);
  const tuesday = H.nextWeekday(2, 2);
  await completeAndRate(A, helper, skA, 5, { date: tuesday, start_time: '10:00', end_time: '11:00' });

  // B: answered a request (response rate 1) and has the slot overlap.
  const reqB = await H.bookSession(c, helper.token, skB, { date: monday, start_time: '11:00', end_time: '12:00' });
  assert.equal(reqB.status, 200, JSON.stringify(reqB.data));
  assert.equal((await c.post('/api/sessions/' + reqB.data.session.id + '/accept', B.token)).status, 200);

  // D: never answered a request (it expired) -> response rate 0.
  const reqD = await H.bookSession(c, helper.token, skD, { date: tuesday, start_time: '10:00', end_time: '11:00' });
  assert.equal(reqD.status, 200, JSON.stringify(reqD.data));
  c.db.prepare('UPDATE sessions SET expires_at=? WHERE id=?').run(new Date(Date.now() - 3600 * 1000).toISOString(), reqD.data.session.id);
  await c.get('/api/sessions', helper.token); // sweep expires it

  // C: no sessions at all -> response rate 0, same as D.

  const m = await c.get('/api/matches', learner.token);
  assert.equal(m.status, 200, JSON.stringify(m.data));
  assert.equal(m.data.has_interests, true);
  assert.equal(m.data.interest_count, 1);
  const cards = m.data.matches;
  assert.equal(cards.length, 4, JSON.stringify(cards.map(x => x.title)));
  assert.deepEqual(cards.map(x => x.teacher.id), [A.id, B.id, C.id, D.id]);
  assert.deepEqual(cards.map(x => x.id), [skA, skB, skC, skD]);

  const [cA, cB, cC, cD] = cards;
  assert.equal(cA.fit, 3.75);
  assert.equal(cA.overlap, 0);
  assert.equal(cB.fit, 3.5);
  assert.equal(cB.overlap, 1);
  assert.equal(cB.response_rate, 1);
  assert.equal(cD.overlap, 0);
  assert.equal(cD.response_rate, 0);
  assert.equal(cC.overlap, 0);
  assert.equal(cC.response_rate, 0);
  assert.equal(cB.reason, 'You are interested in ' + c.db.prepare('SELECT name FROM categories WHERE id=?').get(catId).name);
  assert.ok(cB.next_slot, 'next_slot is filled in');
  // The learner's own skill is never matched back to them.
  assert.ok(cards.every(x => x.teacher.id !== learner.id));

  // Dismissing B removes it from the list (the fallback top-up doesn't bring it back).
  assert.equal((await c.post('/api/matches/dismiss', learner.token, { teacher_id: B.id })).status, 200);
  assert.equal((await c.post('/api/matches/dismiss', learner.token, { teacher_id: B.id })).status, 200);
  const after = await c.get('/api/matches', learner.token);
  assert.ok(!after.data.matches.some(x => x.teacher.id === B.id));
  assert.ok(after.data.matches.some(x => x.id === skA));

  // A learner with no interests gets the fallback list of top rated skills.
  const fresh = await H.activeUser(c);
  const fb = await c.get('/api/matches', fresh.token);
  assert.equal(fb.status, 200);
  assert.equal(fb.data.has_interests, false);
  assert.equal(fb.data.reason, 'Top rated skills right now');
  assert.ok(fb.data.matches.length > 0);
  assert.ok(fb.data.matches.every(x => x.reason === 'Add your learning interests to personalise this list'));
  // Sorted best first.
  for (let i = 1; i < fb.data.matches.length; i++) {
    assert.ok(fb.data.matches[i - 1].fit >= fb.data.matches[i].fit);
  }
});

test('interests can be added once and removed', async () => {
  const u = await H.activeUser(c);
  assert.equal((await c.post('/api/interests', u.token, { category_id: c.catId, skill_name: 'Piano' })).status, 200);
  const dup = await c.post('/api/interests', u.token, { category_id: c.catId, skill_name: 'Piano' });
  assert.equal(dup.status, 409);
  assert.equal((await c.post('/api/interests', u.token, { category_id: 999999, skill_name: 'X' })).status, 400);
  const list = await c.get('/api/interests', u.token);
  assert.equal(list.data.interests.length, 1);
  const id = list.data.interests[0].id;
  assert.equal((await c.del('/api/interests/' + id, u.token)).status, 200);
  assert.equal((await c.del('/api/interests/' + id, u.token)).status, 404);
  assert.equal((await c.get('/api/interests', u.token)).data.interests.length, 0);
});

test('public profile shows skills, reputation and badges; reports go to the admin', async () => {
  const teacher = await H.activeUser(c, { name: 'Profile Teacher' });
  const learner = await H.activeUser(c, { name: 'Profile Learner' });
  const skillId = await H.makeSkill(c, teacher.token, { title: 'Profile Skill', price: 1 });
  await completeAndRate(teacher, learner, skillId, 5);

  const prof = await c.get('/api/users/' + teacher.id, learner.token);
  assert.equal(prof.status, 200, JSON.stringify(prof.data));
  assert.equal(prof.data.user.name, 'Profile Teacher');
  assert.equal(prof.data.user.reputation.score, 3.75);
  assert.equal(prof.data.user.completed_as_teacher, 1);
  assert.equal(prof.data.user.badges.length, 1);
  assert.equal(prof.data.skills.length, 1);
  assert.equal(prof.data.skills[0].title, 'Profile Skill');
  assert.equal(prof.data.ratings.length, 1);
  assert.equal(prof.data.ratings[0].stars, 5);
  assert.equal((await c.get('/api/users/999999', learner.token)).status, 404);
  assert.equal((await c.get('/api/users/' + teacher.id)).status, 401);

  // Reports: validation and admin resolution.
  assert.equal((await c.post('/api/reports', learner.token, { target_type: 'user', target_id: teacher.id, reason: 'Not a real reason' })).status, 400);
  assert.equal((await c.post('/api/reports', learner.token, { target_type: 'user', target_id: learner.id, reason: 'Spam or scam' })).status, 400);
  assert.equal((await c.post('/api/reports', learner.token, { target_type: 'user', target_id: 999999, reason: 'Fake profile' })).status, 404);
  assert.equal((await c.post('/api/reports', learner.token, { target_type: 'session', target_id: 999999, reason: 'No-show' })).status, 404);
  const stranger = await H.activeUser(c);
  const rUser = await c.post('/api/reports', learner.token, { target_type: 'user', target_id: teacher.id, reason: 'Harassment or rude behaviour', details: 'Rude in chat' });
  assert.equal(rUser.status, 200, JSON.stringify(rUser.data));

  const list = await c.get('/api/admin/reports', c.adminToken);
  assert.equal(list.status, 200);
  const rep = list.data.reports.find(r => r.id === rUser.data.report_id);
  assert.ok(rep);
  assert.equal(rep.status, 'open');
  assert.equal(rep.target.user.id, teacher.id);
  assert.equal((await c.get('/api/admin/reports', learner.token)).status, 403);

  assert.equal((await c.post('/api/admin/reports/' + rep.id + '/resolve', c.adminToken, { decision: '' })).status, 400);
  const res = await c.post('/api/admin/reports/' + rep.id + '/resolve', c.adminToken, { decision: 'Warned the teacher', suspend_user_id: teacher.id });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.suspended_user_id, teacher.id);
  assert.equal(c.db.prepare('SELECT status FROM users WHERE id=?').get(teacher.id).status, 'suspended');
  assert.equal((await c.post('/api/admin/reports/' + rep.id + '/resolve', c.adminToken, { decision: 'Twice' })).status, 400);
  assert.equal((await c.post('/api/admin/reports/999999/resolve', c.adminToken, { decision: 'Ghost' })).status, 404);

  // Suspended teachers drop out of search and public profile skills, and cannot be booked.
  const prof2 = await c.get('/api/users/' + teacher.id, stranger.token);
  assert.equal(prof2.data.skills.length, 0);
  const blockedBook = await H.bookSession(c, stranger.token, skillId);
  assert.equal(blockedBook.status, 404);
  const notes = await c.get('/api/notifications', learner.token);
  assert.ok(notes.data.notifications.some(n => n.title === 'Report reviewed'));

  // Session reports require the reporter to be a participant.
  const s = await H.bookSession(c, stranger.token, await H.makeSkill(c, learner.token, { price: 1 }));
  assert.equal(s.status, 200, JSON.stringify(s.data));
  // The suspended teacher's token no longer loads the account at all.
  assert.equal((await c.post('/api/reports', teacher.token, { target_type: 'session', target_id: s.data.session.id, reason: 'No-show' })).status, 401);
  const outsider = await H.activeUser(c);
  assert.equal((await c.post('/api/reports', outsider.token, { target_type: 'session', target_id: s.data.session.id, reason: 'No-show' })).status, 403);
  assert.equal((await c.post('/api/reports', stranger.token, { target_type: 'session', target_id: s.data.session.id, reason: 'No-show' })).status, 200);
});

test('blocking rules and the blocks list', async () => {
  const a = await H.activeUser(c);
  const b = await H.activeUser(c);
  assert.equal((await c.post('/api/blocks', a.token, { user_id: a.id })).status, 400);
  assert.equal((await c.post('/api/blocks', a.token, { user_id: 999999 })).status, 404);
  assert.equal((await c.post('/api/blocks', a.token, { user_id: b.id })).status, 200);
  assert.equal((await c.post('/api/blocks', a.token, { user_id: b.id })).status, 200, 'blocking twice is harmless');
  const list = await c.get('/api/blocks', a.token);
  assert.equal(list.data.blocks.length, 1);
  assert.equal(list.data.blocks[0].user_id, b.id);
  assert.equal(list.data.blocks[0].name, b.name);
  assert.equal((await c.get('/api/blocks', b.token)).data.blocks.length, 0);
  assert.equal((await c.del('/api/blocks/' + b.id, a.token)).status, 200);
  assert.equal((await c.get('/api/blocks', a.token)).data.blocks.length, 0);
});

test('notification read flags and mute preferences', async () => {
  const u = await H.activeUser(c);
  const list = await c.get('/api/notifications', u.token);
  assert.ok(list.data.notifications.length > 0);
  const first = list.data.notifications[0];
  assert.equal(first.read_at, null);
  assert.equal(list.data.unread, list.data.notifications.length);

  assert.equal((await c.post('/api/notifications/' + first.id + '/read', u.token)).status, 200);
  let again = await c.get('/api/notifications', u.token);
  assert.equal(again.data.unread, list.data.notifications.length - 1);
  assert.ok(again.data.notifications.find(n => n.id === first.id).read_at);

  assert.equal((await c.post('/api/notifications/read-all', u.token)).status, 200);
  again = await c.get('/api/notifications', u.token);
  assert.equal(again.data.unread, 0);

  const prefs = await c.get('/api/notification-prefs', u.token);
  assert.equal(prefs.status, 200);
  assert.equal(prefs.data.kinds.length, 8);
  assert.ok(prefs.data.kinds.every(k => k.muted === false && k.label));
  assert.equal((await c.post('/api/notification-prefs', u.token, { kind: 'nope', muted: true })).status, 400);
  assert.equal((await c.post('/api/notification-prefs', u.token, { kind: 'message', muted: true })).status, 200);
  assert.equal((await c.get('/api/notification-prefs', u.token)).data.kinds.find(k => k.kind === 'message').muted, true);
  assert.ok((await c.get('/api/notifications', u.token)).data.muted.includes('message'));
  assert.equal((await c.post('/api/notification-prefs', u.token, { kind: 'message', muted: false })).status, 200);
  assert.equal((await c.get('/api/notification-prefs', u.token)).data.kinds.find(k => k.kind === 'message').muted, false);
});
