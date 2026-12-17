'use strict';
const { initDb } = require('../src/db');
const { createRouter } = require('../src/router');

let router = null;
function getRouter() {
  if (!router) {
    initDb();
    router = createRouter();
    for (const name of ['account', 'skills', 'discovery', 'sessions', 'credits', 'engagement', 'admin', 'notifications']) {
      require('../src/routes/' + name)(router);
    }
  }
  return router;
}

// Vercel runs this function for every /api/* request (see vercel.json).
module.exports = (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  return getRouter().handle(req, res, url);
};
