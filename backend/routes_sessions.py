"""Swapify - session lifecycle, credits, notifications, messaging, favorites, ratings,
reports and badges (FR7-FR12, FR15-FR18, FR20, FR24)."""
from datetime import timedelta

import core
from core import ApiError


def _clean(value, limit=500):
    return (value or "").strip()[:limit]


# ------------------------------------------------------------------ projections
def session_view(conn, s, viewer_id):
    skill = conn.execute("SELECT * FROM skills WHERE id = ?", (s["skill_id"],)).fetchone()
    cat = conn.execute("SELECT name FROM categories WHERE id = ?", (skill["category_id"],)).fetchone() if skill else None
    learner = conn.execute("SELECT * FROM users WHERE id = ?", (s["learner_id"],)).fetchone()
    teacher = conn.execute("SELECT * FROM users WHERE id = ?", (s["teacher_id"],)).fetchone()
    unread = conn.execute(
        "SELECT COUNT(*) AS n FROM messages WHERE session_id = ? AND recipient_id = ? AND is_read = 0",
        (s["id"], viewer_id),
    ).fetchone()["n"]
    return {
        "id": s["id"],
        "skill_id": s["skill_id"],
        "skill_title": skill["title"] if skill else "Skill",
        "category": cat["name"] if cat else "",
        "status": s["status"],
        "starts_at": s["starts_at"],
        "duration": s["duration"],
        "topic": s["topic"],
        "meeting_link": s["meeting_link"],
        "location": s["location"],
        "credit_cost": s["credit_cost"],
        "request_note": s["request_note"],
        "cancel_reason": s["cancel_reason"],
        "rated": bool(s["rated"]),
        "no_show_reported": bool(s["no_show_reported"]),
        "created_at": s["created_at"],
        "learner_confirmed": bool(s["learner_confirmed"]),
        "teacher_confirmed": bool(s["teacher_confirmed"]),
        "role": "teacher" if viewer_id == s["teacher_id"] else "learner",
        "learner": core.public_user(dict(learner)),
        "teacher": core.public_user(dict(teacher)),
        "unread_messages": unread,
        "can_cancel": s["status"] in ("requested", "accepted") and _hours_to(s["starts_at"]) >= core.CANCEL_CUTOFF_HOURS,
        "can_complete": s["status"] == "accepted" and core.parse_iso(s["starts_at"]) + timedelta(minutes=s["duration"]) <= core.now(),
        "can_report_no_show": s["status"] == "accepted" and not s["no_show_reported"]
                                and core.parse_iso(s["starts_at"]) <= core.now(),
    }


def _hours_to(starts_at):
    start = core.parse_iso(starts_at)
    return (start - core.now()).total_seconds() / 3600 if start else 0


# --------------------------------------------------------------------- booking
def create_session(ctx):
    """FR7.1 / FR7.3 / FR9.4 / FR20.3 - request a slot, no double booking, credit check."""
    user = core.require_user(ctx.user)
    body = ctx.body
    try:
        skill_id = int(body.get("skill_id"))
    except (TypeError, ValueError):
        raise ApiError(400, "Choose a skill to book.")
    skill = ctx.conn.execute("SELECT * FROM skills WHERE id = ? AND active = 1", (skill_id,)).fetchone()
    if not skill:
        raise ApiError(404, "This skill is no longer available.")
    if skill["teacher_id"] == user["id"]:
        raise ApiError(400, "You cannot book your own skill.")

    starts_at = _clean(body.get("starts_at"), 30)
    slot = None
    import routes_skills
    slots = routes_skills._upcoming_slots(ctx.conn, skill["id"], skill["teacher_id"], limit=200)
    for s in slots:
        if s["starts_at"] == starts_at:
            slot = s
            break
    if not slot:
        raise ApiError(400, "That time is no longer free. Pick another slot.")

    clash = ctx.conn.execute(
        "SELECT 1 FROM sessions WHERE teacher_id = ? AND starts_at = ? AND status IN ('requested','accepted')",
        (skill["teacher_id"], starts_at),
    ).fetchone()
    if clash:
        raise ApiError(409, "That slot was just booked by another student.")

    if user["credits_available"] < skill["credit_cost"]:
        raise ApiError(400, f"You need {skill['credit_cost']} credits for this session and you have "
                            f"{user['credits_available']}. Teach a skill to earn more.")

    cur = ctx.conn.execute(
        "INSERT INTO sessions(skill_id, learner_id, teacher_id, starts_at, duration, topic, status, credit_cost, "
        "request_note, created_at) VALUES (?,?,?,?,?,?,'requested',?,?,?)",
        (skill["id"], user["id"], skill["teacher_id"], starts_at, slot["duration"],
         _clean(body.get("topic"), 300), skill["credit_cost"], _clean(body.get("note"), 300), core.now_iso()),
    )
    sid = cur.lastrowid
    core.notify(ctx.conn, skill["teacher_id"], "request", "New session request",
                f"{user['full_name']} wants to learn {skill['title']} at {core.fmt_human(core.parse_iso(starts_at))}.",
                f"#/sessions/{sid}")
    core.log_activity(ctx.conn, user, "session_requested", f"{skill['title']} at {starts_at}")
    ctx.conn.commit()
    return 201, {"id": sid, "message": "Request sent. Your credits are only held once the teacher accepts."}


