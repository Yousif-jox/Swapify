'use strict';
// S1 - User & Account: registration, verification codes, 7-day pending expiry and
// re-send, login states, profile, password, e-mail change, password reset, export,
// 14-day deletion grace period and the 30-minute sliding token (NFR2).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helper');

let c;
before(async () => { c = await H.setup(); });
after(async () => { await c.close(); });

const DAY = 24 * 3600 * 1000;

test('registration validates the e-mail, password, year and duplicates', async () => {
  const base = { name: 'New Student', email: 'new.student@aiu.edu.eg', password: 'Passw0rd1', faculty: 'Engineering', year: 2 };

  const badMail = await c.post('/api/auth/register', null, { ...base, email: 'someone@gmail.com' });
  assert.equal(badMail.status, 400);
  assert.match(badMail.data.error, /aiu\.edu\.eg/i);

  const shortPw = await c.post('/api/auth/register', null, { ...base, password: 'abc' });
  assert.equal(shortPw.status, 400);
  const weakPw = await c.post('/api/auth/register', null, { ...base, password: 'abcdefgh' });
  assert.equal(weakPw.status, 400);

  const badYear = await c.post('/api/auth/register', null, { ...base, year: 9 });
  assert.equal(badYear.status, 400);

  const ok = await c.post('/api/auth/register', null, base);
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.match(ok.data.dev_code, /^\d{6}$/);
  assert.equal((await c.post('/api/auth/verify', null, { email: base.email, code: ok.data.dev_code })).status, 200);

  const dup = await c.post('/api/auth/register', null, base);
  assert.equal(dup.status, 409);
  assert.equal(dup.data.code, 'EMAIL_TAKEN');

  // A half-registered (unverified) account is re-sent a fresh code instead.
  const fresh = await c.post('/api/auth/register', null, { ...base, email: 'half.done@aiu.edu.eg' });
  assert.equal(fresh.status, 200);
  const again = await c.post('/api/auth/register', null, { ...base, email: 'half.done@aiu.edu.eg', password: 'Passw0rd2' });
  assert.equal(again.status, 200, JSON.stringify(again.data));
  assert.equal(again.data.resent, true);
  assert.match(again.data.dev_code, /^\d{6}$/);
  const v = await c.post('/api/auth/verify', null, { email: 'half.done@aiu.edu.eg', code: again.data.dev_code });
  assert.equal(v.status, 200);
  assert.equal(v.data.user.status, 'pending');
});

test('verification codes: wrong attempts are counted, expire, and resend is rate limited', async () => {
  const email = 'codes.test@aiu.edu.eg';
  const reg = await c.post('/api/auth/register', null, { name: 'Codes Test', email, password: 'Passw0rd1' });
  assert.equal(reg.status, 200);

  // Resend right away is limited.
  const limited = await c.post('/api/auth/resend', null, { email });
  assert.equal(limited.status, 429);
  assert.equal(limited.data.code, 'RATE_LIMIT');
  assert.equal((await c.post('/api/auth/resend', null, { email: 'nobody.here@aiu.edu.eg' })).status, 404);

  // Wrong code is rejected and the counter goes up.
  const wrong = await c.post('/api/auth/verify', null, { email, code: '000000' });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.data.code, 'WRONG_CODE');
  const row = c.db.prepare("SELECT v.* FROM verification_codes v JOIN users u ON u.id=v.user_id WHERE u.email=? AND v.purpose='email'").get(email);
  assert.equal(row.attempts, 1);

  // Expired code.
  c.db.prepare('UPDATE verification_codes SET expires_at=? WHERE id=?').run(new Date(Date.now() - 1000).toISOString(), row.id);
  const expired = await c.post('/api/auth/verify', null, { email, code: reg.data.dev_code });
  assert.equal(expired.status, 400);
  assert.equal(expired.data.code, 'EXPIRED');
  // The expired row was removed, so the same code now reports NO_CODE.
  const gone = await c.post('/api/auth/verify', null, { email, code: reg.data.dev_code });
  assert.equal(gone.status, 400);
  assert.equal(gone.data.code, 'NO_CODE');

  // Unknown e-mail / user.
  assert.equal((await c.post('/api/auth/verify', null, { email: 'ghost@aiu.edu.eg', code: '123456' })).status, 404);

  // Five wrong attempts burn the code.
  const reg2 = await c.post('/api/auth/register', null, { name: 'Codes Test', email, password: 'Passw0rd1' });
  assert.equal(reg2.status, 200);
  for (let i = 0; i < 5; i++) {
    const r = await c.post('/api/auth/verify', null, { email, code: '999999' });
    assert.equal(r.status, 400);
    assert.equal(r.data.code, 'WRONG_CODE');
  }
  const burned = await c.post('/api/auth/verify', null, { email, code: reg2.data.dev_code });
  assert.equal(burned.status, 400);
  assert.equal(burned.data.code, 'NO_CODE');

  // Resending after the rate limit window works and the new code verifies.
  const rrow = c.db.prepare("SELECT id FROM verification_codes WHERE user_id=(SELECT id FROM users WHERE email=?)").get(email);
  if (rrow) c.db.prepare('UPDATE verification_codes SET created_at=? WHERE id=?').run(new Date(Date.now() - 2 * 60 * 1000).toISOString(), rrow.id);
  // The burned code row is gone, so resend has no recent row to rate-limit on: it just works.
  const resent = await c.post('/api/auth/resend', null, { email });
  assert.equal(resent.status, 200, JSON.stringify(resent.data));
  assert.match(resent.data.dev_code, /^\d{6}$/);
  const verified = await c.post('/api/auth/verify', null, { email, code: resent.data.dev_code });
  assert.equal(verified.status, 200);
  assert.equal(verified.data.user.status, 'pending');
  assert.ok(verified.data.token);

  // Already-verified accounts get a friendly no-op on resend.
  const again = await c.post('/api/auth/resend', null, { email });
  assert.equal(again.status, 200);
  assert.match(again.data.message, /already verified/i);
});

