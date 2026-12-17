'use strict';
const fs = require('node:fs');
const { DB_PATH, initDb, getDb } = require('./db');
const supabase = require('./supabase');

for (const suffix of ['', '-wal', '-shm']) {
  try { fs.unlinkSync(DB_PATH + suffix); } catch (e) { /* not there */ }
}
initDb({ fresh: true }).then(async () => {
  if (supabase.isEnabled()) await supabase.save(getDb(), DB_PATH);
  console.log('Database reset and seeded at ' + DB_PATH);
}).catch((e) => { console.error(e); process.exit(1); });
