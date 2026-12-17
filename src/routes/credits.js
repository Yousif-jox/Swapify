'use strict';
// S5 - Credit System (wallet, ledger, admin adjustments)
const { getDb } = require('../db');
const U = require('../util');
const { ApiError, num, str } = U;

const TYPE_LABELS = {
  welcome: 'Welcome credits', reserve: 'Reserved for a session', refund: 'Refund',
  transfer: 'Credits earned (taught a session)', adjustment: 'Admin adjustment'
};

module.exports = function register(r) {
  r.get('/api/wallet', ({ user }) => {
    U.sweep();
    const db = getDb();
    const rows = db.prepare('SELECT id, delta, type, ref, note, created_at FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 100').all(user.id);
    const ledger = rows.map(x => ({ ...x, label: TYPE_LABELS[x.type] || x.type }));
    const totals = db.prepare(`SELECT
        COALESCE(SUM(CASE WHEN delta > 0 THEN delta ELSE 0 END),0) AS total_in,
        COALESCE(SUM(CASE WHEN delta < 0 THEN -delta ELSE 0 END),0) AS total_out
        FROM ledger WHERE user_id=?`).get(user.id);
    const reserved = db.prepare(`SELECT COALESCE(SUM(-l.delta),0) AS held FROM ledger l JOIN sessions s ON s.id = CAST(substr(l.ref, 9) AS INTEGER)
        WHERE l.user_id=? AND l.type='reserve' AND s.status='accepted'`).get(user.id).held;
    const earned = db.prepare("SELECT COALESCE(SUM(delta),0) AS n FROM ledger WHERE user_id=? AND type='transfer'").get(user.id).n;
    return { balance: U.balanceOf(user.id), ledger, totals: { ...totals, reserved, earned }, policy: U.currentPolicy() };
  }, { auth: 'active' });

  r.post('/api/admin/credits/adjust', ({ user, body }) => {
    const db = getDb();
    const targetId = num(body.user_id, 'User', { int: true });
    const delta = num(body.delta, 'Amount', { int: true, min: -50, max: 50 });
    const reason = str(body.reason, 'Reason', { required: true, min: 3, max: 200 });
    if (delta === 0) throw new ApiError(400, 'The adjustment cannot be zero');
    if (delta < 0 && U.balanceOf(targetId) + delta < 0) throw new ApiError(400, 'The adjustment would make the balance negative');
    const target = db.prepare('SELECT * FROM users WHERE id=?').get(targetId);
    if (!target) throw new ApiError(404, 'User not found');
    const idem = 'adjust:' + U.newToken();
    U.addLedger(targetId, delta, 'adjustment', 'admin:' + user.id, idem, reason);
    U.notify(targetId, 'wallet', 'Credit adjustment', (delta > 0 ? '+' : '') + delta + ' credit(s) were ' + (delta > 0 ? 'added to' : 'removed from') + ' your wallet by the admin: ' + reason, '#/app/wallet');
    U.audit(user.id, 'credits.adjust', 'user:' + targetId, (delta > 0 ? '+' : '') + delta + ' - ' + reason);
    return { ok: true, balance: U.balanceOf(targetId) };
  }, { auth: 'admin' });
};
