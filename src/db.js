'use strict';
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

// On Vercel only /tmp is writable, so the database lives there (it is re-seeded on a cold start).
const DB_PATH = process.env.SWAPIFY_DB || (process.env.VERCEL ? path.join(os.tmpdir(), 'swapify.db') : path.join(__dirname, '..', 'data', 'swapify.db'));
let _db = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student',
  status TEXT NOT NULL DEFAULT 'unverified',
  faculty TEXT DEFAULT '',
  year INTEGER DEFAULT 1,
  bio TEXT DEFAULT '',
  color TEXT DEFAULT '#6366f1',
  created_at TEXT NOT NULL,
  verified_at TEXT,
  approved_at TEXT,
  reject_reason TEXT,
  deletion_requested_at TEXT
);
CREATE TABLE IF NOT EXISTS verification_codes(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  purpose TEXT NOT NULL,
  code TEXT NOT NULL,
  payload TEXT,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_tokens(
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS categories(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS policy_versions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version INTEGER NOT NULL,
  starting_credits INTEGER NOT NULL,
  min_price INTEGER NOT NULL,
  max_price INTEGER NOT NULL,
  author_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS skills(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  category_id INTEGER NOT NULL,
  description TEXT DEFAULT '',
  price INTEGER NOT NULL,
  level TEXT DEFAULT 'Beginner',
  format TEXT DEFAULT 'Online',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS availability(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  skill_id INTEGER NOT NULL,
  day INTEGER NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS interests(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  skill_name TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS favourites(
  user_id INTEGER NOT NULL,
  teacher_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_id, teacher_id)
);
CREATE TABLE IF NOT EXISTS match_dismissals(
  user_id INTEGER NOT NULL,
  teacher_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_id, teacher_id)
);
CREATE TABLE IF NOT EXISTS sessions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  skill_id INTEGER NOT NULL,
  learner_id INTEGER NOT NULL,
  teacher_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  price INTEGER NOT NULL,
  topic TEXT DEFAULT '',
  meeting_link TEXT DEFAULT '',
  location TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'requested',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  reschedule_date TEXT,
  reschedule_start TEXT,
  reschedule_end TEXT,
  reschedule_by INTEGER,
  reschedule_at TEXT,
  confirmed_learner INTEGER NOT NULL DEFAULT 0,
  confirmed_teacher INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  decline_reason TEXT
);
CREATE TABLE IF NOT EXISTS ledger(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  delta INTEGER NOT NULL,
  type TEXT NOT NULL,
  ref TEXT DEFAULT '',
  idem TEXT NOT NULL UNIQUE,
  note TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ratings(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  rater_id INTEGER NOT NULL,
  ratee_id INTEGER NOT NULL,
  rater_role TEXT NOT NULL,
  stars INTEGER NOT NULL,
  review TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(session_id, rater_role)
);
CREATE TABLE IF NOT EXISTS messages(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  sender_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE TABLE IF NOT EXISTS notifications(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT DEFAULT '',
  link TEXT DEFAULT '',
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notification_mutes(
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  PRIMARY KEY(user_id, kind)
);
CREATE TABLE IF NOT EXISTS reports(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id INTEGER NOT NULL,
  target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  details TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  decision TEXT,
  resolved_by INTEGER,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE TABLE IF NOT EXISTS appeals(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  decided_by INTEGER,
  decision_note TEXT,
  created_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE TABLE IF NOT EXISTS audit_log(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  action TEXT NOT NULL,
  target TEXT DEFAULT '',
  detail TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS badges(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  badge INTEGER NOT NULL,
  sessions_count INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, badge)
);
CREATE TABLE IF NOT EXISTS blocks(
  user_id INTEGER NOT NULL,
  blocked_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_id, blocked_id)
);
CREATE TABLE IF NOT EXISTS exports(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER NOT NULL,
  token TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reminders(
  session_id INTEGER PRIMARY KEY,
  sent_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS revoked_tokens(
  token TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

async function initDb(opts = {}) {
  if (_db) return _db;
  if (!opts.fresh) {
    try { await require('./supabase').restore(DB_PATH); } catch (e) { console.warn('[supabase] restore failed:', e.message); }
  }
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  _db = new DatabaseSync(DB_PATH);
  _db.exec('PRAGMA journal_mode = WAL;');
  _db.exec('PRAGMA foreign_keys = OFF;');
  _db.exec(SCHEMA);
  // Older databases were created before the reschedule_at column existed.
  const sessionCols = _db.prepare('PRAGMA table_info(sessions)').all().map(c => c.name);
  if (!sessionCols.includes('reschedule_at')) _db.exec('ALTER TABLE sessions ADD COLUMN reschedule_at TEXT');
  const row = _db.prepare('SELECT COUNT(*) AS n FROM users').get();
  if (row.n === 0) {
    require('./seed').seed(_db);
  }
  return _db;
}

function getDb() {
  if (!_db) throw new Error('Database not initialised');
  return _db;
}

module.exports = { initDb, getDb, DB_PATH };
