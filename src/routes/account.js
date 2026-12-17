'use strict';
// S1 - User & Account Management
const { getDb } = require('../db');
const U = require('../util');
const { ApiError, str, num } = U;

const EMAIL_RE = /^[a-z0-9._%+-]+@aiu\.edu\.eg$/i;
const CODE_TTL_MS = 10 * 60 * 1000;
const VERIFY_TTL_MS = 7 * 24 * 3600 * 1000;

function issueCode(userId, purpose, payload) {
  const db = getDb();
  const code = U.code6();
  db.prepare('DELETE FROM verification_codes WHERE user_id=? AND purpose=?').run(userId, purpose);
  db.prepare('INSERT INTO verification_codes(user_id, purpose, code, payload, expires_at, attempts, created_at) VALUES (?,?,?,?,?,0,?)')
    .run(userId, purpose, code, payload || null, U.addMs(U.nowIso(), CODE_TTL_MS), U.nowIso());
  return code;
}

function checkCode(userId, purpose, code) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM verification_codes WHERE user_id=? AND purpose=? ORDER BY id DESC LIMIT 1').get(userId, purpose);
  if (!row) throw new ApiError(400, 'There is no active code. Please request a new one.', 'NO_CODE');
  if (row.attempts >= 5) { db.prepare('DELETE FROM verification_codes WHERE id=?').run(row.id); throw new ApiError(400, 'Too many wrong attempts. Please request a new code.', 'TOO_MANY'); }
  if (new Date(row.expires_at).getTime() < Date.now()) { db.prepare('DELETE FROM verification_codes WHERE id=?').run(row.id); throw new ApiError(400, 'This code has expired. Please request a new one.', 'EXPIRED'); }
  if (row.code !== String(code || '').trim()) {
    const attempts = row.attempts + 1;
    db.prepare('UPDATE verification_codes SET attempts=? WHERE id=?').run(attempts, row.id);
    const left = 5 - attempts;
    if (left <= 0) db.prepare('DELETE FROM verification_codes WHERE id=?').run(row.id);
    throw new ApiError(400, 'Incorrect code.' + (left > 0 ? ' ' + left + ' attempt(s) left.' : ' Please request a new code.'), 'WRONG_CODE');
  }
  db.prepare('DELETE FROM verification_codes WHERE id=?').run(row.id);
  return row;
}

function meShape(user) {
  const db = getDb();
  const unread = db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read_at IS NULL').get(user.id).n;
  return {
    id: user.id, name: user.name, email: user.email, role: user.role, status: user.status,
    faculty: user.faculty, year: user.year, bio: user.bio, color: user.color,
    created_at: user.created_at, verified: !!user.verified_at,
    reject_reason: user.reject_reason || null,
    deletion_requested_at: user.deletion_requested_at || null,
    verification_expires_at: (user.status === 'pending' || user.status === 'expired') && user.verified_at ? U.addMs(user.verified_at, VERIFY_TTL_MS) : null,
    balance: U.balanceOf(user.id), unread, badges: U.badgesOf(user.id),
    reputation: U.avgRating(user.id, 'learner'), as_learner_rating: U.avgRating(user.id, 'teacher'),
    policy: U.currentPolicy()
  };
}

function issueToken(user) {
  const token = U.signToken(user);
  getDb().prepare('INSERT OR IGNORE INTO auth_tokens(token, user_id, created_at) VALUES (?,?,?)').run(token, user.id, U.nowIso());
  return token;
}

function revokeAllTokens(userId) {
  const db = getDb();
  for (const row of db.prepare('SELECT token FROM auth_tokens WHERE user_id=?').all(userId)) {
    const tk = U.parseToken(row.token);
    db.prepare('INSERT OR REPLACE INTO revoked_tokens(token, expires_at, created_at) VALUES (?,?,?)')
      .run(row.token, tk ? new Date(tk.exp).toISOString() : U.nowIso(), U.nowIso());
  }
  db.prepare('DELETE FROM auth_tokens WHERE user_id=?').run(userId);
}

function checkPasswordStrength(pw) {
  const p = String(pw || '');
  if (p.length < 8) throw new ApiError(400, 'Password must be at least 8 characters');
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) throw new ApiError(400, 'Password must contain letters and numbers');
  return p;
}

