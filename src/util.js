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
const TZ = 'Africa/Cairo';

function nowIso() { return new Date().toISOString(); }
function addMs(iso, ms) { return new Date(new Date(iso).getTime() + ms).toISOString(); }
function addHours(iso, h) { return addMs(iso, h * HOUR); }

// The platform works on Cairo wall-clock time, whatever timezone the server runs in.
const cairoFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
});
function cairoParts(ms) {
  const p = {};
  for (const part of cairoFmt.formatToParts(new Date(ms))) p[part.type] = part.value;
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), hh: p.hour === '24' ? 0 : Number(p.hour), mm: Number(p.minute), ss: Number(p.second) };
}
function todayStr(d) { return localDate(d); }
function localDate(d) {
  const ms = d === undefined ? Date.now() : (d instanceof Date ? d.getTime() : new Date(d).getTime());
  const p = cairoParts(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return p.y + '-' + pad(p.m) + '-' + pad(p.d);
}
// Cairo date + "HH:MM" -> UTC milliseconds
function cairoMs(dateStr, timeStr) {
  const [y, mo, d] = String(dateStr).split('-').map(Number);
  const [hh, mm] = String(timeStr || '00:00').split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, hh || 0, mm || 0, 0);
  let res = guess;
  for (let i = 0; i < 2; i++) {
    const p = cairoParts(res);
    res = guess - (Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss) - res);
  }
  return res;
}
function sessionStartMs(s) { return cairoMs(s.date, s.start_time); }
function sessionEndMs(s) { return cairoMs(s.date, s.end_time); }
function fmtDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 32).toString('hex');
  return salt + ':' + hash;
}
function verifyPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  if (!/^[0-9a-f]{64}$/i.test(hash || '')) return false;
  const got = crypto.scryptSync(String(pw), salt, 32);
  const want = Buffer.from(hash, 'hex');
  if (want.length !== got.length) return false;
  return crypto.timingSafeEqual(want, got);
}
function newToken() { return crypto.randomBytes(24).toString('hex'); }

