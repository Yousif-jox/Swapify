'use strict';

let router = null;
let ready = null;

function buildRouter() {
  const { createRouter } = require('../src/router');
  const r = createRouter();
  for (const name of ['account', 'skills', 'discovery', 'sessions', 'credits', 'engagement', 'admin', 'notifications']) {
    require('../src/routes/' + name)(r);
  }
  return r;
}

// Restores the Supabase snapshot (if configured) before the first request is handled.
function getRouter() {
  if (router) return Promise.resolve(router);
  if (!ready) {
    ready = (async () => {
      const { initDb } = require('../src/db');
      await initDb();
      router = buildRouter();
      return router;
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

// Vercel runs this function for /api/* requests (see vercel.json).
module.exports = async (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    const r = await getRouter();
    return r.handle(req, res, url);
  } catch (e) {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'startup failed', node: process.version, detail: String((e && e.stack) || e) }));
  }
};