test('login blocks wrong password and unverified accounts', async () => {
  const reg = await c.post('/api/auth/register', null, { name: 'Login Test', email: 'login.test@aiu.edu.eg', password: 'Passw0rd1' });
  assert.equal(reg.status, 200);
  const unv = await c.post('/api/auth/login', null, { email: 'login.test@aiu.edu.eg', password: 'Passw0rd1' });
  assert.equal(unv.status, 403);
  assert.equal(unv.data.code, 'UNVERIFIED');
  const wrong = await c.post('/api/auth/login', null, { email: 'login.test@aiu.edu.eg', password: 'WrongPass1' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.data.code, 'BAD_CREDENTIALS');
  const noUser = await c.post('/api/auth/login', null, { email: 'nobody@aiu.edu.eg', password: 'Passw0rd1' });
  assert.equal(noUser.status, 401);
});

test('a pending verification expires after 7 days, can be sent again, and is decided by the admin', async () => {
  const u = await H.registerUser(c, { email: 'slow.admin@aiu.edu.eg' });
  // Pending: the app APIs say PENDING.
  const p = await c.get('/api/wallet', u.token);
  assert.equal(p.status, 403);
  assert.equal(p.data.code, 'PENDING');

  const me1 = await c.get('/api/me', u.token);
  assert.equal(me1.data.status, 'pending');
  assert.ok(me1.data.verification_expires_at);

  // 8 days pass without a decision.
  c.db.prepare('UPDATE users SET verified_at=? WHERE id=?').run(new Date(Date.now() - 8 * DAY).toISOString(), u.id);

  const queue = await c.get('/api/admin/verification', c.adminToken);
  assert.equal(queue.status, 200);
  const expiredRow = queue.data.queue.find(x => x.id === u.id);
  assert.ok(expiredRow, 'expired request still shows in the verification queue');
  assert.equal(expiredRow.status, 'expired');
  assert.ok(!queue.data.recent.some(x => x.id === u.id));

  const me2 = await c.get('/api/me', u.token);
  assert.equal(me2.data.status, 'expired');
  const blocked = await c.get('/api/wallet', u.token);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.code, 'EXPIRED');

  // The student got a notification and the admins were told.
  const notes = await c.get('/api/notifications', u.token);
  assert.ok(notes.data.notifications.some(n => n.title === 'Verification request expired'));

  // Sending the request again puts it back in the queue with a fresh 7-day window.
  const again = await c.post('/api/auth/requeue', u.token);
  assert.equal(again.status, 200, JSON.stringify(again.data));
  assert.equal(again.data.user.status, 'pending');
  const row = c.db.prepare('SELECT status, verified_at FROM users WHERE id=?').get(u.id);
  assert.equal(row.status, 'pending');
  assert.ok(Date.now() - new Date(row.verified_at).getTime() < 60 * 1000);
  const twice = await c.post('/api/auth/requeue', u.token);
  assert.equal(twice.status, 400);
  assert.equal((await c.post('/api/auth/requeue', c.adminToken)).status, 400);
  const after = await c.get('/api/admin/verification', c.adminToken);
  assert.equal(after.data.queue.find(x => x.id === u.id).status, 'pending');

  // Expire once more, but this time the admin approves the expired request directly.
  c.db.prepare('UPDATE users SET verified_at=? WHERE id=?').run(new Date(Date.now() - 8 * DAY).toISOString(), u.id);
  await c.get('/api/admin/verification', c.adminToken); // sweep
  const appr = await c.post('/api/admin/verification/' + u.id + '/approve', c.adminToken);
  assert.equal(appr.status, 200, JSON.stringify(appr.data));
  assert.equal((await c.get('/api/wallet', u.token)).status, 200);
  assert.equal((await c.post('/api/admin/verification/' + u.id + '/approve', c.adminToken)).status, 400);
  const login = await c.post('/api/auth/login', null, { email: u.email, password: u.password });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.status, 'active');
  // An active account cannot re-send a request.
  assert.equal((await c.post('/api/auth/requeue', login.data.token)).status, 400);
});

