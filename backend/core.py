"""Swapify - shared domain helpers: time, auth, credits, notifications, matching."""
import hashlib
import hmac
import os
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone

TOKEN_IDLE_MINUTES = 30          # NFR2: sessions expire after 30 minutes of inactivity
CODE_TTL_MINUTES = 10            # FR1.3
REQUEST_TTL_HOURS = 48           # FR7.2
CANCEL_CUTOFF_HOURS = 12         # FR7.4
NO_SHOW_WINDOW_HOURS = 24        # FR11.2
BADGE_MILESTONES = {1: ("first", "First Session"), 5: ("five", "Rising Mentor"), 10: ("ten", "Master Mentor")}


class ApiError(Exception):
    def __init__(self, status, message, **extra):
        super().__init__(message)
        self.status = status
        self.message = message
        self.extra = extra


def rows(cur):
    """sqlite3 cursor -> list of plain dicts (handy for JSON responses)."""
    return [dict(r) for r in cur.fetchall()]


# ---------------------------------------------------------------- time helpers
def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(dt):
    return dt.replace(microsecond=0).isoformat()


def now_iso():
    return iso(now())


def parse_iso(value):
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "")[:19])
    except ValueError:
        return None


def fmt_human(dt):
    return dt.strftime("%a %d %b, %H:%M") if dt else ""


# ------------------------------------------------------------- password and auth
def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 120_000)
    return f"{salt}${digest.hex()}"


def check_password(password, stored):
    try:
        salt, _ = stored.split("$", 1)
    except ValueError:
        return False
    return hmac.compare_digest(hash_password(password, salt), stored)


def new_token():
    return secrets.token_urlsafe(32)


def create_session_token(conn, user_id):
    token = new_token()
    stamp = now_iso()
    conn.execute(
        "INSERT INTO auth_tokens(token, user_id, created_at, last_seen) VALUES (?,?,?,?)",
        (token, user_id, stamp, stamp),
    )
    return token


def resolve_token(conn, token):
    """Return the user row for a token, enforcing the 30-minute idle timeout."""
    if not token:
        return None
    row = conn.execute("SELECT * FROM auth_tokens WHERE token = ?", (token,)).fetchone()
    if not row:
        return None
    last_seen = parse_iso(row["last_seen"])
    if last_seen and now() - last_seen > timedelta(minutes=TOKEN_IDLE_MINUTES):
        conn.execute("DELETE FROM auth_tokens WHERE token = ?", (token,))
        conn.commit()
        return None
    conn.execute("UPDATE auth_tokens SET last_seen = ? WHERE token = ?", (now_iso(), token))
    conn.commit()
    user = conn.execute("SELECT * FROM users WHERE id = ?", (row["user_id"],)).fetchone()
    return dict(user) if user else None


def require_user(user):
    if not user:
        raise ApiError(401, "Please sign in to continue.")
    return user


def require_role(user, role):
    require_user(user)
    if user["role"] != role:
        raise ApiError(403, "This area is for administrators only.")
    return user


# ------------------------------------------------------------ serialisation
def avatar_color(name):
    palette = ["#6366f1", "#8b5cf6", "#ec4899", "#f97316", "#14b8a6", "#0ea5e9", "#f43f5e", "#22c55e"]
    return palette[sum(ord(c) for c in name) % len(palette)]


def initials(name):
    parts = [p for p in name.replace(".", " ").split() if p]
    return "".join(p[0].upper() for p in parts[:2]) or "?"


def public_user(row):
    if not row:
        return None
    row = dict(row)
    return {
        "id": row["id"],
        "name": row["full_name"],
        "initials": initials(row["full_name"]),
        "email": row.get("email", ""),
        "faculty": row["faculty"],
        "year": row["year"],
        "bio": row["bio"],
        "color": row.get("avatar_color") or avatar_color(row["full_name"]),
        "reputation": round(row.get("reputation") or 0, 2),
        "rating_count": row.get("rating_count") or 0,
        "taught_count": row.get("taught_count") or 0,
        "role": row.get("role"),
        "status": row.get("status"),
    }


def me_user(row):
    data = public_user(row)
    data.update({
        "credits_available": row.get("credits_available", 0),
        "credits_reserved": row.get("credits_reserved", 0),
        "email_notifications": bool(row.get("email_notifications", 1)),
        "email_verified": bool(row.get("email_verified", 0)),
        "created_at": row.get("created_at"),
    })
    return data


