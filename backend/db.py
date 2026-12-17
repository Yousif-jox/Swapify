"""
Swapify - database layer (SQLite).

One file owns the schema. Every request opens its own short-lived connection,
which keeps the threaded HTTP server safe without a connection pool.
"""
import os
import sqlite3

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("SWAPIFY_DB", os.path.join(BASE_DIR, "swapify.db"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    email              TEXT NOT NULL UNIQUE,
    password_hash      TEXT NOT NULL,
    full_name          TEXT NOT NULL,
    faculty            TEXT DEFAULT '',
    year               TEXT DEFAULT '',
    bio                TEXT DEFAULT '',
    avatar_color       TEXT DEFAULT '#6366f1',
    role               TEXT NOT NULL DEFAULT 'student',      -- student | admin
    status             TEXT NOT NULL DEFAULT 'pending_email',-- pending_email | pending_approval | active | rejected | suspended
    email_verified     INTEGER NOT NULL DEFAULT 0,
    rejection_reason   TEXT DEFAULT '',
    credits_available  INTEGER NOT NULL DEFAULT 0,
    credits_reserved   INTEGER NOT NULL DEFAULT 0,
    reputation         REAL NOT NULL DEFAULT 0,
    rating_count       INTEGER NOT NULL DEFAULT 0,
    taught_count       INTEGER NOT NULL DEFAULT 0,
    email_notifications INTEGER NOT NULL DEFAULT 1,
    failed_attempts    INTEGER NOT NULL DEFAULT 0,
    locked_until       TEXT,
    created_at         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_tokens (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    last_seen  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS verification_codes (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    email      TEXT NOT NULL,
    code       TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reset_tokens (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    used       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS email_outbox (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    to_email   TEXT NOT NULL,
    subject    TEXT NOT NULL,
    body       TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    name   TEXT NOT NULL UNIQUE,
    icon   TEXT NOT NULL DEFAULT 'sparkles',
    active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS skills (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    category_id INTEGER NOT NULL REFERENCES categories(id),
    level       TEXT NOT NULL DEFAULT 'Beginner',
    description TEXT NOT NULL DEFAULT '',
    credit_cost INTEGER NOT NULL DEFAULT 2,
    active      INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS availability (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id    INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    weekday     INTEGER NOT NULL,          -- 0 = Monday ... 6 = Sunday
    start_time  TEXT NOT NULL,             -- 'HH:MM' 24h
    duration    INTEGER NOT NULL DEFAULT 60 -- minutes
);

CREATE TABLE IF NOT EXISTS interests (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    learner_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    category_id INTEGER REFERENCES categories(id),
    created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    skill_id         INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    learner_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    teacher_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    starts_at        TEXT NOT NULL,
    duration         INTEGER NOT NULL DEFAULT 60,
    topic            TEXT NOT NULL DEFAULT '',
    meeting_link     TEXT NOT NULL DEFAULT '',
    location         TEXT NOT NULL DEFAULT '',
    status           TEXT NOT NULL DEFAULT 'requested', -- requested | accepted | declined | cancelled | completed | expired | no_show
    credit_cost      INTEGER NOT NULL DEFAULT 0,
    request_note     TEXT DEFAULT '',
    cancel_reason    TEXT DEFAULT '',
    cancelled_by     INTEGER,
    learner_confirmed INTEGER NOT NULL DEFAULT 0,
    teacher_confirmed INTEGER NOT NULL DEFAULT 0,
    rated            INTEGER NOT NULL DEFAULT 0,
    no_show_reported  INTEGER NOT NULL DEFAULT 0,
    created_at       TEXT NOT NULL,
    responded_at     TEXT
);

CREATE TABLE IF NOT EXISTS credit_tx (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
    type       TEXT NOT NULL,        -- grant | reserve | refund | earn | adjust
    amount     INTEGER NOT NULL,     -- signed, relative to the available balance
    note       TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ratings (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL UNIQUE REFERENCES sessions(id) ON DELETE CASCADE,
    rater_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ratee_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    stars      INTEGER NOT NULL,
    review     TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type       TEXT NOT NULL,
    title      TEXT NOT NULL,
    body       TEXT NOT NULL DEFAULT '',
    link       TEXT NOT NULL DEFAULT '',
    is_read    INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id   INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    sender_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body         TEXT NOT NULL,
    is_read      INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS blocks (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    UNIQUE (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS favorites (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    UNIQUE (learner_id, teacher_id)
);

CREATE TABLE IF NOT EXISTS reports (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type    TEXT NOT NULL,               -- user | session
    target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    session_id     INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
    reason         TEXT NOT NULL,
    details        TEXT NOT NULL DEFAULT '',
    status         TEXT NOT NULL DEFAULT 'open', -- open | resolved | dismissed
    resolution     TEXT NOT NULL DEFAULT '',
    credit_delta   INTEGER NOT NULL DEFAULT 0,
    created_at     TEXT NOT NULL,
    resolved_at    TEXT,
    resolved_by    INTEGER
);

CREATE TABLE IF NOT EXISTS badges (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL,        -- first | five | ten
    name       TEXT NOT NULL,
    awarded_at TEXT NOT NULL,
    UNIQUE (user_id, kind)
);

CREATE TABLE IF NOT EXISTS dismissed_matches (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    learner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    UNIQUE (learner_id, teacher_id)
);

CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER,
    actor_name TEXT NOT NULL DEFAULT 'system',
    action     TEXT NOT NULL,
    detail     TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_skills_teacher ON skills(teacher_id);
CREATE INDEX IF NOT EXISTS idx_sessions_teacher ON sessions(teacher_id);
CREATE INDEX IF NOT EXISTS idx_sessions_learner ON sessions(learner_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id);
CREATE INDEX IF NOT EXISTS idx_tx_user ON credit_tx(user_id);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(created_at);
"""

DEFAULT_SETTINGS = {
    "starting_credits": "3",
    "min_credit_cost": "1",
    "max_credit_cost": "10",
    "email_domain": "aiu.edu.eg",
    "site_name": "Swapify",
}


def connect():
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    conn = connect()
    try:
        conn.executescript(SCHEMA)
        for key, value in DEFAULT_SETTINGS.items():
            conn.execute("INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)", (key, value))
        conn.commit()
    finally:
        conn.close()


def get_setting(conn, key, default=None):
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else (DEFAULT_SETTINGS.get(key, default))


def set_setting(conn, key, value):
    conn.execute(
        "INSERT INTO settings(key, value) VALUES (?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, str(value)),
    )


def rows(cur):
    return [dict(r) for r in cur.fetchall()]