test('admin rejection, suspension, login blocking and the one-time appeal', async () => {
  const u = await H.registerUser(c, { email: 'appeal.case@aiu.edu.eg' });

  // Reject needs one of the reason codes.
  assert.equal((await c.post('/api/admin/verification/' + u.id + '/reject', c.adminToken, { code: 'Because' })).status, 400);
  const rej = await c.post('/api/admin/verification/' + u.id + '/reject', c.adminToken, { code: 'Incomplete or unclear profile', note: 'Add your full name' });
  assert.equal(rej.status, 200, JSON.stringify(rej.data));

  const login = await c.post('/api/auth/login', null, { email: u.email, password: u.password });
  assert.equal(login.status, 403);
  assert.equal(login.data.code, 'REJECTED');
  // The old token no longer loads the account.
  assert.equal((await c.get('/api/me', u.token)).status, 401);

  // Appeal through the public entry point (e-mail + password).
  const bad = await c.post('/api/auth/appeal', null, { email: u.email, password: 'WrongPass1', message: 'I fixed my profile, please check again.' });
  assert.equal(bad.status, 401);
  const shortMsg = await c.post('/api/auth/appeal', null, { email: u.email, password: u.password, message: 'too short' });
  assert.equal(shortMsg.status, 400);
  const ap = await c.post('/api/auth/appeal', null, { email: u.email, password: u.password, message: 'I updated my profile, please review again.' });
  assert.equal(ap.status, 200, JSON.stringify(ap.data));
  const ap2 = await c.post('/api/auth/appeal', null, { email: u.email, password: u.password, message: 'A second appeal should not work.' });
  assert.equal(ap2.status, 409);
  assert.equal(ap2.data.code, 'APPEAL_USED');
  assert.equal((await c.post('/api/auth/appeal', null, { email: 'admin@aiu.edu.eg', password: 'Admin@1234', message: 'Admins are not rejected, trust me.' })).status, 400);

  const list = await c.get('/api/admin/appeals', c.adminToken);
  assert.ok(list.data.appeals.some(a => a.user_id === u.id && a.status === 'open'));
  const appealId = list.data.appeals.find(a => a.user_id === u.id).id;
  const note = 'Profile is complete now';
  const dec = await c.post('/api/admin/appeals/' + appealId + '/decide', c.adminToken, { accept: true, note });
  assert.equal(dec.status, 200, JSON.stringify(dec.data));
  assert.equal((await c.post('/api/admin/appeals/' + appealId + '/decide', c.adminToken, { accept: true })).status, 400, 'decided once');
  const ok = await c.post('/api/auth/login', null, { email: u.email, password: u.password });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.status, 'active');

  // Suspension also blocks login, and a rejected appeal is final.
  const s = await c.post('/api/admin/users/' + u.id + '/suspend', c.adminToken, { reason: 'Spam messages to other students' });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const sus = await c.post('/api/auth/login', null, { email: u.email, password: u.password });
  assert.equal(sus.status, 403);
  assert.equal(sus.data.code, 'SUSPENDED');
  assert.equal((await c.post('/api/auth/appeal', null, { email: u.email, password: u.password, message: 'Sorry, I will stop spamming people.' })).status, 409, 'one appeal only');
  assert.equal((await c.post('/api/admin/users/' + u.id + '/suspend', c.adminToken, { reason: 'Again and again' })).status, 400);
  assert.equal((await c.get('/api/admin/users/' + u.id + '/reactivate', c.adminToken)).status, 404, 'reactivate is POST');
  const re = await c.post('/api/admin/users/' + u.id + '/reactivate', c.adminToken);
  assert.equal(re.status, 200, JSON.stringify(re.data));
  assert.equal((await c.post('/api/admin/users/' + u.id + '/reactivate', c.adminToken)).status, 400);
  assert.equal((await c.post('/api/auth/login', null, { email: u.email, password: u.password })).status, 200);
  assert.equal((await c.post('/api/admin/users/999999/suspend', c.adminToken, { reason: 'No such user' })).status, 404);
});