# ---------------------------------------------------------------- side effects
def log_activity(conn, user, action, detail=""):
    conn.execute(
        "INSERT INTO activity_log(user_id, actor_name, action, detail, created_at) VALUES (?,?,?,?,?)",
        (user["id"] if user else None, user["full_name"] if user else "system", action, detail, now_iso()),
    )


def notify(conn, user_id, kind, title, body="", link=""):
    conn.execute(
        "INSERT INTO notifications(user_id, type, title, body, link, is_read, created_at) VALUES (?,?,?,?,?,0,?)",
        (user_id, kind, title, body, link, now_iso()),
    )


def queue_email(conn, to_email, subject, body):
    conn.execute(
        "INSERT INTO email_outbox(to_email, subject, body, created_at) VALUES (?,?,?,?)",
        (to_email, subject, body, now_iso()),
    )


# -------------------------------------------------------------------- credits
def _credit_row(conn, user_id):
    row = conn.execute("SELECT credits_available, credits_reserved FROM users WHERE id = ?", (user_id,)).fetchone()
    if not row:
        raise ApiError(404, "Account not found.")
    return row["credits_available"], row["credits_reserved"]


def add_tx(conn, user_id, kind, amount, session_id=None, note=""):
    conn.execute(
        "INSERT INTO credit_tx(user_id, session_id, type, amount, note, created_at) VALUES (?,?,?,?,?,?)",
        (user_id, session_id, kind, amount, note, now_iso()),
    )


def reserve_credits(conn, learner_id, amount, session_id):
    available, reserved = _credit_row(conn, learner_id)
    if available < amount:
        raise ApiError(400, f"Not enough credits. This session costs {amount} and you have {available}.")
    conn.execute(
        "UPDATE users SET credits_available = ?, credits_reserved = ? WHERE id = ?",
        (available - amount, reserved + amount, learner_id),
    )
    add_tx(conn, learner_id, "reserve", -amount, session_id, "Reserved for a booked session")


def refund_credits(conn, learner_id, amount, session_id, note="Reserved credits refunded"):
    available, reserved = _credit_row(conn, learner_id)
    conn.execute(
        "UPDATE users SET credits_available = ?, credits_reserved = ? WHERE id = ?",
        (available + amount, max(0, reserved - amount), learner_id),
    )
    add_tx(conn, learner_id, "refund", amount, session_id, note)


def transfer_credits(conn, learner_id, teacher_id, amount, session_id):
    _, learner_reserved = _credit_row(conn, learner_id)
    teacher_available, _ = _credit_row(conn, teacher_id)
    conn.execute("UPDATE users SET credits_reserved = ? WHERE id = ?", (max(0, learner_reserved - amount), learner_id))
    conn.execute("UPDATE users SET credits_available = ? WHERE id = ?", (teacher_available + amount, teacher_id))
    add_tx(conn, teacher_id, "earn", amount, session_id, "Earned from a completed session")


def grant_starting_credits(conn, user_id, amount, note="Welcome credits"):
    available, _ = _credit_row(conn, user_id)
    conn.execute("UPDATE users SET credits_available = ? WHERE id = ?", (available + amount, user_id))
    add_tx(conn, user_id, "grant", amount, None, note)


def adjust_credits(conn, user_id, delta, note):
    available, _ = _credit_row(conn, user_id)
    if available + delta < 0:
        raise ApiError(400, "Adjustment would make the balance negative.")
    conn.execute("UPDATE users SET credits_available = ? WHERE id = ?", (available + delta, user_id))
    add_tx(conn, user_id, "adjust", delta, None, note)


# ------------------------------------------------------- reputation and badges
def recalc_reputation(conn, user_id):
    row = conn.execute(
        "SELECT COUNT(*) AS n, AVG(stars) AS avg FROM ratings WHERE ratee_id = ?", (user_id,)
    ).fetchone()
    count = row["n"] or 0
    avg = round(row["avg"] or 0, 2)
    conn.execute("UPDATE users SET reputation = ?, rating_count = ? WHERE id = ?", (avg, count, user_id))
    return avg, count


def evaluate_badges(conn, teacher_id):
    row = conn.execute(
        "SELECT COUNT(*) AS n FROM sessions WHERE teacher_id = ? AND status = 'completed'", (teacher_id,)
    ).fetchone()
    completed = row["n"] or 0
    awarded = []
    for milestone, (kind, name) in BADGE_MILESTONES.items():
        if completed >= milestone:
            cur = conn.execute(
                "INSERT OR IGNORE INTO badges(user_id, kind, name, awarded_at) VALUES (?,?,?,?)",
                (teacher_id, kind, name, now_iso()),
            )
            if cur.rowcount:
                awarded.append(name)
                notify(conn, teacher_id, "badge", f"New badge: {name}",
                       f"You have completed {completed} teaching sessions. Keep going!", "#/profile/me")
    return awarded