// Signed login token: "<user id>.<expires ms>.<hmac>". It carries no database row, so every
// serverless instance can verify it with the same secret.
const TOKEN_SECRET = process.env.SWAPIFY_SECRET || 'swapify-demo-token-secret';
// NFR2: a session ends after 30 minutes of inactivity; the router slides the expiry
// forward on every authenticated request.
const TOKEN_TTL = 30 * 60 * 1000;
function tokenSig(payload) {
  return crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('hex').slice(0, 24);
}
function signToken(user, ttlMs) {
  const payload = user.id + '.' + (Date.now() + (ttlMs || TOKEN_TTL));
  return payload + '.' + tokenSig(payload);
}
function parseToken(token) {
  const m = /^(\d+)\.(\d+)\.([0-9a-f]{24})$/.exec(String(token || ''));
  if (!m) return null;
  const exp = Number(m[2]);
  if (exp < Date.now()) return null;
  const payload = m[1] + '.' + m[2];
  const want = Buffer.from(tokenSig(payload), 'hex');
  const got = Buffer.from(m[3], 'hex');
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  return { uid: Number(m[1]), exp, payload };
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
  const DAY = 24 * HOUR;

  // 24-hour request expiry (FR7.2)
  const stale = db.prepare("SELECT * FROM sessions WHERE status='requested' AND expires_at < ?").all(nowIsoStr);
  for (const s of stale) {
    const r = db.prepare("UPDATE sessions SET status='expired' WHERE id=? AND status='requested'").run(s.id);
    if (r.changes) {
      notify(s.learner_id, 'session', 'Request expired', 'Your session request #' + s.id + ' was not answered within 24 hours and has expired.', '#/app/sessions');
      notify(s.teacher_id, 'session', 'Request expired', 'Session request #' + s.id + ' expired because it was not answered within 24 hours.', '#/app/sessions');
    }
  }

  // reschedule proposals must be answered within 24 hours (FR7.5)
  const rsCut = new Date(now - DAY).toISOString();
  const rsStale = db.prepare("SELECT * FROM sessions WHERE status='accepted' AND reschedule_date IS NOT NULL AND reschedule_at IS NOT NULL AND reschedule_at < ?").all(rsCut);
  for (const s of rsStale) {
    const r = db.prepare('UPDATE sessions SET reschedule_date=NULL, reschedule_start=NULL, reschedule_end=NULL, reschedule_by=NULL, reschedule_at=NULL WHERE id=?').run(s.id);
    if (r.changes) {
      notify(s.learner_id, 'session', 'Reschedule request expired', 'The proposed new time for session #' + s.id + ' was not answered within 24 hours. The original time stays.', '#/app/sessions/' + s.id);
      notify(s.teacher_id, 'session', 'Reschedule request expired', 'The proposed new time for session #' + s.id + ' was not answered within 24 hours. The original time stays.', '#/app/sessions/' + s.id);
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

  // chat retention: messages are deleted 90 days after the session end (FR17.4)
  const chatSessions = db.prepare('SELECT DISTINCT s.* FROM sessions s JOIN messages m ON m.session_id = s.id').all();
  for (const s of chatSessions) {
    if (sessionEndMs(s) + 90 * DAY < now) db.prepare('DELETE FROM messages WHERE session_id=?').run(s.id);
  }

  // pending verification expires after 7 days without an admin decision (FR13.4)
  const pendCut = new Date(now - 7 * DAY).toISOString();
  const pendStale = db.prepare("SELECT * FROM users WHERE role='student' AND status='pending' AND verified_at IS NOT NULL AND verified_at < ?").all(pendCut);
  for (const u of pendStale) {
    const r = db.prepare("UPDATE users SET status='expired' WHERE id=? AND status='pending'").run(u.id);
    if (r.changes) {
      notify(u.id, 'account', 'Verification request expired', 'Your verification request waited 7 days without an admin decision and has expired. Open the app to send it again.', '#/pending');
      notifyAdmins('admin', 'Verification request expired', u.name + ' (' + u.email + ') waited 7 days without a decision, so the request expired.', '#/app/admin/verify');
    }
  }

  // 14-day deletion grace period: anonymise the profile, keep history rows (FR19.3)
  const delCut = new Date(now - 14 * DAY).toISOString();
  const delUsers = db.prepare("SELECT * FROM users WHERE role='student' AND deletion_requested_at IS NOT NULL AND deletion_requested_at < ? AND status<>'deleted'").all(delCut);
  for (const u of delUsers) {
    db.prepare("UPDATE users SET name='Deleted user', email=?, pass_hash=?, status='deleted', bio='', faculty='', color='#9ca3af', reject_reason=NULL, deletion_requested_at=NULL, approved_at=NULL WHERE id=?")
      .run('deleted-user-' + u.id + '@deleted.local', 'deleted:' + newToken(), u.id);
    db.prepare("UPDATE skills SET status='archived' WHERE owner_id=? AND status<>'archived'").run(u.id);
    db.prepare("UPDATE sessions SET status='cancelled' WHERE learner_id=? AND status='requested'").run(u.id);
    db.prepare('DELETE FROM auth_tokens WHERE user_id=?').run(u.id);
    db.prepare('DELETE FROM verification_codes WHERE user_id=?').run(u.id);
    db.prepare('DELETE FROM notifications WHERE user_id=?').run(u.id);
    db.prepare('DELETE FROM interests WHERE user_id=?').run(u.id);
    db.prepare('DELETE FROM favourites WHERE user_id=? OR teacher_id=?').run(u.id, u.id);
    db.prepare('DELETE FROM match_dismissals WHERE user_id=? OR teacher_id=?').run(u.id, u.id);
    db.prepare('DELETE FROM blocks WHERE user_id=? OR blocked_id=?').run(u.id, u.id);
    db.prepare('DELETE FROM notification_mutes WHERE user_id=?').run(u.id);
    audit(null, 'account.delete', 'user:' + u.id, '14-day grace period ended; profile anonymised and history kept');
  }

  db.prepare('DELETE FROM revoked_tokens WHERE expires_at < ?').run(nowIsoStr);
}

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csvSection(title, cols, rows) {
  const lines = [title, cols.join(',')];
  for (const r of rows) lines.push(cols.map(c => csvCell(r[c])).join(','));
  return lines.join('\n');
}

module.exports = {
  ApiError, HOUR, nowIso, addMs, addHours, todayStr, localDate, cairoMs, sessionStartMs, sessionEndMs, fmtDate,
  hashPassword, verifyPassword, newToken, code6, str, num,
  signToken, parseToken, isTokenRevoked,
  addLedger, balanceOf, currentPolicy, notify, notifyAdmins, audit, adminIds,
  avgRating, evaluateBadges, badgesOf, completeSession, sweep, BADGE_LEVELS, csvCell, csvSection
};