def list_sessions(ctx):
    user = core.require_user(ctx.user)
    core.expire_stale_requests(ctx.conn)
    ctx.conn.commit()
    scope = ctx.query.get("scope", "all")
    rows = core.rows(ctx.conn.execute(
        "SELECT * FROM sessions WHERE learner_id = ? OR teacher_id = ? ORDER BY starts_at DESC",
        (user["id"], user["id"]),
    ))
    views = [session_view(ctx.conn, r, user["id"]) for r in rows]
    now_iso = core.now_iso()
    upcoming = [v for v in views if v["starts_at"] >= now_iso[:13] and v["status"] in ("requested", "accepted")]
    past = [v for v in views if v not in upcoming]
    if scope == "upcoming":
        data = {"sessions": list(reversed(upcoming))}
    elif scope == "past":
        data = {"sessions": [v for v in views if v["status"] not in ("requested", "accepted")]}
    else:
        data = {"sessions": views}
    data["counts"] = {
        "upcoming": len(upcoming),
        "pending_requests": len([v for v in views if v["status"] == "requested" and v["role"] == "teacher"]),
        "awaiting_rating": len([v for v in views if v["status"] == "completed" and not v["rated"] and v["role"] == "learner"]),
    }
    return 200, data


def session_detail(ctx):
    user = core.require_user(ctx.user)
    core.expire_stale_requests(ctx.conn)
    ctx.conn.commit()
    s = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (ctx.params["id"],)).fetchone()
    s = core.participant(ctx.conn, s, user["id"])
    view = session_view(ctx.conn, s, user["id"])
    messages = core.rows(ctx.conn.execute(
        "SELECT m.*, u.full_name, u.avatar_color FROM messages m JOIN users u ON u.id = m.sender_id "
        "WHERE m.session_id = ? ORDER BY m.created_at", (s["id"],)
    ))
    ctx.conn.execute(
        "UPDATE messages SET is_read = 1 WHERE session_id = ? AND recipient_id = ?", (s["id"], user["id"])
    )
    ctx.conn.commit()
    view["messages"] = [{
        "id": m["id"], "body": m["body"], "mine": m["sender_id"] == user["id"], "author": m["full_name"],
        "initials": core.initials(m["full_name"]), "color": m["avatar_color"], "created_at": m["created_at"],
    } for m in messages]
    rating = ctx.conn.execute("SELECT * FROM ratings WHERE session_id = ?", (s["id"],)).fetchone()
    view["rating"] = dict(rating) if rating else None
    return 200, {"session": view}


