"""Swapify - authentication, profile and account settings routes (FR1, FR2, FR19)."""
import re
import secrets
from datetime import timedelta

import core
from core import ApiError

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[a-z]{2,}$", re.I)


def _clean(value, limit=200):
    return (value or "").strip()[:limit]


def _password_ok(password):
    if len(password or "") < 8:
        raise ApiError(400, "Password must be at least 8 characters.")
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        raise ApiError(400, "Password must contain letters and numbers.")


def _issue_code(conn, email, user_name="student"):
    code = f"{secrets.randbelow(900000) + 100000}"
    expires = core.iso(core.now() + timedelta(minutes=core.CODE_TTL_MINUTES))
    conn.execute(
        "INSERT INTO verification_codes(email, code, expires_at, consumed, created_at) VALUES (?,?,?,0,?)",
        (email, code, expires, core.now_iso()),
    )
    core.queue_email(
        conn, email, "Your Swapify verification code",
        f"Hi {user_name},\n\nYour Swapify verification code is {code}. "
        f"It expires in {core.CODE_TTL_MINUTES} minutes.\n\n- Swapify, AIU",
    )
    return code


def register(ctx):
    """FR1.1 / FR1.2 / FR1.3 - university email only, 6-digit code, 10 minute TTL."""
    data = ctx.body
    email = _clean(data.get("email")).lower()
    password = data.get("password") or ""
    name = _clean(data.get("full_name"), 80)

    if not EMAIL_RE.match(email):
        raise ApiError(400, "Enter a valid email address.")
    domain = core.conn_domain(ctx.conn)
    if not email.endswith("@" + domain):
        raise ApiError(400, f"Only @{domain} university emails can register.")
    if len(name) < 3:
        raise ApiError(400, "Please enter your full name.")
    _password_ok(password)

    existing = ctx.conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if existing:
        if existing["status"] == "pending_email":
            # resuming an unfinished registration: refresh the details and re-issue the code
            ctx.conn.execute(
                "UPDATE users SET password_hash = ?, full_name = ?, avatar_color = ? WHERE id = ?",
                (core.hash_password(password), name, core.avatar_color(name), existing["id"]),
            )
            code = _issue_code(ctx.conn, email, name)
            ctx.conn.commit()
            return 201, {"status": "pending_email", "email": email, "demo_code": code,
                         "message": "A new verification code was sent."}
        raise ApiError(409, "This university email is already registered. Try signing in.")

    ctx.conn.execute(
        "INSERT INTO users(email, password_hash, full_name, role, status, email_verified, "
        "credits_available, credits_reserved, avatar_color, created_at) VALUES (?,?,?,?,?,0,0,0,?,?)",
        (email, core.hash_password(password), name, "student", "pending_email",
         core.avatar_color(name), core.now_iso()),
    )
    code = _issue_code(ctx.conn, email, name)
    core.log_activity(ctx.conn, None, "register", f"New registration: {email}")
    ctx.conn.commit()
    return 201, {"status": "pending_email", "email": email, "demo_code": code,
                 "message": f"Verification code sent to {email}."}


def verify_email(ctx):
    """FR1.3 - confirm the 6-digit code."""
    email = _clean(ctx.body.get("email")).lower()
    code = _clean(ctx.body.get("code"), 10)
    user = ctx.conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not user:
        raise ApiError(404, "No registration found for this email.")
    if user["status"] != "pending_email":
        raise ApiError(400, "This email is already verified.")

    row = ctx.conn.execute(
        "SELECT * FROM verification_codes WHERE email = ? AND consumed = 0 ORDER BY id DESC LIMIT 1", (email,)
    ).fetchone()
    if not row:
        raise ApiError(400, "No active code. Please request a new one.")
    if core.parse_iso(row["expires_at"]) < core.now():
        raise ApiError(400, "This code has expired. Request a new code.")
    if row["code"] != code:
        raise ApiError(400, "That code is incorrect. Check the email and try again.")

    ctx.conn.execute("UPDATE verification_codes SET consumed = 1 WHERE id = ?", (row["id"],))
    ctx.conn.execute("UPDATE users SET email_verified = 1, status = 'pending_approval' WHERE id = ?", (user["id"],))
    for admin in ctx.conn.execute("SELECT id FROM users WHERE role = 'admin'").fetchall():
        core.notify(ctx.conn, admin["id"], "admin", "New account awaiting verification",
                    f"{user['full_name']} ({email}) verified their email and needs approval.", "#/admin/accounts")
    core.log_activity(ctx.conn, dict(user), "email_verified", email)
    ctx.conn.commit()
    return 200, {"status": "pending_approval",
                 "message": "Email verified. An administrator will approve your account shortly."}