test('profile edit, password change and e-mail change', async () => {
  const u = await H.activeUser(c);

  const prof = await c.patch('/api/me/profile', u.token, { name: 'Renamed Student', bio: 'Learns fast', faculty: 'Computer Science', year: 3, color: '#123456' });
  assert.equal(prof.status, 200, JSON.stringify(prof.data));
  assert.equal(prof.data.user.name, 'Renamed Student');
  assert.equal(prof.data.user.year, 3);
  assert.equal((await c.patch('/api/me/profile', u.token, { name: 'x' })).status, 400);

  // Password change needs the current password and passes the strength rules.
  assert.equal((await c.post('/api/me/password', u.token, { current: 'Nope12345', next: 'NewPassw0rd' })).status, 400);
  assert.equal((await c.post('/api/me/password', u.token, { current: u.password, next: 'short' })).status, 400);
  const pw = await c.post('/api/me/password', u.token, { current: u.password, next: 'NewPassw0rd' });
  assert.equal(pw.status, 200, JSON.stringify(pw.data));
  assert.ok(pw.data.token);
  assert.equal((await c.post('/api/auth/login', null, { email: u.email, password: u.password })).status, 401);
  const login = await c.post('/api/auth/login', null, { email: u.email, password: 'NewPassw0rd' });
  assert.equal(login.status, 200);
  u.token = login.data.token;

  // E-mail change.
  assert.equal((await c.post('/api/me/email', u.token, { email: 'bad@gmail.com' })).status, 400);
  assert.equal((await c.post('/api/me/email', u.token, { email: u.email })).status, 400);
  assert.equal((await c.post('/api/me/email', u.token, { email: 'admin@aiu.edu.eg' })).status, 409);
  const newEmail = 'renamed.' + Date.now().toString(36) + '@aiu.edu.eg';
  const reqMail = await c.post('/api/me/email', u.token, { email: newEmail });
  assert.equal(reqMail.status, 200, JSON.stringify(reqMail.data));
  assert.match(reqMail.data.dev_code, /^\d{6}$/);
  const wrongCode = await c.post('/api/me/email/confirm', u.token, { code: '000000' });
  assert.equal(wrongCode.status, 400);
  const conf = await c.post('/api/me/email/confirm', u.token, { code: reqMail.data.dev_code });
  assert.equal(conf.status, 200, JSON.stringify(conf.data));
  assert.equal(conf.data.user.email, newEmail);
  assert.equal((await c.post('/api/auth/login', null, { email: u.email, password: 'NewPassw0rd' })).status, 401);
  assert.equal((await c.post('/api/auth/login', null, { email: newEmail, password: 'NewPassw0rd' })).status, 200);
});