def accept(ctx):
    """FR7.2 / FR9.2 - accepting reserves the learner's credits."""
    user = core.require_user(ctx.user)
    s = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (ctx.params["id"],)).fetchone()
    s = core.participant(ctx.conn, s, user["id"])
    if s["teacher_id"] != user["id"]:
        raise ApiError(403, "Only the teacher can accept this request.")
    if s["status"] != "requested":
        raise ApiError(400, "This request is no longer open.")

    learner = ctx.conn.execute("SELECT * FROM users WHERE id = ?", (s["learner_id"],)).fetchone()
    if learner["credits_available"] < s["credit_cost"]:
        ctx.conn.execute("UPDATE sessions SET status = 'declined', responded_at = ? WHERE id = ?",
                         (core.now_iso(), s["id"]))
        core.notify(ctx.conn, s["learner_id"], "session", "Request declined",
                    "The teacher could not accept because your credit balance was too low.", f"#/sessions/{s['id']}")
        core.log_activity(ctx.conn, user, "session_declined_nofunds", f"session #{s['id']}")
        ctx.conn.commit()
        raise ApiError(400, "The learner no longer has enough credits, so the request was closed.")

    core.reserve_credits(ctx.conn, s["learner_id"], s["credit_cost"], s["id"])
    ctx.conn.execute("UPDATE sessions SET status = 'accepted', responded_at = ? WHERE id = ?",
                     (core.now_iso(), s["id"]))
    core.notify(ctx.conn, s["learner_id"], "session", "Session confirmed",
                f"{user['full_name']} accepted your request. {s['credit_cost']} credits are now reserved.",
                f"#/sessions/{s['id']}")
    core.log_activity(ctx.conn, user, "session_accepted", f"session #{s['id']}")
    ctx.conn.commit()
    return 200, {"message": "Session accepted. Credits reserved from the learner."}


def decline(ctx):
    user = core.require_user(ctx.user)
    s = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (ctx.params["id"],)).fetchone()
    s = core.participant(ctx.conn, s, user["id"])
    if s["teacher_id"] != user["id"]:
        raise ApiError(403, "Only the teacher can decline this request.")
    if s["status"] != "requested":
        raise ApiError(400, "This request is no longer open.")
    reason = _clean(ctx.body.get("reason"), 200) or "The teacher is unavailable at that time."
    ctx.conn.execute("UPDATE sessions SET status = 'declined', cancel_reason = ?, responded_at = ? WHERE id = ?",
                     (reason, core.now_iso(), s["id"]))
    core.notify(ctx.conn, s["learner_id"], "session", "Request declined", reason, f"#/sessions/{s['id']}")
    core.log_activity(ctx.conn, user, "session_declined", f"session #{s['id']}")
    ctx.conn.commit()
    return 200, {"message": "Request declined. The learner was notified."}


def cancel(ctx):
    """FR7.4 / FR10.3 - cancel >= 12h before start and refund reserved credits."""
    user = core.require_user(ctx.user)
    s = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (ctx.params["id"],)).fetchone()
    s = core.participant(ctx.conn, s, user["id"])
    if s["status"] not in ("requested", "accepted"):
        raise ApiError(400, "This session can no longer be cancelled.")
    if _hours_to(s["starts_at"]) < core.CANCEL_CUTOFF_HOURS:
        raise ApiError(400, f"Sessions can only be cancelled at least {core.CANCEL_CUTOFF_HOURS} hours before they start.")
    if s["status"] == "accepted":
        core.refund_credits(ctx.conn, s["learner_id"], s["credit_cost"], s["id"], "Session cancelled - credits released")
    ctx.conn.execute(
        "UPDATE sessions SET status = 'cancelled', cancelled_by = ?, cancel_reason = ? WHERE id = ?",
        (user["id"], _clean(ctx.body.get("reason"), 200) or "Cancelled by participant", s["id"]),
    )
    other = s["teacher_id"] if user["id"] == s["learner_id"] else s["learner_id"]
    core.notify(ctx.conn, other, "session", "Session cancelled",
                f"{user['full_name']} cancelled the session on {core.fmt_human(core.parse_iso(s['starts_at']))}.",
                f"#/sessions/{s['id']}")
    core.log_activity(ctx.conn, user, "session_cancelled", f"session #{s['id']}")
    ctx.conn.commit()
    return 200, {"message": "Session cancelled and any reserved credits were released."}


