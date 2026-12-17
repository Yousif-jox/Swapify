'use strict';
// S7 - Verification & Moderation (admin) and S10 - Platform Configuration & Reporting
const { getDb } = require('../db');
const U = require('../util');
const { ApiError, str, num } = U;

const REJECT_CODES = ['Incomplete or unclear profile', 'Name does not match student records', 'Suspicious activity', 'Unverifiable identity'];

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csvSection(title, cols, rows) {
  const lines = [title, cols.join(',')];
  for (const r of rows) lines.push(cols.map(c => csvCell(r[c])).join(','));
  return lines.join('\n');
}

function userBrief(id) {
  const u = getDb().prepare('SELECT id, name, email, color, status, role FROM users WHERE id=?').get(id);
  return u || null;
}

module.exports = function register(r) {
  // ---------- Overview ----------
  r.get('/api/admin/overview', () => {
    U.sweep();
    const db = getDb();
    const counts = (sql, ...a) => db.prepare(sql).get(...a).n;
    const sessionsByStatus = {};
    for (const row of db.prepare('SELECT status, COUNT(*) AS n FROM sessions GROUP BY status').all()) sessionsByStatus[row.status] = row.n;
    return {
      users: {
        total: counts("SELECT COUNT(*) AS n FROM users WHERE role='student'"),
        active: counts("SELECT COUNT(*) AS n FROM users WHERE role='student' AND status='active'"),
        pending: counts("SELECT COUNT(*) AS n FROM users WHERE status='pending'"),
        suspended: counts("SELECT COUNT(*) AS n FROM users WHERE status='suspended'")
      },
      sessions: sessionsByStatus,
      credits_in_circulation: counts("SELECT COALESCE(SUM(delta),0) AS n FROM ledger WHERE type IN ('welcome','transfer','refund','adjustment')"),
      open_reports: counts("SELECT COUNT(*) AS n FROM reports WHERE status='open'"),
      appeals: counts("SELECT COUNT(*) AS n FROM appeals WHERE status='open'"),
      pending_verification: counts("SELECT COUNT(*) AS n FROM users WHERE status='pending'"),
      recent_audit: db.prepare('SELECT a.*, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 6').all()
    };
  }, { auth: 'admin' });

  // ---------- S7 Verification ----------
  r.get('/api/admin/verification', () => {
    const db = getDb();
    const rows = db.prepare("SELECT id, name, email, faculty, year, bio, color, verified_at, created_at FROM users WHERE status='pending' ORDER BY verified_at ASC, id ASC").all();
    const done = db.prepare("SELECT id, name, email, status, reject_reason, approved_at, verified_at FROM users WHERE status IN ('active','rejected') AND role='student' ORDER BY COALESCE(approved_at, verified_at) DESC LIMIT 8").all();
    return { queue: rows, recent: done, reason_codes: REJECT_CODES };
  }, { auth: 'admin' });

  r.post('/api/admin/verification/:id/approve', ({ user, params }) => {
    const db = getDb();
    const t = db.prepare('SELECT * FROM users WHERE id=?').get(Number(params.id));
    if (!t) throw new ApiError(404, 'User not found');
    if (t.status !== 'pending') throw new ApiError(400, 'This account is not waiting for verification');
    db.prepare("UPDATE users SET status='active', approved_at=?, reject_reason=NULL WHERE id=?").run(U.nowIso(), t.id);
    U.notify(t.id, 'account', 'Account approved', 'Welcome to Swapify! Your account was verified. You can now search, book sessions and offer skills.', '#/app');
    U.audit(user.id, 'account.approve', 'user:' + t.id, t.name + ' (' + t.email + ')');
    return { ok: true };
  }, { auth: 'admin' });

  r.post('/api/admin/verification/:id/reject', ({ user, params, body }) => {
    const db = getDb();
    const t = db.prepare('SELECT * FROM users WHERE id=?').get(Number(params.id));
    if (!t) throw new ApiError(404, 'User not found');
    if (t.status !== 'pending') throw new ApiError(400, 'This account is not waiting for verification');
    const code = str(body.code, 'Reason', { required: true });
    if (!REJECT_CODES.includes(code)) throw new ApiError(400, 'Pick a reason from the list');
    const note = str(body.note, 'Note', { max: 300 });
    const reason = code + (note ? ' - ' + note : '');
    db.prepare("UPDATE users SET status='rejected', reject_reason=?, approved_at=? WHERE id=?").run(reason, U.nowIso(), t.id);
    db.prepare('DELETE FROM auth_tokens WHERE user_id=?').run(t.id);
    U.notify(t.id, 'account', 'Verification rejected', 'Your account was not approved: ' + reason + '. You may submit one appeal.', '#/appeal');
    U.audit(user.id, 'account.reject', 'user:' + t.id, reason);
    return { ok: true };
  }, { auth: 'admin' });

  // ---------- Users ----------
  r.get('/api/admin/users', ({ query }) => {
    const db = getDb();
    const q = (query.get('q') || '').trim();
    let rows;
    if (q) {
      const like = '%' + q + '%';
      rows = db.prepare("SELECT id, name, email, status, faculty, year, color, created_at FROM users WHERE role='student' AND (name LIKE ? OR email LIKE ?) ORDER BY id LIMIT 60").all(like, like);
    } else {
      rows = db.prepare("SELECT id, name, email, status, faculty, year, color, created_at FROM users WHERE role='student' ORDER BY id LIMIT 60").all();
    }
    const users = rows.map(u => ({
      ...u, balance: U.balanceOf(u.id),
      completed_teaching: db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE teacher_id=? AND status='completed'").get(u.id).n,
      completed_learning: db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE learner_id=? AND status='completed'").get(u.id).n,
      reputation: U.avgRating(u.id, 'learner')
    }));
    return { users };
  }, { auth: 'admin' });

  r.post('/api/admin/users/:id/suspend', ({ user, params, body }) => {
    const db = getDb();
    const t = db.prepare('SELECT * FROM users WHERE id=?').get(Number(params.id));
    if (!t) throw new ApiError(404, 'User not found');
    if (t.role === 'admin') throw new ApiError(400, 'Admins cannot be suspended');
    if (t.status !== 'active') throw new ApiError(400, 'Only an active account can be suspended');
    const reason = str(body.reason, 'Reason', { required: true, min: 3, max: 200 });
    db.prepare("UPDATE users SET status='suspended', reject_reason=? WHERE id=?").run(reason, t.id);
    U.notify(t.id, 'moderation', 'Account suspended', 'Your account was suspended: ' + reason + '. You may submit one appeal.', '#/appeal');
    U.audit(user.id, 'user.suspend', 'user:' + t.id, reason);
    return { ok: true };
  }, { auth: 'admin' });

  r.post('/api/admin/users/:id/reactivate', ({ user, params }) => {
    const db = getDb();
    const t = db.prepare('SELECT * FROM users WHERE id=?').get(Number(params.id));
    if (!t) throw new ApiError(404, 'User not found');
    if (t.status !== 'suspended') throw new ApiError(400, 'This account is not suspended');
    db.prepare("UPDATE users SET status='active', reject_reason=NULL WHERE id=?").run(t.id);
    U.notify(t.id, 'moderation', 'Account reactivated', 'Your account is active again.', '#/app');
    U.audit(user.id, 'user.reactivate', 'user:' + t.id, t.name);
    return { ok: true };
  }, { auth: 'admin' });

  // ---------- Reports ----------
  r.get('/api/admin/reports', () => {
    const db = getDb();
    const rows = db.prepare(`SELECT r.*, u.name AS reporter_name, u.email AS reporter_email FROM reports r JOIN users u ON u.id=r.reporter_id ORDER BY (r.status='open') DESC, r.id DESC LIMIT 50`).all();
    const reports = rows.map(x => {
      let target = null;
      if (x.target_type === 'user') target = { type: 'user', user: userBrief(x.target_id) };
      else {
        const s = db.prepare('SELECT s.*, sk.title AS skill_title FROM sessions s JOIN skills sk ON sk.id=s.skill_id WHERE s.id=?').get(x.target_id);
        if (s) target = { type: 'session', id: s.id, status: s.status, date: s.date, start_time: s.start_time, skill_title: s.skill_title, teacher: userBrief(s.teacher_id), learner: userBrief(s.learner_id) };
      }
      return { ...x, target };
    });
    return { reports };
  }, { auth: 'admin' });

  r.post('/api/admin/reports/:id/resolve', ({ user, params, body }) => {
    const db = getDb();
    const rep = db.prepare('SELECT * FROM reports WHERE id=?').get(Number(params.id));
    if (!rep) throw new ApiError(404, 'Report not found');
    if (rep.status !== 'open') throw new ApiError(400, 'This report is already resolved');
    const decision = str(body.decision, 'Decision', { required: true, min: 3, max: 300 });
    let suspended = null;
    const suspendId = body.suspend_user_id ? Number(body.suspend_user_id) : null;
    if (suspendId) {
      const t = db.prepare('SELECT * FROM users WHERE id=?').get(suspendId);
      if (t && t.role !== 'admin' && t.status === 'active') {
        db.prepare("UPDATE users SET status='suspended', reject_reason=? WHERE id=?").run('Moderation decision: ' + decision, t.id);
        U.notify(t.id, 'moderation', 'Account suspended', 'Your account was suspended after a moderation review: ' + decision + '. You may submit one appeal.', '#/appeal');
        U.audit(user.id, 'user.suspend', 'user:' + t.id, 'From report #' + rep.id + ': ' + decision);
        suspended = t.id;
      }
    }
    db.prepare("UPDATE reports SET status='resolved', decision=?, resolved_by=?, resolved_at=? WHERE id=?").run(decision, user.id, U.nowIso(), rep.id);
    U.notify(rep.reporter_id, 'moderation', 'Report reviewed', 'Your report #' + rep.id + ' was reviewed. Decision: ' + decision, '#/app/notifications');
    U.audit(user.id, 'report.resolve', 'report:' + rep.id, decision);
    return { ok: true, suspended_user_id: suspended };
  }, { auth: 'admin' });

  // ---------- Appeals ----------
  r.get('/api/admin/appeals', () => {
    const db = getDb();
    return { appeals: db.prepare('SELECT a.*, u.name AS user_name, u.email AS user_email, u.status AS user_status, u.reject_reason FROM appeals a JOIN users u ON u.id=a.user_id ORDER BY (a.status=\'open\') DESC, a.id DESC').all() };
  }, { auth: 'admin' });

  r.post('/api/admin/appeals/:id/decide', ({ user, params, body }) => {
    const db = getDb();
    const ap = db.prepare('SELECT * FROM appeals WHERE id=?').get(Number(params.id));
    if (!ap) throw new ApiError(404, 'Appeal not found');
    if (ap.status !== 'open') throw new ApiError(400, 'This appeal was already decided');
    const accept = !!body.accept;
    const note = str(body.note, 'Note', { max: 300 });
    if (accept) {
      db.prepare("UPDATE users SET status='active', reject_reason=NULL WHERE id=?").run(ap.user_id);
      U.notify(ap.user_id, 'moderation', 'Appeal accepted', 'Your appeal was accepted. Your account is active again.' + (note ? ' Note: ' + note : ''), '#/app');
    } else {
      U.notify(ap.user_id, 'moderation', 'Appeal rejected', 'Your appeal was reviewed and rejected.' + (note ? ' Note: ' + note : ''), '#/app');
    }
    db.prepare('UPDATE appeals SET status=?, decided_by=?, decision_note=?, decided_at=? WHERE id=?').run(accept ? 'accepted' : 'rejected', user.id, note, U.nowIso(), ap.id);
    U.audit(user.id, 'appeal.decide', 'appeal:' + ap.id, (accept ? 'accepted' : 'rejected') + (note ? ' - ' + note : ''));
    return { ok: true };
  }, { auth: 'admin' });

  // ---------- Categories ----------
  r.get('/api/admin/categories', () => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM categories ORDER BY active DESC, name').all();
    return { categories: rows.map(c => ({ ...c, skills: db.prepare('SELECT COUNT(*) AS n FROM skills WHERE category_id=?').get(c.id).n })) };
  }, { auth: 'admin' });

  r.post('/api/admin/categories', ({ user, body }) => {
    const db = getDb();
    const name = str(body.name, 'Category name', { required: true, min: 2, max: 40 });
    if (db.prepare('SELECT 1 AS x FROM categories WHERE lower(name)=lower(?)').get(name)) throw new ApiError(409, 'A category with this name already exists');
    const res = db.prepare('INSERT INTO categories(name, active, created_at) VALUES (?,1,?)').run(name, U.nowIso());
    U.audit(user.id, 'category.add', 'category:' + res.lastInsertRowid, name);
    return { ok: true, id: Number(res.lastInsertRowid) };
  }, { auth: 'admin' });

  r.patch('/api/admin/categories/:id', ({ user, params, body }) => {
    const db = getDb();
    const c = db.prepare('SELECT * FROM categories WHERE id=?').get(Number(params.id));
    if (!c) throw new ApiError(404, 'Category not found');
    let name = c.name, active = c.active;
    if (body.name !== undefined) {
      name = str(body.name, 'Category name', { required: true, min: 2, max: 40 });
      const dup = db.prepare('SELECT id FROM categories WHERE lower(name)=lower(?) AND id<>?').get(name, c.id);
      if (dup) throw new ApiError(409, 'A category with this name already exists');
    }
    if (body.active !== undefined) active = body.active ? 1 : 0;
    db.prepare('UPDATE categories SET name=?, active=? WHERE id=?').run(name, active, c.id);
    U.audit(user.id, 'category.update', 'category:' + c.id, name + (active ? ' (active)' : ' (deactivated)'));
    return { ok: true };
  }, { auth: 'admin' });

  // ---------- Credit policy ----------
  r.get('/api/policy', () => ({ policy: U.currentPolicy() }));

  r.get('/api/admin/policy', () => {
    const db = getDb();
    const versions = db.prepare('SELECT p.*, u.name AS author_name FROM policy_versions p LEFT JOIN users u ON u.id=p.author_id ORDER BY version DESC').all();
    return { policy: U.currentPolicy(), versions };
  }, { auth: 'admin' });

  r.post('/api/admin/policy', ({ user, body }) => {
    const db = getDb();
    const starting = num(body.starting_credits, 'Starting credits', { int: true, min: 1, max: 20 });
    const min = num(body.min_price, 'Minimum price', { int: true, min: 1, max: 5 });
    const max = num(body.max_price, 'Maximum price', { int: true, min: 1, max: 10 });
    if (max < min) throw new ApiError(400, 'Maximum price must be greater than or equal to the minimum price');
    const cur = U.currentPolicy();
    if (cur && cur.starting_credits === starting && cur.min_price === min && cur.max_price === max) throw new ApiError(400, 'Nothing changed. Edit at least one value.');
    const version = (cur ? cur.version : 0) + 1;
    db.prepare('INSERT INTO policy_versions(version, starting_credits, min_price, max_price, author_id, created_at) VALUES (?,?,?,?,?,?)').run(version, starting, min, max, user.id, U.nowIso());
    U.audit(user.id, 'policy.publish', 'policy:v' + version, 'starting=' + starting + ', min=' + min + ', max=' + max);
    return { ok: true, policy: U.currentPolicy() };
  }, { auth: 'admin' });

  // ---------- Analytics & export ----------
  r.get('/api/admin/analytics', () => {
    const db = getDb();
    const byStatus = {};
    for (const row of db.prepare('SELECT status, COUNT(*) AS n FROM sessions GROUP BY status').all()) byStatus[row.status] = row.n;
    const totalDecided = (byStatus.completed || 0) + (byStatus.declined || 0) + (byStatus.expired || 0) + (byStatus.cancelled || 0) + (byStatus.no_show || 0);
    const topCategories = db.prepare(`SELECT c.name AS category, COUNT(*) AS sessions
        FROM sessions s JOIN skills sk ON sk.id=s.skill_id JOIN categories c ON c.id=sk.category_id
        WHERE s.status='completed' GROUP BY c.id ORDER BY sessions DESC LIMIT 5`).all();
    const topTeachers = db.prepare(`SELECT u.id, u.name, u.color, COUNT(*) AS completed
        FROM sessions s JOIN users u ON u.id=s.teacher_id WHERE s.status='completed' GROUP BY u.id ORDER BY completed DESC LIMIT 5`).all()
      .map(t => ({ ...t, reputation: U.avgRating(t.id, 'learner') }));
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = U.localDate(d);
      const iso = d.toISOString().slice(0, 10);
      days.push({ day: key, signups: db.prepare('SELECT COUNT(*) AS n FROM users WHERE substr(created_at,1,10)=?').get(iso).n });
    }
    const ledgerTotals = db.prepare("SELECT type, COUNT(*) AS n, COALESCE(SUM(ABS(delta)),0) AS volume FROM ledger GROUP BY type").all();
    return {
      users: {
        total: db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='student'").get().n,
        active: db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='student' AND status='active'").get().n,
        pending: db.prepare("SELECT COUNT(*) AS n FROM users WHERE status='pending'").get().n,
        suspended: db.prepare("SELECT COUNT(*) AS n FROM users WHERE status='suspended'").get().n
      },
      sessions: { by_status: byStatus, total: Object.values(byStatus).reduce((a, b) => a + b, 0), completion_rate: totalDecided ? Math.round(((byStatus.completed || 0) / totalDecided) * 100) : 0 },
      credits_in_circulation: db.prepare("SELECT COALESCE(SUM(delta),0) AS n FROM ledger WHERE type IN ('welcome','transfer','refund','adjustment')").get().n,
      ledger_totals: ledgerTotals,
      top_categories: topCategories,
      top_teachers: topTeachers,
      signups_last_7_days: days
    };
  }, { auth: 'admin' });

  r.post('/api/admin/export', ({ user }) => {
    const db = getDb();
    const token = U.newToken();
    const expires = U.addMs(U.nowIso(), 15 * 60 * 1000);
    db.prepare('INSERT INTO exports(admin_id, token, expires_at, created_at) VALUES (?,?,?,?)').run(user.id, token, expires, U.nowIso());
    U.audit(user.id, 'export.create', 'export', 'Private CSV link valid for 15 minutes');
    return { ok: true, url: '/api/export/' + token, expires_at: expires };
  }, { auth: 'admin' });

  r.get('/api/export/:token', ({ params, res }) => {
    const db = getDb();
    const ex = db.prepare('SELECT * FROM exports WHERE token=?').get(params.token);
    if (!ex) throw new ApiError(404, 'Invalid export link');
    if (new Date(ex.expires_at).getTime() < Date.now()) throw new ApiError(410, 'This export link has expired. Create a new one from the admin panel.');
    const users = db.prepare("SELECT id, name, email, role, status, faculty, year, created_at FROM users ORDER BY id").all();
    const sessions = db.prepare('SELECT * FROM sessions ORDER BY id').all();
    const ledger = db.prepare('SELECT * FROM ledger ORDER BY id').all();
    const ratings = db.prepare('SELECT * FROM ratings ORDER BY id').all();
    const csv = [
      'Swapify platform export,' + new Date().toISOString(),
      csvSection('USERS', ['id', 'name', 'email', 'role', 'status', 'faculty', 'year', 'created_at'], users),
      csvSection('SESSIONS', ['id', 'skill_id', 'learner_id', 'teacher_id', 'date', 'start_time', 'end_time', 'price', 'status', 'created_at'], sessions),
      csvSection('LEDGER', ['id', 'user_id', 'delta', 'type', 'ref', 'note', 'created_at'], ledger),
      csvSection('RATINGS', ['id', 'session_id', 'rater_id', 'ratee_id', 'rater_role', 'stars', 'review', 'created_at'], ratings)
    ].join('\n\n') + '\n';
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="swapify-export.csv"',
      'Cache-Control': 'no-store'
    });
    res.end(csv);
  });

  r.get('/api/admin/audit', () => {
    const db = getDb();
    return { entries: db.prepare('SELECT a.*, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 120').all() };
  }, { auth: 'admin' });
};
