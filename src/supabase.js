'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Syncs the SQLite database file with a private Supabase Storage bucket.
// Enabled only when SUPABASE_URL and a service key are set in the environment.
const URL_BASE = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const KEY = (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '').trim();
const BUCKET = (process.env.SUPABASE_BUCKET || 'swapify').trim();
const OBJECT = 'swapify.db';
const SQLITE_MAGIC = 'SQLite format 3\0';

function isEnabled() {
  return !!(URL_BASE && KEY);
}

function config() {
  return isEnabled() ? { url: URL_BASE, key: KEY } : null;
}

function headers(extra) {
  return Object.assign({ Authorization: 'Bearer ' + KEY, apikey: KEY }, extra || {});
}

async function ensureBucket() {
  try {
    const res = await fetch(URL_BASE + '/storage/v1/bucket', {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false })
    });
    if (res.ok) return true;
    const text = await res.text();
    if (/already exists|Duplicate/i.test(text)) return true;
    console.warn('[supabase] could not create bucket:', res.status, text.slice(0, 200));
  } catch (e) {
    console.warn('[supabase] could not create bucket:', e.message);
  }
  return false;
}

async function download() {
  const paths = ['/object/authenticated/' + BUCKET + '/' + OBJECT, '/object/' + BUCKET + '/' + OBJECT];
  for (const p of paths) {
    const res = await fetch(URL_BASE + '/storage/v1' + p, { headers: headers() });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    const text = await res.text().catch(() => '');
    if (res.status === 404 && /bucket/i.test(text)) await ensureBucket();
  }
  return null;
}

async function restore(dbPath) {
  if (!isEnabled()) return false;
  try {
    const buf = await download();
    if (!buf || !buf.length) return false;
    if (buf.subarray(0, SQLITE_MAGIC.length).toString('latin1') !== SQLITE_MAGIC) {
      console.warn('[supabase] remote snapshot is not a SQLite file, ignoring it');
      return false;
    }
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.writeFileSync(dbPath, buf);
    for (const suffix of ['-wal', '-shm']) {
      try { fs.unlinkSync(dbPath + suffix); } catch (e) { /* not there */ }
    }
    return true;
  } catch (e) {
    console.warn('[supabase] restore failed:', e.message);
    return false;
  }
}

async function upload(db, dbPath) {
  const tmp = dbPath + '.snapshot';
  try { fs.unlinkSync(tmp); } catch (e) { /* not there */ }
  db.prepare('VACUUM INTO ?').run(tmp);
  const data = fs.readFileSync(tmp);
  fs.unlinkSync(tmp);
  const put = () => fetch(URL_BASE + '/storage/v1/object/' + BUCKET + '/' + OBJECT, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' }),
    body: data
  });
  let res = await put();
  if (!res.ok) {
    let text = await res.text();
    if (/bucket/i.test(text)) {
      await ensureBucket();
      res = await put();
      if (!res.ok) text = await res.text().catch(() => text);
    }
    if (!res.ok) console.warn('[supabase] snapshot upload failed:', res.status, text.slice(0, 200));
  }
}

let queue = Promise.resolve();
let pending = false;

// Saves a consistent snapshot to Supabase. Calls are chained so two uploads never overlap.
function save(db, dbPath) {
  if (!isEnabled()) return Promise.resolve();
  pending = true;
  queue = queue.then(() => upload(db, dbPath).catch((e) => {
    console.warn('[supabase] snapshot failed:', e.message);
  })).then(() => { pending = false; });
  return queue;
}

function hasPending() { return pending; }

module.exports = { isEnabled, config, restore, save, hasPending, BUCKET };