def confirm_completion(ctx):
    """FR11.1 / FR9.3 - both sides confirm, then credits move to the teacher."""
    user = core.require_user(ctx.user)
    s = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (ctx.params["id"],)).fetchone()
    s = core.participant(ctx.conn, s, user["id"])
    if s["status"] != "accepted":
        raise ApiError(400, "Only an accepted session can be completed.")
    end = core.parse_iso(s["starts_at"]) + timedelta(minutes=s["duration"])
    if end > core.now():
        raise ApiError(400, "You can confirm completion only after the session end time.")

    field = "teacher_confirmed" if user["id"] == s["teacher_id"] else "learner_confirmed"
    ctx.conn.execute(f"UPDATE sessions SET {field} = 1 WHERE id = ?", (s["id"],))
    row = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (s["id"],)).fetchone()
    if row["learner_confirmed"] and row["teacher_confirmed"]:
        ctx.conn.execute("UPDATE sessions SET status = 'completed' WHERE id = ?", (s["id"],))
        core.transfer_credits(ctx.conn, s["learner_id"], s["teacher_id"], s["credit_cost"], s["id"])
        ctx.conn.execute("UPDATE users SET taught_count = taught_count + 1 WHERE id = ?", (s["teacher_id"],))
        core.evaluate_badges(ctx.conn, s["teacher_id"])
        core.notify(ctx.conn, s["teacher_id"], "session", "Session completed",
                    f"{s['credit_cost']} credits were added to your balance.", f"#/sessions/{s['id']}")
        core.notify(ctx.conn, s["learner_id"], "session", "Session completed",
                    "Both sides confirmed. Rate your teacher to help other students.", f"#/sessions/{s['id']}")
        core.log_activity(ctx.conn, user, "session_completed", f"session #{s['id']}")
        ctx.conn.commit()
        return 200, {"message": "Session completed. Credits transferred.", "completed": True}

    other = s["teacher_id"] if user["id"] == s["learner_id"] else s["learner_id"]
    core.notify(ctx.conn, other, "session", "Completion needs your confirmation",
                f"{user['full_name']} confirmed the session. Please confirm too.", f"#/sessions/{s['id']}")
    ctx.conn.commit()
    return 200, {"message": "Thanks - waiting for the other participant to confirm.", "completed": False}


def report_no_show(ctx):
    """FR11.2 / FR10.3 - learner reports a no-show within 24h and gets credits back."""
    user = core.require_user(ctx.user)
    s = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (ctx.params["id"],)).fetchone()
    s = core.participant(ctx.conn, s, user["id"])
    if user["id"] != s["learner_id"]:
        raise ApiError(403, "Only the learner can report a teacher no-show.")
    if s["status"] != "accepted":
        raise ApiError(400, "Only an accepted session can be reported.")
    start = core.parse_iso(s["starts_at"])
    if start > core.now():
        raise ApiError(400, "The session has not started yet.")
    if core.now() - start > timedelta(hours=core.NO_SHOW_WINDOW_HOURS):
        raise ApiError(400, f"No-shows can only be reported within {core.NO_SHOW_WINDOW_HOURS} hours of the start time.")
    core.refund_credits(ctx.conn, s["learner_id"], s["credit_cost"], s["id"], "Teacher no-show - credits refunded")
    ctx.conn.execute("UPDATE sessions SET status = 'no_show', no_show_reported = 1 WHERE id = ?", (s["id"],))
    core.notify(ctx.conn, s["teacher_id"], "warning", "A no-show was reported",
                f"{user['full_name']} reported that you did not attend. Credits were refunded.", f"#/sessions/{s['id']}")
    core.log_activity(ctx.conn, user, "no_show_reported", f"session #{s['id']}")
    ctx.conn.commit()
    return 200, {"message": "Reported. Your reserved credits were refunded."}


