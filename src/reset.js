'use strict';
const fs = require('node:fs');
const { DB_PATH, initDb } = require('./db');

for (const suffix of ['', '-wal', '-shm']) {
  try { fs.unlinkSync(DB_PATH + suffix); } catch (e) { /* not there */ }
}
initDb();
console.log('Database reset and seeded at ' + DB_PATH);