test('password reset with a code revokes every existing token', async () => {
  const u = await H.activeUser(c);
  assert.equal((await c.post('/api/auth/reset/request', null, { email: 'nobody@aiu.edu.eg' })).data.dev_code, undefined);
  const req = await c.post('/api/auth/reset/request', null, { email: u.email });
  assert.equal(req.status, 200);
  assert.match(req.data.dev_code, /^\d{6}$/);

  assert.equal((await c.post('/api/auth/reset/confirm', null, { email: u.email, code: '000000', password: 'ResetPassw0rd' })).status, 400);
  assert.equal((await c.post('/api/auth/reset/confirm', null, { email: u.email, code: req.data.dev_code, password: 'weak' })).status, 400);
  const conf = await c.post('/api/auth/reset/confirm', null, { email: u.email, code: req.data.dev_code, password: 'ResetPassw0rd' });
  assert.equal(conf.status, 200, JSON.stringify(conf.data));

  assert.equal((await c.get('/api/me', u.token)).status, 401, 'old token revoked after reset');
  assert.equal((await c.post('/api/auth/login', null, { email: u.email, password: u.password })).status, 401);
  assert.equal((await c.post('/api/auth/login', null, { email: u.email, password: 'ResetPassw0rd' })).status, 200);
  assert.ok(c.db.prepare('SELECT 1 AS x FROM revoked_tokens WHERE token=?').get(u.token));
});

test('the login token slides forward on every request and logout revokes it (NFR2)', async () => {
  const u = await H.activeUser(c);
  const login = await c.post('/api/auth/login', null, { email: u.email, password: u.password });
  const t1 = login.data.token;
  const tk = c.U.parseToken(t1);
  assert.ok(tk.exp - Date.now() <= 30 * 60 * 1000 + 5000, 'token lives for about 30 minutes');

  // /api/auth/* does not rotate the token.
  const logoutShaped = await c.post('/api/auth/resend', null, { email: u.email });
  assert.equal(logoutShaped.newToken, null);

  // Any other authenticated request returns a fresh token and stores it instead of the old one.
  const r1 = await c.get('/api/me', t1);
  assert.equal(r1.status, 200);
  assert.ok(r1.newToken, 'X-Swapify-Token header present');
  assert.notEqual(r1.newToken, t1);
  assert.equal(c.db.prepare('SELECT 1 AS x FROM auth_tokens WHERE token=?').get(t1), undefined);
  assert.ok(c.db.prepare('SELECT 1 AS x FROM auth_tokens WHERE token=?').get(r1.newToken));

  // The fresh token works and rotates again.
  const r2 = await c.get('/api/wallet', r1.newToken);
  assert.equal(r2.status, 200);
  assert.ok(r2.newToken);

  // Logout revokes the token that was sent.
  const lo = await c.post('/api/auth/logout', r2.newToken);
  assert.equal(lo.status, 200);
  assert.equal((await c.get('/api/me', r2.newToken)).status, 401);
  assert.ok(c.db.prepare('SELECT 1 AS x FROM revoked_tokens WHERE token=?').get(r2.newToken));
  assert.equal((await c.post('/api/auth/logout', r2.newToken)).status, 401);
});

test('personal data export works as JSON and as CSV (FR25)', async () => {
  const u = await H.activeUser(c, { name: 'Export Student' });
  const skill = await H.makeSkill(c, u.token, { title: 'Excel, advanced', price: 2 });
  assert.ok(skill);
  const interest = await c.post('/api/interests', u.token, { category_id: c.catId, skill_name: 'Data analysis' });
  assert.equal(interest.status, 200, JSON.stringify(interest.data));

  const json = await c.get('/api/me/export', u.token);
  assert.equal(json.status, 200);
  assert.equal(json.data.profile.email, u.email);
  assert.equal(json.data.profile.name, 'Export Student');
  assert.equal(json.data.skills.length, 1);
  assert.equal(json.data.skills[0].title, 'Excel, advanced');
  assert.equal(json.data.interests.length, 1);
  assert.equal(json.data.ledger.length, 1);
  assert.ok(json.data.exported_at);
  assert.ok(Array.isArray(json.data.sessions));
  assert.ok(Array.isArray(json.data.messages));
  assert.ok(Array.isArray(json.data.notifications));

  const csv = await c.get('/api/me/export?format=csv', u.token);
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type') || '', /text\/csv/);
  assert.match(csv.headers.get('content-disposition') || '', /attachment; filename="swapify-my-data\.csv"/);
  assert.equal(typeof csv.data, 'string');
  assert.ok(csv.data.includes('PROFILE\n'));
  assert.ok(csv.data.includes('SKILLS\n'));
  assert.ok(csv.data.includes('"Excel, advanced"'), 'commas are quoted in CSV cells');
  assert.ok(csv.data.includes(u.email));
  assert.ok(csv.data.includes('LEDGER\n'));
  assert.ok(csv.data.includes('INTERESTS\n'));

  assert.equal((await c.get('/api/me/export')).status, 401);
});