def update_details(ctx):
    """FR20.1 / FR20.3 - meeting link or location (teacher) and topic (learner)."""
    user = core.require_user(ctx.user)
    s = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (ctx.params["id"],)).fetchone()
    s = core.participant(ctx.conn, s, user["id"])
    if s["status"] not in ("accepted", "requested"):
        raise ApiError(400, "Details can only be edited before the session is finished.")
    body = ctx.body
    if user["id"] == s["teacher_id"]:
        if "meeting_link" in body or "location" in body:
            ctx.conn.execute("UPDATE sessions SET meeting_link = ?, location = ? WHERE id = ?",
                             (_clean(body.get("meeting_link", s["meeting_link"]), 300),
                              _clean(body.get("location", s["location"]), 200), s["id"]))
            core.notify(ctx.conn, s["learner_id"], "details", "Session details updated",
                        "Your teacher added how to join the session.", f"#/sessions/{s['id']}")
    else:
        if "topic" in body:
            ctx.conn.execute("UPDATE sessions SET topic = ? WHERE id = ?", (_clean(body.get("topic"), 300), s["id"]))
            core.notify(ctx.conn, s["teacher_id"], "details", "Learner added a topic",
                        _clean(body.get("topic"), 120), f"#/sessions/{s['id']}")
    core.log_activity(ctx.conn, user, "session_details", f"session #{s['id']}")
    ctx.conn.commit()
    return 200, {"message": "Session details saved."}


def rate(ctx):
    """FR12.1 - FR12.3 / FR16.1 - one rating per session, reputation recalculated."""
    user = core.require_user(ctx.user)
    s = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (ctx.params["id"],)).fetchone()
    s = core.participant(ctx.conn, s, user["id"])
    if s["status"] != "completed":
        raise ApiError(400, "You can rate a session only after it is completed.")
    if user["id"] != s["learner_id"]:
        raise ApiError(403, "Only the learner rates the teacher.")
    if ctx.conn.execute("SELECT 1 FROM ratings WHERE session_id = ?", (s["id"],)).fetchone():
        raise ApiError(400, "You already rated this session.")
    try:
        stars = int(ctx.body.get("stars"))
    except (TypeError, ValueError):
        raise ApiError(400, "Choose a rating from 1 to 5 stars.")
    if not 1 <= stars <= 5:
        raise ApiError(400, "Choose a rating from 1 to 5 stars.")
    review = _clean(ctx.body.get("review"), 300)

    ctx.conn.execute(
        "INSERT INTO ratings(session_id, rater_id, ratee_id, stars, review, created_at) VALUES (?,?,?,?,?,?)",
        (s["id"], user["id"], s["teacher_id"], stars, review, core.now_iso()),
    )
    ctx.conn.execute("UPDATE sessions SET rated = 1 WHERE id = ?", (s["id"],))
    avg, count = core.recalc_reputation(ctx.conn, s["teacher_id"])
    core.notify(ctx.conn, s["teacher_id"], "rating", f"New {stars}-star rating",
                review or "A learner rated your session.", f"#/profile/{s['teacher_id']}")
    if count >= 5 and avg < 2.5:
        for admin in ctx.conn.execute("SELECT id FROM users WHERE role = 'admin'").fetchall():
            core.notify(ctx.conn, admin["id"], "admin", "Low reputation flagged",
                        f"A teacher dropped to {avg} after {count} ratings.", "#/admin")
    core.log_activity(ctx.conn, user, "rating_submitted", f"session #{s['id']} - {stars} stars")
    ctx.conn.commit()
    return 200, {"message": "Thanks! Your rating is public now.", "reputation": avg, "rating_count": count}


# ----------------------------------------------------------------------- wallet
def wallet(ctx):
    """FR10.1 / FR10.2"""
    user = core.require_user(ctx.user)
    tx = core.rows(ctx.conn.execute(
        "SELECT t.*, s.starts_at, sk.title AS skill_title FROM credit_tx t "
        "LEFT JOIN sessions s ON s.id = t.session_id LEFT JOIN skills sk ON sk.id = s.skill_id "
        "WHERE t.user_id = ? ORDER BY t.created_at DESC, t.id DESC LIMIT 60", (user["id"],)
    ))
    fresh = ctx.conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    return 200, {
        "balance": fresh["credits_available"],
        "reserved": fresh["credits_reserved"],
        "earned": core.earned_credits(ctx.conn, user["id"]),
        "spent": core.spent_credits(ctx.conn, user["id"]),
        "transactions": tx,
        "policy": core.conn_policy(ctx.conn),
    }