def resend_code(ctx):
    email = _clean(ctx.body.get("email")).lower()
    user = ctx.conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not user or user["status"] != "pending_email":
        raise ApiError(400, "No pending registration for this email.")
    code = _issue_code(ctx.conn, email, user["full_name"])
    ctx.conn.commit()
    return 200, {"demo_code": code, "message": "A new code was sent."}


def login(ctx):
    """FR1.4 / FR1.6 - login with 15 minute lockout after 5 failed attempts."""
    email = _clean(ctx.body.get("email")).lower()
    password = ctx.body.get("password") or ""
    user = ctx.conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not user:
        raise ApiError(401, "Email or password is incorrect.")

    status = user["status"]
    if status == "pending_email":
        raise ApiError(403, "Verify your university email first.", code="unverified")
    if status == "pending_approval":
        raise ApiError(403, "Your account is waiting for admin approval.", code="pending_approval")
    if status == "rejected":
        reason = user["rejection_reason"] or "Verification could not be confirmed."
        raise ApiError(403, f"Your account was rejected: {reason}", code="rejected")
    if status == "suspended":
        raise ApiError(403, "This account is suspended. Contact the admin office.", code="suspended")

    locked_until = core.parse_iso(user["locked_until"])
    if locked_until and locked_until > core.now():
        minutes = max(1, int((locked_until - core.now()).total_seconds() // 60) + 1)
        raise ApiError(423, f"Too many failed attempts. Try again in {minutes} minute(s).", code="locked")

    if not core.check_password(password, user["password_hash"]):
        attempts = (user["failed_attempts"] or 0) + 1
        lock = core.iso(core.now() + timedelta(minutes=15)) if attempts >= 5 else None
        ctx.conn.execute(
            "UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?", (attempts, lock, user["id"])
        )
        ctx.conn.commit()
        if lock:
            core.log_activity(ctx.conn, dict(user), "login_blocked", "5 failed attempts")
            ctx.conn.commit()
            raise ApiError(423, "Too many failed attempts. Your account is locked for 15 minutes.", code="locked")
        left = 5 - attempts
        raise ApiError(401, f"Email or password is incorrect. {left} attempt(s) left.", code="bad_credentials")

    ctx.conn.execute("UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?", (user["id"],))
    token = core.create_session_token(ctx.conn, user["id"])
    core.log_activity(ctx.conn, dict(user), "login", f"{user['role']} signed in")
    ctx.conn.commit()
    fresh = ctx.conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    return 200, {"user": core.me_user(dict(fresh))}, {"Set-Cookie": ctx.cookie("sid", token)}


def logout(ctx):
    if ctx.token:
        ctx.conn.execute("DELETE FROM auth_tokens WHERE token = ?", (ctx.token,))
        ctx.conn.commit()
    return 200, {"ok": True}, {"Set-Cookie": ctx.cookie("sid", "", max_age=0)}


def me(ctx):
    user = core.require_user(ctx.user)
    conn = ctx.conn
    unread = conn.execute(
        "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0", (user["id"],)
    ).fetchone()["n"]
    msg_unread = conn.execute(
        "SELECT COUNT(*) AS n FROM messages WHERE recipient_id = ? AND is_read = 0", (user["id"],)
    ).fetchone()["n"]
    badges = core.rows(conn.execute("SELECT * FROM badges WHERE user_id = ? ORDER BY awarded_at", (user["id"],)))
    data = core.me_user(user)
    data.update({"unread_notifications": unread, "unread_messages": msg_unread, "badges": badges})
    return 200, {"user": data}


def update_profile(ctx):
    """FR2.2 - edit profile fields."""
    user = core.require_user(ctx.user)
    body = ctx.body
    name = _clean(body.get("full_name", user["full_name"]), 80)
    if len(name) < 3:
        raise ApiError(400, "Please enter your full name.")
    ctx.conn.execute(
        "UPDATE users SET full_name = ?, faculty = ?, year = ?, bio = ?, avatar_color = ? WHERE id = ?",
        (name, _clean(body.get("faculty", user["faculty"]), 80), _clean(body.get("year", user["year"]), 20),
         _clean(body.get("bio", user["bio"]), 400), core.avatar_color(name), user["id"]),
    )
    core.log_activity(ctx.conn, user, "profile_update", "Profile details updated")
    ctx.conn.commit()
    fresh = ctx.conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    return 200, {"user": core.me_user(dict(fresh)), "message": "Profile saved."}


def update_settings(ctx):
    """FR19.2 - email notification toggle."""
    user = core.require_user(ctx.user)
    if "email_notifications" in ctx.body:
        value = 1 if ctx.body["email_notifications"] else 0
        ctx.conn.execute("UPDATE users SET email_notifications = ? WHERE id = ?", (value, user["id"]))
        core.log_activity(ctx.conn, user, "settings_update", f"Email notifications {'on' if value else 'off'}")
    ctx.conn.commit()
    return 200, {"message": "Settings saved."}


def change_password(ctx):
    """FR19.1 - change password after entering the current one."""
    user = core.require_user(ctx.user)
    current = ctx.body.get("current_password") or ""
    new = ctx.body.get("new_password") or ""
    if not core.check_password(current, user["password_hash"]):
        raise ApiError(400, "Your current password is incorrect.")
    _password_ok(new)
    ctx.conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (core.hash_password(new), user["id"]))
    core.log_activity(ctx.conn, user, "password_change", "Password changed")
    ctx.conn.commit()
    return 200, {"message": "Password updated."}


def delete_account(ctx):
    """FR19.3 - delete account only when no pending sessions exist."""
    user = core.require_user(ctx.user)
    pending = ctx.conn.execute(
        "SELECT COUNT(*) AS n FROM sessions WHERE (learner_id = ? OR teacher_id = ?) AND status IN ('requested','accepted')",
        (user["id"], user["id"]),
    ).fetchone()["n"]
    if pending:
        raise ApiError(400, "You have pending or booked sessions. Finish or cancel them first.")
    ctx.conn.execute("DELETE FROM users WHERE id = ?", (user["id"],))
    core.log_activity(ctx.conn, user, "account_delete", user["email"])
    ctx.conn.commit()
    return 200, {"ok": True, "message": "Your account was deleted."}, {"Set-Cookie": ctx.cookie("sid", "", max_age=0)}


def forgot_password(ctx):
    """FR1.5 - emailed reset link."""
    email = _clean(ctx.body.get("email")).lower()
    user = ctx.conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not user:
        return 200, {"message": "If that email is registered, a reset link is on its way."}
    token = secrets.token_urlsafe(24)
    ctx.conn.execute(
        "INSERT INTO reset_tokens(token, user_id, expires_at, used) VALUES (?,?,?,0)",
        (token, user["id"], core.iso(core.now() + timedelta(minutes=30))),
    )
    core.queue_email(ctx.conn, email, "Reset your Swapify password",
                     f"Open this link to choose a new password: /#/reset?token={token} (valid 30 minutes)")
    core.log_activity(ctx.conn, dict(user), "password_reset_request", email)
    ctx.conn.commit()
    return 200, {"demo_token": token, "message": "Reset link sent. Check your inbox."}


def reset_password(ctx):
    token = _clean(ctx.body.get("token"), 200)
    new = ctx.body.get("password") or ""
    row = ctx.conn.execute("SELECT * FROM reset_tokens WHERE token = ? AND used = 0", (token,)).fetchone()
    if not row or core.parse_iso(row["expires_at"]) < core.now():
        raise ApiError(400, "This reset link is invalid or expired.")
    _password_ok(new)
    ctx.conn.execute("UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?",
                     (core.hash_password(new), row["user_id"]))
    ctx.conn.execute("UPDATE reset_tokens SET used = 1 WHERE token = ?", (token,))
    ctx.conn.execute("DELETE FROM auth_tokens WHERE user_id = ?", (row["user_id"],))
    core.log_activity(ctx.conn, {"id": row["user_id"], "full_name": "user"}, "password_reset", "Password reset by link")
    ctx.conn.commit()
    return 200, {"message": "Password updated. You can sign in now."}


def session_state(ctx):
    """Non-erroring session probe used by the SPA on boot."""
    if not ctx.user:
        return 200, {"user": None}
    return me(ctx)


ROUTES = [
    ("GET", "/api/session", session_state),
    ("POST", "/api/auth/register", register),
    ("POST", "/api/auth/verify", verify_email),
    ("POST", "/api/auth/resend", resend_code),
    ("POST", "/api/auth/login", login),
    ("POST", "/api/auth/logout", logout),
    ("POST", "/api/auth/forgot", forgot_password),
    ("POST", "/api/auth/reset", reset_password),
    ("GET", "/api/me", me),
    ("PATCH", "/api/me/profile", update_profile),
    ("PATCH", "/api/me/settings", update_settings),
    ("POST", "/api/me/password", change_password),
    ("DELETE", "/api/me", delete_account),
]
