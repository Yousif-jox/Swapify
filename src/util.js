'use strict';
const crypto = require('node:crypto');
const { getDb } = require('./db');

class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || null;
  }
}

const HOUR = 3600 * 1000;

function nowIso() { return new Date().toISOString(); }
function addMs(iso, ms) { return new Date(new Date(iso).getTime() + ms).toISOString(); }
function addHours(iso, h) { return addMs(iso, h * HOUR); }
function todayStr(d) { const x = d || new Date(); return localDate(x); }
function localDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function sessionStartMs(s) { return new Date(s.date + 'T' + s.start_time + ':00').getTime(); }
function sessionEndMs(s) { return new Date(s.date + 'T' + s.end_time + ':00').getTime(); }
function fmtDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 32).toString('hex');
  return salt + ':' + hash;
}
function verifyPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const got = crypto.scryptSync(String(pw), salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(got, 'hex'));
}
function newToken() { return crypto.randomBytes(24).toString('hex'); }

// Signed login token: "<user id>.<expires ms>.<hmac>". It carries no database row, so every
// serverless instance can verify it. The HMAC includes the tail of the password hash, so
// changing or resetting the password invalidates old tokens everywhere.
const TOKEN_SECRET = process.env.SWAPIFY_SECRET || 'swapify-demo-token-secret';
const TOKEN_TTL = 7 * 24 * HOUR;
function tokenSig(payload, user) {
  const pwFrag = String((user && user.pass_hash) || '').slice(-12);
  return crypto.createHmac('sha256', TOKEN_SECRET).update(payload + '.' + pwFrag).digest('hex').slice(0, 24);
}
function signToken(user, ttlMs) {
  const payload = user.id + '.' + (Date.now() + (ttlMs || TOKEN_TTL));
  return payload + '.' + tokenSig(payload, user);
}
function parseToken(token) {
  const m = /^(\d+)\.(\d+)\.([0-9a-f]{24})$/.exec(String(token || ''));
  if (!m) return null;
  const exp = Number(m[2]);
  if (exp < Date.now()) return null;
  return { uid: Number(m[1]), exp, payload: m[1] + '.' + m[2], sig: m[3] };
}
function checkTokenSig(token, user) {
  const p = parseToken(token);
  if (!p || !user) return false;
  const want = Buffer.from(tokenSig(p.payload, user), 'hex');
  const got = Buffer.from(p.sig, 'hex');
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
function isTokenRevoked(token) {
  return !!getDb().prepare('SELECT 1 AS x FROM revoked_tokens WHERE token=?').get(token);
}
function code6() { return String(crypto.randomInt(100000, 1000000)); }

function str(v, name, opts = {}) {
  const s = (v === undefined || v === null) ? '' : String(v).trim();
  if (opts.required && !s) throw new ApiError(400, name + ' is required');
  if (opts.min && s.length < opts.min) throw new ApiError(400, name + ' must be at least ' + opts.min + ' characters');
  if (opts.max && s.length > opts.max) throw new ApiError(400, name + ' must be at most ' + opts.max + ' characters');
  if (opts.pattern && s && !opts.pattern.test(s)) throw new ApiError(400, opts.message || (name + ' is not valid'));
  return s;
}
function num(v, name, opts = {}) {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new ApiError(400, name + ' must be a number');
  if (opts.int && !Number.isInteger(n)) throw new ApiError(400, name + ' must be a whole number');
  if (opts.min !== undefined && n < opts.min) throw new ApiError(400, name + ' must be at least ' + opts.min);
  if (opts.max !== undefined && n > opts.max) throw new ApiError(400, name + ' must be at most ' + opts.max);
  return n;
}

/* ---------- domain helpers ---------- */

function addLedger(userId, delta, type, ref, idem, note) {
  getDb().prepare('INSERT OR IGNORE INTO ledger(user_id, delta, type, ref, idem, note, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(userId, delta, type, ref || '', idem, note || '', nowIso());
}
function balanceOf(userId) {
  const r = getDb().prepare('SELECT COALESCE(SUM(delta),0) AS b FROM ledger WHERE user_id=?').get(userId);
  return r.b;
}
function currentPolicy() {
  return getDb().prepare('SELECT * FROM policy_versions ORDER BY version DESC LIMIT 1').get();
}
function notify(userId, kind, title, body, link) {
  getDb().prepare('INSERT INTO notifications(user_id, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?)')
    .run(userId, kind, title, body || '', link || '', nowIso());
}
function audit(actorId, action, target, detail) {
  getDb().prepare('INSERT INTO audit_log(actor_id, action, target, detail, created_at) VALUES (?,?,?,?,?)')
    .run(actorId || null, action, target || '', detail || '', nowIso());
}
function adminIds() {
  return getDb().prepare("SELECT id FROM users WHERE role='admin'").all().map(r => r.id);
}
function notifyAdmins(kind, title, body, link) {
  for (const id of adminIds()) notify(id, kind, title, body, link);
}

const S = (v) => JSON.stringify(v);

function avgRating(userId, role) {
  const r = getDb().prepare('SELECT COUNT(*) AS c, COALESCE(SUM(stars),0) AS s FROM ratings WHERE ratee_id=? AND rater_role=?')
    .get(userId, role || 'learner');
  const c = r.c, s = r.s;
  // Bayesian average with five neutral priors (FR16.1)
  const score = (5 * 3.5 + s) / (5 + c);
  return { count: c, sum: s, average: c ? Math.round((s / c) * 10) / 10 : null, score: Math.round(score * 100) / 100 };
}

const BADGE_LEVELS = [1, 5, 10, 25];
function evaluateBadges(teacherId) {
  const db = getDb();
  const row = db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE teacher_id=? AND status='completed'").get(teacherId);
  const n = row.n;
  const earned = [];
  for (const level of BADGE_LEVELS) {
    if (n >= level) {
      const res = db.prepare('INSERT OR IGNORE INTO badges(user_id, badge, sessions_count, created_at) VALUES (?,?,?,?)')
        .run(teacherId, level, level, nowIso());
      if (res.changes > 0) {
        earned.push(level);
        notify(teacherId, 'badge', 'New badge unlocked', 'You earned the ' + level + '-session badge as a teacher.', '#/app/profile');
      }
    }
  }
  return earned;
}
function badgesOf(userId) {
  return getDb().prepare('SELECT badge, sessions_count, created_at FROM badges WHERE user_id=? ORDER BY badge').all(userId);
}

function completeSession(s, auto) {
  const db = getDb();
  const r = db.prepare("UPDATE sessions SET status='completed', completed_at=? WHERE id=? AND status='accepted'").run(nowIso(), s.id);
  if (r.changes === 0) return false;
  addLedger(s.teacher_id, s.price, 'transfer', 'session:' + s.id, 'transfer:session:' + s.id, 'Credits earned for session #' + s.id);
  const learner = db.prepare('SELECT name FROM users WHERE id=?').get(s.learner_id);
  const teacher = db.prepare('SELECT name FROM users WHERE id=?').get(s.teacher_id);
  notify(s.teacher_id, 'session', 'Session completed', s.price + ' credit(s) were added to your wallet after completing the session with ' + (learner ? learner.name : 'the learner') + '.', '#/app/wallet');
  notify(s.learner_id, 'session', 'Session completed', 'The session with ' + (teacher ? teacher.name : 'the teacher') + ' is completed. Rate the teacher to help other learners.', '#/app/sessions');
  evaluateBadges(s.teacher_id);
  return true;
}

function sweep() {
  const db = getDb();
  const now = Date.now();
  const nowIsoStr = new Date(now).toISOString();

  // 24-hour request expiry (FR7.2)
  const stale = db.prepare("SELECT * FROM sessions WHERE status='requested' AND expires_at < ?").all(nowIsoStr);
  for (const s of stale) {
    const r = db.prepare("UPDATE sessions SET status='expired' WHERE id=? AND status='requested'").run(s.id);
    if (r.changes) {
      notify(s.learner_id, 'session', 'Request expired', 'Your session request #' + s.id + ' was not answered within 24 hours and has expired.', '#/app/sessions');
      notify(s.teacher_id, 'session', 'Request expired', 'Session request #' + s.id + ' expired because it was not answered within 24 hours.', '#/app/sessions');
    }
  }

  // 72-hour auto completion (FR11.1)
  const accepted = db.prepare("SELECT * FROM sessions WHERE status='accepted'").all();
  for (const s of accepted) {
    const end = sessionEndMs(s);
    if (end + 72 * HOUR < now) {
      completeSession(s, true);
    }
  }

  // 24-hour reminder
  const soon = db.prepare("SELECT * FROM sessions WHERE status='accepted'").all();
  for (const s of soon) {
    const start = sessionStartMs(s);
    if (start > now && start - now <= 24 * HOUR) {
      const seen = db.prepare('SELECT 1 AS x FROM reminders WHERE session_id=?').get(s.id);
      if (!seen) {
        db.prepare('INSERT INTO reminders(session_id, sent_at) VALUES (?,?)').run(s.id, nowIsoStr);
        notify(s.learner_id, 'reminder', 'Session reminder', 'Session #' + s.id + ' starts on ' + s.date + ' at ' + s.start_time + '.', '#/app/sessions');
        notify(s.teacher_id, 'reminder', 'Session reminder', 'Session #' + s.id + ' starts on ' + s.date + ' at ' + s.start_time + '.', '#/app/sessions');
      }
    }
  }

  db.prepare('DELETE FROM revoked_tokens WHERE expires_at < ?').run(nowIsoStr);
}

module.exports = {
  ApiError, HOUR, nowIso, addMs, addHours, todayStr, localDate, sessionStartMs, sessionEndMs, fmtDate,
  hashPassword, verifyPassword, newToken, code6, str, num,
  signToken, parseToken, checkTokenSig, isTokenRevoked,
  addLedger, balanceOf, currentPolicy, notify, notifyAdmins, audit, adminIds,
  avgRating, evaluateBadges, badgesOf, completeSession, sweep, BADGE_LEVELS
};