# ---------------------------------------------------------------- notifications
def _reminders(ctx, user_id):
    """FR8.2 - lazily materialise the 24 hour reminder."""
    soon = core.iso(core.now() + timedelta(hours=24))
    rows = ctx.conn.execute(
        "SELECT * FROM sessions WHERE (learner_id = ? OR teacher_id = ?) AND status = 'accepted' "
        "AND starts_at <= ? AND starts_at >= ?", (user_id, user_id, soon, core.now_iso())
    ).fetchall()
    for s in rows:
        exists = ctx.conn.execute(
            "SELECT 1 FROM notifications WHERE user_id = ? AND type = 'reminder' AND link = ?",
            (user_id, f"#/sessions/{s['id']}"),
        ).fetchone()
        if not exists:
            skill = ctx.conn.execute("SELECT title FROM skills WHERE id = ?", (s["skill_id"],)).fetchone()
            core.notify(ctx.conn, user_id, "reminder", "Session in 24 hours",
                        f"{skill['title'] if skill else 'Session'} starts {core.fmt_human(core.parse_iso(s['starts_at']))}.",
                        f"#/sessions/{s['id']}")
    ctx.conn.commit()


def notifications(ctx):
    user = core.require_user(ctx.user)
    _reminders(ctx, user["id"])
    rows = core.rows(ctx.conn.execute(
        "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 50", (user["id"],)
    ))
    unread = ctx.conn.execute(
        "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0", (user["id"],)
    ).fetchone()["n"]
    return 200, {"notifications": rows, "unread": unread}


def mark_read(ctx):
    user = core.require_user(ctx.user)
    ids = ctx.body.get("ids")
    if ids:
        for i in ids:
            ctx.conn.execute("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?", (i, user["id"]))
    else:
        ctx.conn.execute("UPDATE notifications SET is_read = 1 WHERE user_id = ?", (user["id"],))
    ctx.conn.commit()
    return 200, {"message": "Marked as read."}


# --------------------------------------------------------------------- messaging
def threads(ctx):
    """FR17.1 / FR17.2 - conversation list scoped to shared sessions."""
    user = core.require_user(ctx.user)
    rows = core.rows(ctx.conn.execute(
        "SELECT s.id AS session_id, s.starts_at, s.status, sk.title AS skill_title, "
        "CASE WHEN s.learner_id = ? THEN s.teacher_id ELSE s.learner_id END AS other_id "
        "FROM sessions s JOIN skills sk ON sk.id = s.skill_id "
        "WHERE (s.learner_id = ? OR s.teacher_id = ?) AND s.status IN ('requested','accepted','completed') "
        "ORDER BY s.starts_at DESC", (user["id"], user["id"], user["id"])
    ))
    out = []
    for r in rows:
        other = ctx.conn.execute("SELECT * FROM users WHERE id = ?", (r["other_id"],)).fetchone()
        last = ctx.conn.execute(
            "SELECT body, created_at FROM messages WHERE session_id = ? ORDER BY id DESC LIMIT 1", (r["session_id"],)
        ).fetchone()
        unread = ctx.conn.execute(
            "SELECT COUNT(*) AS n FROM messages WHERE session_id = ? AND recipient_id = ? AND is_read = 0",
            (r["session_id"], user["id"]),
        ).fetchone()["n"]
        out.append({
            "session_id": r["session_id"], "skill_title": r["skill_title"], "status": r["status"],
            "starts_at": r["starts_at"], "other": core.public_user(dict(other)),
            "last_message": last["body"] if last else "", "last_at": last["created_at"] if last else None,
            "unread": unread,
        })
    out.sort(key=lambda t: t["last_at"] or t["starts_at"], reverse=True)
    return 200, {"threads": out}