# ------------------------------------------------------------ session lifecycle
def expire_stale_requests(conn):
    """FR7.2 - a request with no teacher answer after 48h expires."""
    cutoff = now() - timedelta(hours=REQUEST_TTL_HOURS)
    stale = conn.execute("SELECT * FROM sessions WHERE status = 'requested'").fetchall()
    for s in stale:
        created = parse_iso(s["created_at"])
        if created and created < cutoff:
            conn.execute("UPDATE sessions SET status = 'expired' WHERE id = ?", (s["id"],))
            notify(conn, s["learner_id"], "session", "Request expired",
                   "The teacher did not answer in 48 hours. No credits were taken.", f"#/sessions/{s['id']}")
            notify(conn, s["teacher_id"], "session", "Request expired",
                   "A session request expired without an answer.", f"#/sessions/{s['id']}")


def session_label(s):
    return f"{s.get('skill_title', 'Session')} with {s.get('teacher_name') or s.get('learner_name')}"


def participant(conn, session_row, user_id):
    if not session_row:
        raise ApiError(404, "Session not found.")
    if user_id not in (session_row["learner_id"], session_row["teacher_id"]):
        raise ApiError(403, "You are not part of this session.")
    return session_row


def can_message(conn, user_a, user_b):
    row = conn.execute(
        "SELECT 1 FROM sessions WHERE ((learner_id = ? AND teacher_id = ?) OR (learner_id = ? AND teacher_id = ?)) "
        "AND status IN ('requested','accepted','completed') LIMIT 1",
        (user_a, user_b, user_b, user_a),
    ).fetchone()
    return bool(row)


def next_free_slot(conn, teacher_id):
    """Next upcoming availability slot for a teacher (used by favorites / profiles)."""
    rows = conn.execute(
        "SELECT a.weekday, a.start_time, a.duration FROM availability a "
        "JOIN skills s ON s.id = a.skill_id WHERE s.teacher_id = ? AND s.active = 1",
        (teacher_id,),
    ).fetchall()
    if not rows:
        return None
    current = now()
    best = None
    for offset in range(0, 8):
        day = current + timedelta(days=offset)
        for r in rows:
            if r["weekday"] != day.weekday():
                continue
            hh, mm = [int(x) for x in r["start_time"].split(":")]
            candidate = day.replace(hour=hh, minute=mm, second=0, microsecond=0)
            if candidate <= current:
                continue
            taken = conn.execute(
                "SELECT 1 FROM sessions WHERE teacher_id = ? AND starts_at = ? "
                "AND status IN ('requested','accepted') LIMIT 1",
                (teacher_id, iso(candidate)),
            ).fetchone()
            if taken:
                continue
            if best is None or candidate < best:
                best = candidate
    return iso(best) if best else None


def earned_credits(conn, user_id):
    row = conn.execute(
        "SELECT COALESCE(SUM(amount),0) AS total FROM credit_tx WHERE user_id = ? AND type = 'earn'", (user_id,)
    ).fetchone()
    return row["total"] or 0


def spent_credits(conn, user_id):
    row = conn.execute(
        "SELECT COALESCE(SUM(-amount),0) AS total FROM credit_tx WHERE user_id = ? AND type = 'reserve'", (user_id,)
    ).fetchone()
    return row["total"] or 0


def set_setting(conn, key, value):
    conn.execute(
        "INSERT INTO settings(key, value) VALUES (?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, str(value)),
    )


def conn_domain(conn):
    row = conn.execute("SELECT value FROM settings WHERE key = 'email_domain'").fetchone()
    return row["value"] if row else "aiu.edu.eg"


def conn_policy(conn):
    get = lambda k: int(conn.execute("SELECT value FROM settings WHERE key = ?", (k,)).fetchone()["value"])
    try:
        return {
            "starting_credits": get("starting_credits"),
            "min_credit_cost": get("min_credit_cost"),
            "max_credit_cost": get("max_credit_cost"),
        }
    except Exception:
        return {"starting_credits": 3, "min_credit_cost": 1, "max_credit_cost": 10}


def db_health():
    try:
        conn = sqlite3.connect(os.environ.get("SWAPIFY_DB", os.path.join(os.path.dirname(__file__), "swapify.db")))
        conn.execute("SELECT 1")
        conn.close()
        return True
    except Exception:
        return False
