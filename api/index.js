'use strict';

let router = null;
let loadError = null;

function getRouter() {
  if (router) return router;
  if (loadError) throw loadError;
  try {
    const { initDb } = require('../src/db');
    const { createRouter } = require('../src/router');
    initDb();
    router = createRouter();
    for (const name of ['account', 'skills', 'discovery', 'sessions', 'credits', 'engagement', 'admin', 'notifications']) {
      require('../src/routes/' + name)(router);
    }
    return router;
  } catch (e) {
    loadError = e;
    throw e;
  }
}

// Vercel runs this function for /api/* requests (see vercel.json).
module.exports = (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    return getRouter().handle(req, res, url);
  } catch (e) {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'startup failed', node: process.version, detail: String((e && e.stack) || e) }));
  }
};
