'use strict';
const { getDb, DB_PATH } = require('./db');
const supabase = require('./supabase');
const pgmirror = require('./pgmirror');
const { ApiError, parseToken, isTokenRevoked, signToken } = require('./util');

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new ApiError(413, 'Request body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      const raw = Buffer.concat(chunks).toString('utf8');
      try {
        const type = req.headers['content-type'] || '';
        if (type.includes('application/x-www-form-urlencoded')) {
          return resolve(Object.fromEntries(new URLSearchParams(raw)));
        }
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(new ApiError(400, 'Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  if (res.writableEnded) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function createRouter() {
  const routes = [];

  function add(method, pattern, handler, opts = {}) {
    routes.push({ method, parts: pattern.split('/').filter(Boolean), handler, auth: opts.auth || null });
  }

  const api = {
    get: (p, h, o) => add('GET', p, h, o),
    post: (p, h, o) => add('POST', p, h, o),
    patch: (p, h, o) => add('PATCH', p, h, o),
    delete: (p, h, o) => add('DELETE', p, h, o),
    handle
  };

  async function handle(req, res, url) {
    try {
      const segs = url.pathname.split('/').filter(Boolean);
      let matched = null;
      let params = {};
      for (const r of routes) {
        if (r.method !== req.method) continue;
        if (r.parts.length !== segs.length) continue;
        let ok = true;
        const p = {};
        for (let i = 0; i < segs.length; i++) {
          const a = r.parts[i];
          if (a.startsWith(':')) p[a.slice(1)] = decodeURIComponent(segs[i]);
          else if (a !== segs[i]) { ok = false; break; }
        }
        if (ok) { matched = r; params = p; break; }
      }
      if (!matched) return sendJson(res, 404, { error: 'Endpoint not found' });

      const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
      let user = null;
      const tk = token ? parseToken(token) : null;
      if (tk && !isTokenRevoked(token)) {
        const row = getDb().prepare('SELECT * FROM users WHERE id=?').get(tk.uid) || null;
        if (row && row.status !== 'unverified' && row.status !== 'suspended' && row.status !== 'rejected' && row.status !== 'deleted') user = row;
      }

      if (matched.auth) {
        if (!user) throw new ApiError(401, 'Please log in to continue', 'UNAUTHENTICATED');
        if (matched.auth === 'active' && user.status !== 'active') {
          if (user.status === 'suspended') throw new ApiError(403, 'Your account is suspended. You can submit an appeal from this page.', 'SUSPENDED');
          if (user.status === 'pending') throw new ApiError(403, 'Your account is waiting for admin approval.', 'PENDING');
          if (user.status === 'expired') throw new ApiError(403, 'Your verification request expired. Log in again to send it again.', 'EXPIRED');
          if (user.status === 'rejected') throw new ApiError(403, 'Your verification was rejected. You may submit an appeal.', 'REJECTED');
          throw new ApiError(403, 'Your account is not active.', 'INACTIVE');
        }
        if (matched.auth === 'admin' && user.role !== 'admin') throw new ApiError(403, 'Admin access required', 'FORBIDDEN');
      }

      // NFR2 sliding session: each authenticated request outside /api/auth extends the
      // 30-minute inactivity window and hands the client a fresh token.
      if (user && token && !url.pathname.startsWith('/api/auth/')) {
        const fresh = signToken(user);
        const db = getDb();
        db.prepare('DELETE FROM auth_tokens WHERE token=?').run(token);
        db.prepare('INSERT OR IGNORE INTO auth_tokens(token, user_id, created_at) VALUES (?,?,?)').run(fresh, user.id, new Date().toISOString());
        res.setHeader('X-Swapify-Token', fresh);
      }

      let body = {};
      if (req.method !== 'GET' && req.method !== 'DELETE') body = await readBody(req, 1_000_000);

      const out = await matched.handler({
        req, res, url, params, query: url.searchParams, body, user, token
      });
      if (req.method !== 'GET' && req.method !== 'HEAD' && supabase.isEnabled()) {
        await Promise.all([supabase.save(getDb(), DB_PATH), pgmirror.sync(getDb())]);
      }
      if (out !== undefined && !res.writableEnded) sendJson(res, 200, out);
    } catch (err) {
      if (err instanceof ApiError) {
        return sendJson(res, err.status, { error: err.message, code: err.code });
      }
      console.error('[api]', req.method, req.url, err);
      sendJson(res, 500, { error: 'Something went wrong on the server' });
    }
  }

  return api;
}

module.exports = { createRouter, sendJson };