module.exports = function register(r) {
  r.post('/api/auth/register', ({ body }) => {
    const db = getDb();
    const name = str(body.name, 'Full name', { required: true, min: 3, max: 60 });
    const email = str(body.email, 'University e-mail', { required: true }).toLowerCase();
    if (!EMAIL_RE.test(email)) throw new ApiError(400, 'Use your university e-mail (name@aiu.edu.eg)');
    const password = checkPasswordStrength(body.password);
    const faculty = str(body.faculty, 'Faculty', { max: 80 });
    const year = body.year ? num(body.year, 'Year', { int: true, min: 1, max: 7 }) : 1;

    const existing = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (existing) {
      if (existing.status === 'unverified') {
        // allow re-send for half-registered accounts
        const code = issueCode(existing.id, 'email');
        db.prepare('UPDATE users SET pass_hash=?, name=?, faculty=?, year=? WHERE id=?').run(U.hashPassword(password), name, faculty, year, existing.id);
        return { ok: true, email, dev_code: code, resent: true, message: 'Verification code sent again to ' + email };
      }
      throw new ApiError(409, 'An account with this e-mail already exists. Try logging in.', 'EMAIL_TAKEN');
    }
    const colors = ['#6366f1', '#0ea5e9', '#f59e0b', '#ec4899', '#10b981', '#8b5cf6', '#ef4444', '#14b8a6'];
    const color = colors[db.prepare('SELECT COUNT(*) AS n FROM users').get().n % colors.length];
    const res = db.prepare("INSERT INTO users(name, email, pass_hash, role, status, faculty, year, color, created_at) VALUES (?,?,?,'student','unverified',?,?,?,?)")
      .run(name, email, U.hashPassword(password), faculty, year, color, U.nowIso());
    const code = issueCode(Number(res.lastInsertRowid), 'email');
    return { ok: true, email, dev_code: code, message: 'We sent a 6-digit code to ' + email };
  });

  r.post('/api/auth/resend', ({ body }) => {
    const db = getDb();
    const email = str(body.email, 'E-mail', { required: true }).toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!user) throw new ApiError(404, 'No account uses this e-mail');
    if (user.verified_at && user.status !== 'unverified') return { ok: true, message: 'This account is already verified' };
    const last = db.prepare("SELECT * FROM verification_codes WHERE user_id=? AND purpose='email'").get(user.id);
    if (last && Date.now() - new Date(last.created_at).getTime() < 60 * 1000) {
      throw new ApiError(429, 'Please wait a minute before requesting a new code', 'RATE_LIMIT');
    }
    const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const recent = db.prepare("SELECT COUNT(*) AS n FROM verification_codes WHERE user_id=? AND created_at>?").get(user.id, hourAgo).n;
    if (recent >= 5) throw new ApiError(429, 'Too many codes requested. Try again in an hour.', 'RATE_LIMIT');
    const code = issueCode(user.id, 'email');
    return { ok: true, dev_code: code, message: 'A new code was sent to ' + email };
  });

  r.post('/api/auth/verify', ({ body }) => {
    const db = getDb();
    const email = str(body.email, 'E-mail', { required: true }).toLowerCase();
    const code = str(body.code, 'Code', { required: true });
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!user) throw new ApiError(404, 'No account uses this e-mail');
    checkCode(user.id, 'email', code);
    const policy = U.currentPolicy();
    db.prepare("UPDATE users SET status=CASE WHEN status='unverified' THEN 'pending' ELSE status END, verified_at=COALESCE(verified_at, ?) WHERE id=?").run(U.nowIso(), user.id);
    U.addLedger(user.id, policy.starting_credits, 'welcome', 'welcome', 'welcome:' + user.id, 'Welcome credits (' + policy.starting_credits + ')');
    U.notify(user.id, 'account', 'E-mail verified', 'Your e-mail is verified. Your account is now waiting for admin approval.', '#/app');
    U.notifyAdmins('admin', 'New account awaiting approval', user.name + ' (' + user.email + ') verified the e-mail and is waiting for approval.', '#/app/admin/verify');
    const fresh = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
    const token = issueToken(fresh);
    return { ok: true, token, user: meShape(fresh) };
  });

  r.post('/api/auth/login', ({ body }) => {
    const db = getDb();
    const email = str(body.email, 'E-mail', { required: true }).toLowerCase();
    const password = str(body.password, 'Password', { required: true });
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!user || !U.verifyPassword(password, user.pass_hash)) throw new ApiError(401, 'Incorrect e-mail or password', 'BAD_CREDENTIALS');
    if (user.status === 'unverified') throw new ApiError(403, 'Verify your e-mail first. We can send you a new code.', 'UNVERIFIED');
    if (user.status === 'rejected') throw new ApiError(403, 'Your verification was rejected. You can submit an appeal.', 'REJECTED');
    if (user.status === 'suspended') throw new ApiError(403, 'Your account is suspended. You can submit an appeal.', 'SUSPENDED');
    if (user.status === 'deleted') throw new ApiError(401, 'Incorrect e-mail or password', 'BAD_CREDENTIALS');
    const token = issueToken(user);
    return { ok: true, token, user: meShape(user) };
  });

  // FR13.4: per UC-23 A2 a user whose pending verification expired can send the request again.
  r.post('/api/auth/requeue', ({ user }) => {
    const db = getDb();
    if (user.role === 'admin' || user.status === 'active') throw new ApiError(400, 'Your account is already active');
    if (user.status !== 'expired') throw new ApiError(400, 'Only an expired verification request can be sent again');
    db.prepare("UPDATE users SET status='pending', verified_at=? WHERE id=?").run(U.nowIso(), user.id);
    U.notifyAdmins('admin', 'Verification request sent again', user.name + ' (' + user.email + ') sent the verification request again.', '#/app/admin/verify');
    U.notify(user.id, 'account', 'Verification request sent', 'Your request was sent to the admin again. You will be notified with the decision.', '#/app');
    const fresh = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
    return { ok: true, user: meShape(fresh) };
  }, { auth: 'user' });

  r.post('/api/auth/logout', ({ token }) => {
    if (token) {
      const tk = U.parseToken(token);
      if (tk) {
        getDb().prepare('INSERT OR REPLACE INTO revoked_tokens(token, expires_at, created_at) VALUES (?,?,?)')
          .run(token, new Date(tk.exp).toISOString(), U.nowIso());
      }
      getDb().prepare('DELETE FROM auth_tokens WHERE token=?').run(token);
    }
    return { ok: true };
  }, { auth: 'user' });

  r.post('/api/auth/reset/request', ({ body }) => {
    const db = getDb();
    const email = str(body.email, 'E-mail', { required: true }).toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!user) return { ok: true, message: 'If the account exists, a reset code was sent.' };
    const code = issueCode(user.id, 'reset');
    return { ok: true, dev_code: code, message: 'A reset code was sent to ' + email };
  });

  r.post('/api/auth/reset/confirm', ({ body }) => {
    const db = getDb();
    const email = str(body.email, 'E-mail', { required: true }).toLowerCase();
    const code = str(body.code, 'Code', { required: true });
    const password = checkPasswordStrength(body.password);
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!user) throw new ApiError(404, 'No account uses this e-mail');
    checkCode(user.id, 'reset', code);
    db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(U.hashPassword(password), user.id);
    revokeAllTokens(user.id);
    U.notify(user.id, 'account', 'Password changed', 'Your password was reset from the "Forgot password" page.', '#/app/settings');
    return { ok: true };
  });

  r.get('/api/me', ({ user }) => meShape(user), { auth: 'user' });

  r.patch('/api/me/profile', ({ user, body }) => {
    const db = getDb();
    const name = body.name !== undefined ? str(body.name, 'Full name', { required: true, min: 3, max: 60 }) : user.name;
    const bio = body.bio !== undefined ? str(body.bio, 'Bio', { max: 400 }) : user.bio;
    const faculty = body.faculty !== undefined ? str(body.faculty, 'Faculty', { max: 80 }) : user.faculty;
    const year = body.year !== undefined ? num(body.year, 'Year', { int: true, min: 1, max: 7 }) : user.year;
    const color = body.color !== undefined ? str(body.color, 'Color', { max: 16 }) : user.color;
    db.prepare('UPDATE users SET name=?, bio=?, faculty=?, year=?, color=? WHERE id=?').run(name, bio, faculty, year, color, user.id);
    return { ok: true, user: meShape(db.prepare('SELECT * FROM users WHERE id=?').get(user.id)) };
  }, { auth: 'user' });

  r.post('/api/me/password', ({ user, body }) => {
    if (!U.verifyPassword(String(body.current || ''), user.pass_hash)) throw new ApiError(400, 'Current password is incorrect');
    const next = checkPasswordStrength(body.next);
    getDb().prepare('UPDATE users SET pass_hash=? WHERE id=?').run(U.hashPassword(next), user.id);
    U.notify(user.id, 'account', 'Password changed', 'Your password was changed from account settings.', '#/app/settings');
    const fresh = getDb().prepare('SELECT * FROM users WHERE id=?').get(user.id);
    return { ok: true, token: issueToken(fresh) };
  }, { auth: 'user' });

  r.post('/api/me/email', ({ user, body }) => {
    const db = getDb();
    const email = str(body.email, 'New e-mail', { required: true }).toLowerCase();
    if (!EMAIL_RE.test(email)) throw new ApiError(400, 'Use your university e-mail (name@aiu.edu.eg)');
    if (email === user.email) throw new ApiError(400, 'This is already your e-mail address');
    if (db.prepare('SELECT 1 AS x FROM users WHERE email=?').get(email)) throw new ApiError(409, 'This e-mail is already used by another account');
    const code = issueCode(user.id, 'email_change', email);
    return { ok: true, dev_code: code, message: 'A verification code was sent to ' + email };
  }, { auth: 'user' });

  r.post('/api/me/email/confirm', ({ user, body }) => {
    const db = getDb();
    const row = checkCode(user.id, 'email_change', str(body.code, 'Code', { required: true }));
    db.prepare('UPDATE users SET email=? WHERE id=?').run(row.payload, user.id);
    U.notify(user.id, 'account', 'E-mail changed', 'Your account e-mail is now ' + row.payload + '.', '#/app/settings');
    return { ok: true, user: meShape(db.prepare('SELECT * FROM users WHERE id=?').get(user.id)) };
  }, { auth: 'user' });

  r.post('/api/me/deletion', ({ user }) => {
    const db = getDb();
    db.prepare('UPDATE users SET deletion_requested_at=? WHERE id=?').run(U.nowIso(), user.id);
    U.notify(user.id, 'account', 'Account deletion requested', 'Your account is scheduled for deletion after a 14-day grace period. Log in again and cancel from Settings to keep it.', '#/app/settings');
    return { ok: true, deletion_requested_at: U.nowIso() };
  }, { auth: 'user' });

  r.post('/api/me/deletion/cancel', ({ user }) => {
    getDb().prepare('UPDATE users SET deletion_requested_at=NULL WHERE id=?').run(user.id);
    return { ok: true };
  }, { auth: 'user' });

  // FR25: personal data export as JSON (default) or CSV (?format=csv)
  r.get('/api/me/export', ({ user, query, res }) => {
    const db = getDb();
    const data = {
      exported_at: U.nowIso(),
      profile: { id: user.id, name: user.name, email: user.email, faculty: user.faculty, year: user.year, bio: user.bio, created_at: user.created_at },
      skills: db.prepare('SELECT * FROM skills WHERE owner_id=?').all(user.id),
      interests: db.prepare('SELECT i.*, c.name AS category FROM interests i JOIN categories c ON c.id=i.category_id WHERE i.user_id=?').all(user.id),
      sessions: db.prepare('SELECT * FROM sessions WHERE learner_id=? OR teacher_id=?').all(user.id, user.id),
      ledger: db.prepare('SELECT delta, type, ref, note, created_at FROM ledger WHERE user_id=? ORDER BY id').all(user.id),
      ratings_given: db.prepare('SELECT session_id, ratee_id, rater_role, stars, review, created_at FROM ratings WHERE rater_id=?').all(user.id),
      ratings_received: db.prepare('SELECT session_id, stars, review, created_at FROM ratings WHERE ratee_id=?').all(user.id),
      messages: db.prepare('SELECT m.session_id, m.text, m.created_at FROM messages m WHERE m.sender_id=?').all(user.id),
      notifications: db.prepare('SELECT kind, title, body, created_at FROM notifications WHERE user_id=?').all(user.id)
    };
    if (query.get('format') !== 'csv') return data;
    const csv = [
      'Swapify personal data export,' + data.exported_at,
      U.csvSection('PROFILE', ['id', 'name', 'email', 'faculty', 'year', 'bio', 'created_at'], [data.profile]),
      U.csvSection('SKILLS', ['id', 'title', 'category_id', 'description', 'price', 'level', 'format', 'status', 'created_at'], data.skills),
      U.csvSection('INTERESTS', ['id', 'category_id', 'category', 'skill_name', 'created_at'], data.interests),
      U.csvSection('SESSIONS', ['id', 'skill_id', 'learner_id', 'teacher_id', 'date', 'start_time', 'end_time', 'price', 'topic', 'status', 'created_at', 'completed_at'], data.sessions),
      U.csvSection('LEDGER', ['delta', 'type', 'ref', 'note', 'created_at'], data.ledger),
      U.csvSection('RATINGS_GIVEN', ['session_id', 'ratee_id', 'rater_role', 'stars', 'review', 'created_at'], data.ratings_given),
      U.csvSection('RATINGS_RECEIVED', ['session_id', 'stars', 'review', 'created_at'], data.ratings_received),
      U.csvSection('MESSAGES', ['session_id', 'text', 'created_at'], data.messages),
      U.csvSection('NOTIFICATIONS', ['kind', 'title', 'body', 'created_at'], data.notifications)
    ].join('\n\n') + '\n';
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="swapify-my-data.csv"',
      'Cache-Control': 'no-store'
    });
    res.end(csv);
  }, { auth: 'user' });
};