def conversation(ctx):
    user = core.require_user(ctx.user)
    s = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (ctx.params["id"],)).fetchone()
    s = core.participant(ctx.conn, s, user["id"])
    msgs = core.rows(ctx.conn.execute(
        "SELECT m.*, u.full_name, u.avatar_color FROM messages m JOIN users u ON u.id = m.sender_id "
        "WHERE m.session_id = ? ORDER BY m.created_at, m.id", (s["id"],)
    ))
    ctx.conn.execute("UPDATE messages SET is_read = 1 WHERE session_id = ? AND recipient_id = ?", (s["id"], user["id"]))
    ctx.conn.commit()
    other_id = s["teacher_id"] if user["id"] == s["learner_id"] else s["learner_id"]
    other = ctx.conn.execute("SELECT * FROM users WHERE id = ?", (other_id,)).fetchone()
    blocked = ctx.conn.execute(
        "SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?", (user["id"], other_id)
    ).fetchone()
    return 200, {"session_id": s["id"], "other": core.public_user(dict(other)),
                 "you_blocked": bool(blocked),
                 "messages": [{
                     "id": m["id"], "body": m["body"], "mine": m["sender_id"] == user["id"],
                     "author": m["full_name"], "initials": core.initials(m["full_name"]),
                     "color": m["avatar_color"], "created_at": m["created_at"],
                 } for m in msgs]}


def send_message(ctx):
    user = core.require_user(ctx.user)
    s = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (ctx.params["id"],)).fetchone()
    s = core.participant(ctx.conn, s, user["id"])
    if s["status"] not in ("requested", "accepted", "completed"):
        raise ApiError(400, "Messaging is open only while a session exists.")
    body = _clean(ctx.body.get("body"), 1000)
    if not body:
        raise ApiError(400, "Write a message first.")
    other = s["teacher_id"] if user["id"] == s["learner_id"] else s["learner_id"]
    if ctx.conn.execute("SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?", (other, user["id"])).fetchone():
        raise ApiError(403, "This user is not accepting your messages.")  # FR17.3
    ctx.conn.execute(
        "INSERT INTO messages(session_id, sender_id, recipient_id, body, is_read, created_at) VALUES (?,?,?,?,0,?)",
        (s["id"], user["id"], other, body, core.now_iso()),
    )
    core.notify(ctx.conn, other, "message", f"New message from {user['full_name']}", body[:120], f"#/sessions/{s['id']}")
    core.log_activity(ctx.conn, user, "message_sent", f"session #{s['id']}")
    ctx.conn.commit()
    return 201, {"message": "Sent."}


def block_user(ctx):
    user = core.require_user(ctx.user)
    target = int(ctx.params["id"])
    if target == user["id"]:
        raise ApiError(400, "You cannot block yourself.")
    if not core.can_message(ctx.conn, user["id"], target):
        raise ApiError(400, "You can only block someone you share a session with.")
    ctx.conn.execute("INSERT OR IGNORE INTO blocks(blocker_id, blocked_id, created_at) VALUES (?,?,?)",
                     (user["id"], target, core.now_iso()))
    core.log_activity(ctx.conn, user, "user_blocked", f"user #{target}")
    ctx.conn.commit()
    return 200, {"message": "User blocked. They can no longer message you."}


def unblock_user(ctx):
    user = core.require_user(ctx.user)
    ctx.conn.execute("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?", (user["id"], ctx.params["id"]))
    ctx.conn.commit()
    return 200, {"message": "User unblocked."}


# --------------------------------------------------------------------- favorites
def favorites(ctx):
    """FR18.3 - favorites with rating and next free slot."""
    user = core.require_user(ctx.user)
    rows = core.rows(ctx.conn.execute(
        "SELECT u.*, f.created_at AS saved_at FROM favorites f JOIN users u ON u.id = f.teacher_id "
        "WHERE f.learner_id = ? ORDER BY f.created_at DESC", (user["id"],)
    ))
    out = []
    for u in rows:
        skills = core.rows(ctx.conn.execute(
            "SELECT id, title, credit_cost FROM skills WHERE teacher_id = ? AND active = 1", (u["id"],)
        ))
        out.append({
            "teacher": core.public_user(u), "skills": skills, "saved_at": u["saved_at"],
            "next_slot": core.next_free_slot(ctx.conn, u["id"]),
        })
    return 200, {"favorites": out}


