'use strict';
const supabase = require('./supabase');

// Copies every SQLite table into the matching Supabase Postgres tables (created with
// supabase/schema.sql) through the PostgREST API, so the data is readable in Table Editor.
const TABLES = [
  ['users', 'id'], ['verification_codes', 'id'], ['auth_tokens', 'token'], ['revoked_tokens', 'token'],
  ['categories', 'id'], ['policy_versions', 'id'], ['skills', 'id'], ['availability', 'id'],
  ['interests', 'id'], ['favourites', 'user_id'], ['match_dismissals', 'user_id'],
  ['sessions', 'id'], ['ledger', 'id'], ['ratings', 'id'], ['messages', 'id'],
  ['notifications', 'id'], ['notification_mutes', 'user_id'], ['reports', 'id'],
  ['appeals', 'id'], ['audit_log', 'id'], ['badges', 'id'], ['blocks', 'user_id'],
  ['exports', 'id'], ['reminders', 'session_id']
];

const lastSig = new Map();
const missingUntil = new Map();
const MISSING_TTL = 30 * 1000;

function restHeaders(cfg, extra) {
  return Object.assign({ Authorization: 'Bearer ' + cfg.key, apikey: cfg.key }, extra || {});
}

function looksMissing(status, text) {
  return status === 404 || /PGRST205|does not exist|schema cache|relation .* does not exist/i.test(text || '');
}

async function syncTable(cfg, db, table, pk) {
  if ((missingUntil.get(table) || 0) > Date.now()) return;
  let rows;
  try { rows = db.prepare('SELECT * FROM ' + table).all(); } catch (e) { return; }
  const sig = JSON.stringify(rows);
  if (lastSig.get(table) === sig) return;
  const url = cfg.url + '/rest/v1/' + table;

  let res = await fetch(url + '?' + pk + '=not.is.null', {
    method: 'DELETE',
    headers: restHeaders(cfg, { Prefer: 'return=minimal' })
  });
  let text = res.ok ? '' : await res.text().catch(() => '');
  if (!res.ok) {
    if (looksMissing(res.status, text)) { missingUntil.set(table, Date.now() + MISSING_TTL); return; }
    console.warn('[pgmirror] delete ' + table + ':', res.status, text.slice(0, 160));
    return;
  }
  if (rows.length) {
    res = await fetch(url, {
      method: 'POST',
      headers: restHeaders(cfg, { 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
      body: sig
    });
    if (!res.ok) {
      text = await res.text().catch(() => '');
      if (looksMissing(res.status, text)) { missingUntil.set(table, Date.now() + MISSING_TTL); return; }
      console.warn('[pgmirror] insert ' + table + ':', res.status, text.slice(0, 160));
      return;
    }
  }
  lastSig.set(table, sig);
}

async function sync(db) {
  const cfg = supabase.config();
  if (!cfg) return;
  await Promise.all(TABLES.map(([table, pk]) => syncTable(cfg, db, table, pk).catch((e) => {
    console.warn('[pgmirror] ' + table + ':', e.message);
  })));
}

module.exports = { sync, TABLES };
