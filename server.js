'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { initDb } = require('./src/db');
const { createRouter, sendJson } = require('./src/router');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.woff2': 'font/woff2'
};

const router = createRouter();
for (const name of ['account', 'skills', 'discovery', 'sessions', 'credits', 'engagement', 'admin', 'notifications']) {
  require('./src/routes/' + name)(router);
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '/index.html') rel = '/index.html';
  else if (rel === '/app' || rel === '/app/' || rel === '/app.html') rel = '/app.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) return notFound(res);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound(res);
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': 'no-cache'
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end('<h1>404</h1><p>Page not found. <a href="/">Go home</a></p>');
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  if (url.pathname.startsWith('/api/')) {
    return router.handle(req, res, url);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }
  serveStatic(req, res, url);
});

// Periodic housekeeping for demo UX: expiry, reminders, 72 h auto-complete.
// The same sweep also runs on GET /api/sessions, so nothing depends on this timer.
const { sweep } = require('./src/util');
setInterval(() => { try { sweep(); } catch (e) { console.error('[sweep]', e.message); } }, 60 * 1000).unref();

initDb().then(() => {
  server.listen(PORT, () => {
    console.log('Swapify is running:  http://localhost:' + PORT);
  });
}).catch((e) => { console.error('startup failed', e); process.exit(1); });