def add_favorite(ctx):
    user = core.require_user(ctx.user)
    teacher_id = int(ctx.params["id"])
    if teacher_id == user["id"]:
        raise ApiError(400, "You cannot favourite yourself.")
    if not ctx.conn.execute("SELECT 1 FROM users WHERE id = ? AND status = 'active'", (teacher_id,)).fetchone():
        raise ApiError(404, "Teacher not found.")
    ctx.conn.execute("INSERT OR IGNORE INTO favorites(learner_id, teacher_id, created_at) VALUES (?,?,?)",
                     (user["id"], teacher_id, core.now_iso()))
    core.log_activity(ctx.conn, user, "favorite_added", f"teacher #{teacher_id}")
    ctx.conn.commit()
    return 201, {"message": "Saved to your favorites."}


def remove_favorite(ctx):
    user = core.require_user(ctx.user)
    ctx.conn.execute("DELETE FROM favorites WHERE learner_id = ? AND teacher_id = ?", (user["id"], ctx.params["id"]))
    core.log_activity(ctx.conn, user, "favorite_removed", f"teacher #{ctx.params['id']}")
    ctx.conn.commit()
    return 200, {"message": "Removed from favorites."}


# ----------------------------------------------------------------------- reports
def create_report(ctx):
    """FR15.1"""
    user = core.require_user(ctx.user)
    body = ctx.body
    reason = _clean(body.get("reason"), 120)
    if len(reason) < 3:
        raise ApiError(400, "Choose a reason for your report.")
    target_type = body.get("target_type") if body.get("target_type") in ("user", "session") else "user"
    target_user_id = body.get("target_user_id")
    session_id = body.get("session_id")
    if target_type == "session":
        s = ctx.conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        s = core.participant(ctx.conn, s, user["id"])
        target_user_id = s["teacher_id"] if user["id"] == s["learner_id"] else s["learner_id"]
    if not target_user_id or int(target_user_id) == user["id"]:
        raise ApiError(400, "Choose who you are reporting.")
    cur = ctx.conn.execute(
        "INSERT INTO reports(reporter_id, target_type, target_user_id, session_id, reason, details, status, created_at) "
        "VALUES (?,?,?,?,?,?,'open',?)",
        (user["id"], target_type, target_user_id, session_id, reason, _clean(body.get("details"), 600), core.now_iso()),
    )
    for admin in ctx.conn.execute("SELECT id FROM users WHERE role = 'admin'").fetchall():
        core.notify(ctx.conn, admin["id"], "admin", "New report submitted",
                    f"{user['full_name']}: {reason}", "#/admin/reports")
    core.log_activity(ctx.conn, user, "report_created", reason)
    ctx.conn.commit()
    return 201, {"id": cur.lastrowid, "message": "Report submitted. The admin team will review it."}


def my_badges(ctx):
    user = core.require_user(ctx.user)
    rows = core.rows(ctx.conn.execute("SELECT * FROM badges WHERE user_id = ? ORDER BY awarded_at", (user["id"],)))
    return 200, {"badges": rows}


ROUTES = [
    ("POST", "/api/sessions", create_session),
    ("GET", "/api/sessions", list_sessions),
    ("GET", "/api/sessions/{id}", session_detail),
    ("POST", "/api/sessions/{id}/accept", accept),
    ("POST", "/api/sessions/{id}/decline", decline),
    ("POST", "/api/sessions/{id}/cancel", cancel),
    ("POST", "/api/sessions/{id}/confirm", confirm_completion),
    ("POST", "/api/sessions/{id}/no-show", report_no_show),
    ("PATCH", "/api/sessions/{id}/details", update_details),
    ("POST", "/api/sessions/{id}/rate", rate),
    ("GET", "/api/wallet", wallet),
    ("GET", "/api/notifications", notifications),
    ("POST", "/api/notifications/read", mark_read),
    ("GET", "/api/messages/threads", threads),
    ("GET", "/api/messages/{id}", conversation),
    ("POST", "/api/messages/{id}", send_message),
    ("POST", "/api/users/{id}/block", block_user),
    ("DELETE", "/api/users/{id}/block", unblock_user),
    ("GET", "/api/favorites", favorites),
    ("POST", "/api/favorites/{id}", add_favorite),
    ("DELETE", "/api/favorites/{id}", remove_favorite),
    ("POST", "/api/reports", create_report),
    ("GET", "/api/me/badges", my_badges),
]
