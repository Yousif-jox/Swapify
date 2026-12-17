'use strict';
// S9 - Notification Service
const { getDb } = require('../db');
const { ApiError } = require('../util');

const KINDS = ['session', 'reminder', 'message', 'badge', 'wallet', 'moderation', 'rating', 'account'];
const KIND_LABELS = {
  session: 'Session updates', reminder: 'Session reminders', message: 'Messages', badge: 'Badges',
  wallet: 'Wallet & credits', moderation: 'Moderation', rating: 'Ratings', account: 'Account'
};

module.exports = function register(r) {
  r.get('/api/notifications', ({ user }) => {
    const db = getDb();
    const rows = db.prepare('SELECT id, kind, title, body, link, read_at, created_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 60').all(user.id);
    const unread = db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read_at IS NULL').get(user.id).n;
    const muted = db.prepare('SELECT kind FROM notification_mutes WHERE user_id=?').all(user.id).map(x => x.kind);
    return { notifications: rows, unread, muted };
  }, { auth: 'user' });

  r.post('/api/notifications/:id/read', ({ user, params }) => {
    getDb().prepare('UPDATE notifications SET read_at=COALESCE(read_at, ?) WHERE id=? AND user_id=?').run(new Date().toISOString(), Number(params.id), user.id);
    return { ok: true };
  }, { auth: 'user' });

  r.post('/api/notifications/read-all', ({ user }) => {
    getDb().prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL').run(new Date().toISOString(), user.id);
    return { ok: true };
  }, { auth: 'user' });

  r.get('/api/notification-prefs', ({ user }) => {
    const muted = getDb().prepare('SELECT kind FROM notification_mutes WHERE user_id=?').all(user.id).map(x => x.kind);
    return { kinds: KINDS.map(k => ({ kind: k, label: KIND_LABELS[k], muted: muted.includes(k) })) };
  }, { auth: 'user' });

  r.post('/api/notification-prefs', ({ user, body }) => {
    const db = getDb();
    const kind = String(body.kind || '');
    if (!KINDS.includes(kind)) throw new ApiError(400, 'Unknown notification kind', 'BAD_KIND');
    if (body.muted) {
      db.prepare('INSERT OR IGNORE INTO notification_mutes(user_id, kind) VALUES (?,?)').run(user.id, kind);
    } else {
      db.prepare('DELETE FROM notification_mutes WHERE user_id=? AND kind=?').run(user.id, kind);
    }
    return { ok: true };
  }, { auth: 'user' });
};
