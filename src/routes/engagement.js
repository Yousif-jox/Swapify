'use strict';
// S8 - Communication & Engagement: user blocking (chat safety)
const { getDb } = require('../db');
const U = require('../util');
const { ApiError, num } = U;

module.exports = function register(r) {
  r.get('/api/blocks', ({ user }) => {
    const rows = getDb().prepare('SELECT b.blocked_id AS user_id, u.name, u.color, b.created_at FROM blocks b JOIN users u ON u.id=b.blocked_id WHERE b.user_id=? ORDER BY b.created_at DESC').all(user.id);
    return { blocks: rows };
  }, { auth: 'active' });

  r.post('/api/blocks', ({ user, body }) => {
    const blockedId = num(body.user_id, 'User', { int: true });
    if (blockedId === user.id) throw new ApiError(400, 'You cannot block yourself');
    const t = getDb().prepare('SELECT id FROM users WHERE id=?').get(blockedId);
    if (!t) throw new ApiError(404, 'User not found');
    getDb().prepare('INSERT OR IGNORE INTO blocks(user_id, blocked_id, created_at) VALUES (?,?,?)').run(user.id, blockedId, U.nowIso());
    return { ok: true };
  }, { auth: 'active' });

  r.delete('/api/blocks/:id', ({ user, params }) => {
    getDb().prepare('DELETE FROM blocks WHERE user_id=? AND blocked_id=?').run(user.id, Number(params.id));
    return { ok: true };
  }, { auth: 'active' });
};