test('a deletion request has a 14-day grace period, then the profile is anonymised (FR19.3)', async () => {
  const teacher = await H.activeUser(c);
  const user = await H.activeUser(c, { name: 'Leaving Student' });
  await H.makeSkill(c, user.token, { title: 'Skill to archive' });
  await c.post('/api/interests', user.token, { category_id: c.catId, skill_name: 'Something' });
  await c.post('/api/favourites', user.token, { teacher_id: teacher.id });
  await c.post('/api/blocks', user.token, { user_id: teacher.id });
  // A pending request from this learner so the sweep has a session to cancel.
  const teacherSkill = await H.makeSkill(c, teacher.token, { price: 1 });
  const req = await H.bookSession(c, user.token, teacherSkill);
  assert.equal(req.status, 200, JSON.stringify(req.data));

  const del = await c.post('/api/me/deletion', user.token);
  assert.equal(del.status, 200);
  assert.ok(del.data.deletion_requested_at);
  const cancel = await c.post('/api/me/deletion/cancel', user.token);
  assert.equal(cancel.status, 200);
  assert.equal(c.db.prepare('SELECT deletion_requested_at FROM users WHERE id=?').get(user.id).deletion_requested_at, null);

  // Request again and let 15 days pass.
  assert.equal((await c.post('/api/me/deletion', user.token)).status, 200);
  c.db.prepare('UPDATE users SET deletion_requested_at=? WHERE id=?').run(new Date(Date.now() - 15 * DAY).toISOString(), user.id);

  // Sweep runs on the admin overview (any authenticated request with a sweep would do).
  const ov = await c.get('/api/admin/overview', c.adminToken);
  assert.equal(ov.status, 200);

  const row = c.db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
  assert.equal(row.status, 'deleted');
  assert.equal(row.name, 'Deleted user');
  assert.equal(row.email, 'deleted-user-' + user.id + '@deleted.local');
  assert.equal(row.bio, '');
  assert.equal(row.faculty, '');
  assert.equal(row.deletion_requested_at, null);
  assert.ok(!row.pass_hash.includes('salt') && row.pass_hash.startsWith('deleted:'));
  assert.equal(c.db.prepare('SELECT COUNT(*) AS n FROM auth_tokens WHERE user_id=?').get(user.id).n, 0);
  assert.equal(c.db.prepare('SELECT COUNT(*) AS n FROM skills WHERE owner_id=? AND status<>?').get(user.id, 'archived').n, 0);
  assert.equal(c.db.prepare('SELECT COUNT(*) AS n FROM interests WHERE user_id=?').get(user.id).n, 0);
  assert.equal(c.db.prepare('SELECT COUNT(*) AS n FROM favourites WHERE user_id=?').get(user.id).n, 0);
  assert.equal(c.db.prepare('SELECT COUNT(*) AS n FROM blocks WHERE user_id=? OR blocked_id=?').get(user.id, user.id).n, 0);
  assert.equal(c.db.prepare('SELECT status FROM sessions WHERE id=?').get(req.data.session.id).status, 'cancelled');
  assert.ok(c.db.prepare('SELECT COUNT(*) AS n FROM ledger WHERE user_id=?').get(user.id).n >= 1, 'credit history is kept');
  const audit = await c.get('/api/admin/audit', c.adminToken);
  assert.ok(audit.data.entries.some(e => e.action === 'account.delete' && e.target === 'user:' + user.id));

  // Old token and old credentials no longer work.
  assert.equal((await c.get('/api/me', user.token)).status, 401);
  const login = await c.post('/api/auth/login', null, { email: user.email, password: user.password });
  assert.equal(login.status, 401);
  assert.equal(login.data.code, 'BAD_CREDENTIALS');
  assert.equal((await c.post('/api/auth/login', null, { email: row.email, password: user.password })).status, 401);
});
