"""Swapify - skills, availability, interests, discovery and matching (FR3, FR4, FR5, FR6)."""
from datetime import timedelta

import core
from core import ApiError

LEVELS = ("Beginner", "Intermediate", "Advanced")
WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def _clean(value, limit=200):
    return (value or "").strip()[:limit]


def categories(ctx):
    rows = core.rows(ctx.conn.execute(
        "SELECT c.*, (SELECT COUNT(*) FROM skills s WHERE s.category_id = c.id AND s.active = 1) AS skill_count "
        "FROM categories c WHERE c.active = 1 ORDER BY c.name"
    ))
    return 200, {"categories": rows}


def _skill_payload(ctx, row):
    teacher = ctx.conn.execute("SELECT * FROM users WHERE id = ?", (row["teacher_id"],)).fetchone()
    cat = ctx.conn.execute("SELECT name, icon FROM categories WHERE id = ?", (row["category_id"],)).fetchone()
    slots = _upcoming_slots(ctx.conn, row["id"], row["teacher_id"], limit=12)
    rating = ctx.conn.execute(
        "SELECT COUNT(*) AS n, AVG(stars) AS avg FROM ratings WHERE ratee_id = ?", (row["teacher_id"],)
    ).fetchone()
    return {
        "id": row["id"],
        "title": row["title"],
        "description": row["description"],
        "level": row["level"],
        "credit_cost": row["credit_cost"],
        "category": cat["name"] if cat else "General",
        "category_icon": cat["icon"] if cat else "sparkles",
        "teacher": core.public_user(dict(teacher)) if teacher else None,
        "teacher_rating": round(rating["avg"] or 0, 2),
        "teacher_rating_count": rating["n"] or 0,
        "slots": slots,
        "next_slot": slots[0]["starts_at"] if slots else None,
        "created_at": row["created_at"],
    }


def _upcoming_slots(conn, skill_id, teacher_id, days=14, limit=20):
    """Expand weekly availability into concrete bookable datetimes."""
    pattern = conn.execute("SELECT * FROM availability WHERE skill_id = ?", (skill_id,)).fetchall()
    if not pattern:
        return []
    booked = {
        r["starts_at"] for r in conn.execute(
            "SELECT starts_at FROM sessions WHERE teacher_id = ? AND status IN ('requested','accepted')", (teacher_id,)
        )
    }
    current = core.now()
    out = []
    for offset in range(days):
        day = current + timedelta(days=offset)
        for p in pattern:
            if p["weekday"] != day.weekday():
                continue
            hh, mm = [int(x) for x in p["start_time"].split(":")]
            start = day.replace(hour=hh, minute=mm, second=0, microsecond=0)
            if start <= current:
                continue
            if core.iso(start) in booked:
                continue
            out.append({"starts_at": core.iso(start), "duration": p["duration"],
                        "label": f"{WEEKDAYS[start.weekday()]} {start.strftime('%H:%M')}"})
    out.sort(key=lambda s: s["starts_at"])
    return out[:limit]


def my_skills(ctx):
    """FR3.1 - list the skills I teach with their availability."""
    user = core.require_user(ctx.user)
    rows = core.rows(ctx.conn.execute("SELECT * FROM skills WHERE teacher_id = ? ORDER BY created_at DESC", (user["id"],)))
    out = []
    for r in rows:
        cat = ctx.conn.execute("SELECT name FROM categories WHERE id = ?", (r["category_id"],)).fetchone()
        slots = core.rows(ctx.conn.execute(
            "SELECT * FROM availability WHERE skill_id = ? ORDER BY weekday, start_time", (r["id"],)
        ))
        for s in slots:
            s["weekday_name"] = WEEKDAYS[s["weekday"]]
        pending = ctx.conn.execute(
            "SELECT COUNT(*) AS n FROM sessions WHERE skill_id = ? AND status IN ('requested','accepted')", (r["id"],)
        ).fetchone()["n"]
        upcoming = ctx.conn.execute(
            "SELECT COUNT(*) AS n FROM sessions WHERE skill_id = ? AND status = 'completed'", (r["id"],)
        ).fetchone()["n"]
        out.append({
            "id": r["id"], "title": r["title"], "description": r["description"], "level": r["level"],
            "credit_cost": r["credit_cost"], "category": cat["name"] if cat else "General",
            "category_id": r["category_id"], "availability": slots, "pending_count": pending,
            "completed_count": upcoming, "active": bool(r["active"]),
        })
    return 200, {"skills": out}


def create_skill(ctx):
    """FR3.1 / FR22.2 - credit cost must respect the admin policy."""
    user = core.require_user(ctx.user)
    body = ctx.body
    title = _clean(body.get("title"), 80)
    if len(title) < 3:
        raise ApiError(400, "Give your skill a name of at least 3 characters.")
    category_id = body.get("category_id")
    cat = ctx.conn.execute("SELECT * FROM categories WHERE id = ? AND active = 1", (category_id,)).fetchone()
    if not cat:
        raise ApiError(400, "Choose a valid category.")  # FR21.3

    policy = core.conn_policy(ctx.conn)
    try:
        cost = int(body.get("credit_cost", 2))
    except (TypeError, ValueError):
        raise ApiError(400, "Credit cost must be a number.")
    if not policy["min_credit_cost"] <= cost <= policy["max_credit_cost"]:
        raise ApiError(400, f"Credit cost must be between {policy['min_credit_cost']} and {policy['max_credit_cost']} per hour.")

    level = body.get("level") if body.get("level") in LEVELS else "Beginner"
    cur = ctx.conn.execute(
        "INSERT INTO skills(teacher_id, title, category_id, level, description, credit_cost, active, created_at) "
        "VALUES (?,?,?,?,?,?,1,?)",
        (user["id"], title, category_id, level, _clean(body.get("description"), 600), cost, core.now_iso()),
    )
    core.log_activity(ctx.conn, user, "skill_created", title)
    ctx.conn.commit()
    return 201, {"id": cur.lastrowid, "message": f"{title} is now on your profile."}


def update_skill(ctx):
    user = core.require_user(ctx.user)
    skill = ctx.conn.execute("SELECT * FROM skills WHERE id = ?", (ctx.params["id"],)).fetchone()
    if not skill or skill["teacher_id"] != user["id"]:
        raise ApiError(404, "Skill not found.")
    body = ctx.body
    policy = core.conn_policy(ctx.conn)
    cost = int(body.get("credit_cost", skill["credit_cost"]))
    if not policy["min_credit_cost"] <= cost <= policy["max_credit_cost"]:
        raise ApiError(400, f"Credit cost must be between {policy['min_credit_cost']} and {policy['max_credit_cost']}.")
    category_id = body.get("category_id", skill["category_id"])
    if not ctx.conn.execute("SELECT 1 FROM categories WHERE id = ? AND active = 1", (category_id,)).fetchone():
        raise ApiError(400, "Choose a valid category.")
    ctx.conn.execute(
        "UPDATE skills SET title = ?, category_id = ?, level = ?, description = ?, credit_cost = ? WHERE id = ?",
        (_clean(body.get("title", skill["title"]), 80), category_id,
         body.get("level") if body.get("level") in LEVELS else skill["level"],
         _clean(body.get("description", skill["description"]), 600), cost, skill["id"]),
    )
    core.log_activity(ctx.conn, user, "skill_updated", skill["title"])
    ctx.conn.commit()
    return 200, {"message": "Skill updated."}


def delete_skill(ctx):
    """FR3.3 - cannot delete a skill that still has pending sessions."""
    user = core.require_user(ctx.user)
    skill = ctx.conn.execute("SELECT * FROM skills WHERE id = ?", (ctx.params["id"],)).fetchone()
    if not skill or skill["teacher_id"] != user["id"]:
        raise ApiError(404, "Skill not found.")
    pending = ctx.conn.execute(
        "SELECT COUNT(*) AS n FROM sessions WHERE skill_id = ? AND status IN ('requested','accepted')", (skill["id"],)
    ).fetchone()["n"]
    if pending:
        raise ApiError(400, "You have a pending or booked session for this skill. Finish it before deleting.")
    ctx.conn.execute("DELETE FROM skills WHERE id = ?", (skill["id"],))
    core.log_activity(ctx.conn, user, "skill_deleted", skill["title"])
    ctx.conn.commit()
    return 200, {"message": f"{skill['title']} was removed."}


def add_slot(ctx):
    """FR3.4 - weekly availability slots."""
    user = core.require_user(ctx.user)
    skill = ctx.conn.execute("SELECT * FROM skills WHERE id = ?", (ctx.params["id"],)).fetchone()
    if not skill or skill["teacher_id"] != user["id"]:
        raise ApiError(404, "Skill not found.")
    try:
        weekday = int(ctx.body.get("weekday"))
        duration = int(ctx.body.get("duration", 60))
    except (TypeError, ValueError):
        raise ApiError(400, "Choose a day and a valid duration.")
    if not 0 <= weekday <= 6:
        raise ApiError(400, "Choose a valid weekday.")
    start = _clean(ctx.body.get("start_time"), 5)
    try:
        hh, mm = [int(x) for x in start.split(":")]
        assert 0 <= hh <= 23 and 0 <= mm <= 59
    except Exception:
        raise ApiError(400, "Enter the start time as HH:MM.")
    if duration not in (30, 60, 90, 120):
        raise ApiError(400, "Duration must be 30, 60, 90 or 120 minutes.")
    exists = ctx.conn.execute(
        "SELECT 1 FROM availability WHERE skill_id = ? AND weekday = ? AND start_time = ?",
        (skill["id"], weekday, start),
    ).fetchone()
    if exists:
        raise ApiError(400, "You already offer that slot.")
    ctx.conn.execute(
        "INSERT INTO availability(skill_id, weekday, start_time, duration) VALUES (?,?,?,?)",
        (skill["id"], weekday, start, duration),
    )
    core.log_activity(ctx.conn, user, "slot_added", f"{WEEKDAYS[weekday]} {start} for {skill['title']}")
    ctx.conn.commit()
    return 201, {"message": f"Added {WEEKDAYS[weekday]} at {start}."}


def delete_slot(ctx):
    user = core.require_user(ctx.user)
    slot = ctx.conn.execute(
        "SELECT a.*, s.teacher_id, s.title FROM availability a JOIN skills s ON s.id = a.skill_id WHERE a.id = ?",
        (ctx.params["id"],),
    ).fetchone()
    if not slot or slot["teacher_id"] != user["id"]:
        raise ApiError(404, "Slot not found.")
    ctx.conn.execute("DELETE FROM availability WHERE id = ?", (slot["id"],))
    core.log_activity(ctx.conn, user, "slot_removed", f"{WEEKDAYS[slot['weekday']]} {slot['start_time']}")
    ctx.conn.commit()
    return 200, {"message": "Slot removed."}


def list_interests(ctx):
    user = core.require_user(ctx.user)
    rows = core.rows(ctx.conn.execute(
        "SELECT i.*, c.name AS category FROM interests i LEFT JOIN categories c ON c.id = i.category_id "
        "WHERE i.learner_id = ? ORDER BY i.created_at DESC", (user["id"],)
    ))
    return 200, {"interests": rows}


def add_interest(ctx):
    """FR4.1 / FR4.3 - interests feed the matcher."""
    user = core.require_user(ctx.user)
    title = _clean(ctx.body.get("title"), 60)
    if len(title) < 2:
        raise ApiError(400, "Type the skill you want to learn.")
    if ctx.conn.execute(
        "SELECT 1 FROM interests WHERE learner_id = ? AND lower(title) = lower(?)", (user["id"], title)
    ).fetchone():
        raise ApiError(400, "That interest is already on your list.")
    category_id = ctx.body.get("category_id") or None
    cur = ctx.conn.execute(
        "INSERT INTO interests(learner_id, title, category_id, created_at) VALUES (?,?,?,?)",
        (user["id"], title, category_id, core.now_iso()),
    )
    core.log_activity(ctx.conn, user, "interest_added", title)
    ctx.conn.commit()
    matches = len(find_matches(ctx.conn, user["id"]))
    return 201, {"id": cur.lastrowid, "message": f"Added {title}. {matches} teacher(s) match your interests."}


def remove_interest(ctx):
    user = core.require_user(ctx.user)
    row = ctx.conn.execute("SELECT * FROM interests WHERE id = ? AND learner_id = ?", (ctx.params["id"], user["id"])).fetchone()
    if not row:
        raise ApiError(404, "Interest not found.")
    ctx.conn.execute("DELETE FROM interests WHERE id = ?", (row["id"],))
    core.log_activity(ctx.conn, user, "interest_removed", row["title"])
    ctx.conn.commit()
    return 200, {"message": "Interest removed."}


def search(ctx):
    """FR5.1 - FR5.4 partial case-insensitive search with filters and a related-skills fallback."""
    q = _clean(ctx.query.get("q"), 80)
    category = ctx.query.get("category")
    min_rating = ctx.query.get("min_rating")
    day = ctx.query.get("day")
    sort = ctx.query.get("sort", "rating")

    sql = (
        "SELECT s.*, u.full_name, u.reputation, u.rating_count, c.name AS category_name "
        "FROM skills s JOIN users u ON u.id = s.teacher_id JOIN categories c ON c.id = s.category_id "
        "WHERE s.active = 1 AND u.status = 'active'"
    )
    params = []
    if q:
        sql += " AND (lower(s.title) LIKE ? OR lower(s.description) LIKE ? OR lower(c.name) LIKE ?)"
        like = f"%{q.lower()}%"
        params += [like, like, like]
    if category:
        sql += " AND s.category_id = ?"
        params.append(category)
    if min_rating:
        try:
            sql += " AND u.reputation >= ?"
            params.append(float(min_rating))
        except ValueError:
            pass
    sql += " ORDER BY u.reputation DESC, u.rating_count DESC, s.credit_cost ASC"

    results = []
    for r in core.rows(ctx.conn.execute(sql, params)):
        item = _skill_payload(ctx, r)
        item["category"] = r["category_name"]
        if day not in (None, "", "any"):
            try:
                wanted = int(day)
            except ValueError:
                wanted = None
            if wanted is not None and not any(
                core.parse_iso(s["starts_at"]).weekday() == wanted for s in item["slots"]
            ):
                continue
        results.append(item)

    if sort == "price":
        results.sort(key=lambda x: x["credit_cost"])
    elif sort == "new":
        results.sort(key=lambda x: x["created_at"], reverse=True)

    payload = {"results": results, "count": len(results), "query": q}
    if not results:
        # FR5.4 - suggest related skills instead of a dead end
        related_sql = (
            "SELECT s.*, u.full_name, u.reputation, c.name AS category_name FROM skills s "
            "JOIN users u ON u.id = s.teacher_id JOIN categories c ON c.id = s.category_id "
            "WHERE s.active = 1 AND u.status = 'active' "
        )
        related_params = []
        if category:
            related_sql += "AND s.category_id = ? "
            related_params.append(category)
        elif q:
            tokens = [t for t in q.split() if len(t) > 2]
            if tokens:
                related_sql += "AND (" + " OR ".join(["lower(s.title) LIKE ?"] * len(tokens)) + ") "
                related_params += [f"%{t.lower()}%" for t in tokens]
        related_sql += "ORDER BY u.reputation DESC LIMIT 4"
        related = []
        for r in core.rows(ctx.conn.execute(related_sql, related_params)):
            item = _skill_payload(ctx, r)
            item["category"] = r["category_name"]
            related.append(item)
        if not related:
            for r in core.rows(ctx.conn.execute(
                "SELECT s.*, u.full_name, u.reputation, c.name AS category_name FROM skills s "
                "JOIN users u ON u.id = s.teacher_id JOIN categories c ON c.id = s.category_id "
                "WHERE s.active = 1 AND u.status = 'active' ORDER BY u.reputation DESC LIMIT 4"
            )):
                item = _skill_payload(ctx, r)
                item["category"] = r["category_name"]
                related.append(item)
        payload["related"] = related
        payload["message"] = f'No results for "{q}".' if q else "No skills matched those filters."
    return 200, payload


def skill_detail(ctx):
    row = ctx.conn.execute("SELECT * FROM skills WHERE id = ?", (ctx.params["id"],)).fetchone()
    if not row:
        raise ApiError(404, "Skill not found.")
    item = _skill_payload(ctx, row)
    teacher_id = row["teacher_id"]
    reviews = core.rows(ctx.conn.execute(
        "SELECT r.*, u.full_name, u.avatar_color FROM ratings r JOIN users u ON u.id = r.rater_id "
        "WHERE r.ratee_id = ? ORDER BY r.created_at DESC LIMIT 5", (teacher_id,)
    ))
    teacher = dict(ctx.conn.execute("SELECT * FROM users WHERE id = ?", (teacher_id,)).fetchone())
    item["reviews"] = [{
        "stars": r["stars"], "review": r["review"], "author": r["full_name"],
        "initials": core.initials(r["full_name"]), "color": r["avatar_color"], "created_at": r["created_at"],
    } for r in reviews]
    item["teacher"]["bio"] = teacher["bio"]
    item["teacher"]["next_slot"] = core.next_free_slot(ctx.conn, teacher_id)
    item["other_skills"] = [
        {"id": s["id"], "title": s["title"], "credit_cost": s["credit_cost"]}
        for s in ctx.conn.execute(
            "SELECT id, title, credit_cost FROM skills WHERE teacher_id = ? AND active = 1 AND id != ?",
            (teacher_id, row["id"]),
        )
    ]
    return 200, {"skill": item}


def find_matches(conn, learner_id, limit=10):
    """FR6.1 / FR6.2 / FR6.3 - interests -> teachers, ranked by rating then availability overlap."""
    interests = conn.execute("SELECT * FROM interests WHERE learner_id = ?", (learner_id,)).fetchall()
    if not interests:
        return []
    dismissed = {r["teacher_id"] for r in conn.execute(
        "SELECT teacher_id FROM dismissed_matches WHERE learner_id = ?", (learner_id,)
    )}
    best = {}
    for interest in interests:
        title = interest["title"].lower()
        rows = conn.execute(
            "SELECT s.*, u.full_name, u.reputation, u.rating_count, u.bio, u.faculty, u.year, u.avatar_color, "
            "c.name AS category_name FROM skills s JOIN users u ON u.id = s.teacher_id "
            "JOIN categories c ON c.id = s.category_id "
            "WHERE s.active = 1 AND u.status = 'active' AND u.id != ? "
            "AND (lower(s.title) = ? OR lower(s.title) LIKE ? OR s.category_id = ?)",
            (learner_id, title, f"%{title}%", interest["category_id"] or -1),
        ).fetchall()
        for r in rows:
            slot_rows = conn.execute("SELECT * FROM availability WHERE skill_id = ?", (r["id"],)).fetchall()
            overlap = len(slot_rows)
            score = (r["reputation"] or 0) * 10 + overlap
            key = r["id"]
            entry = {
                "skill_id": r["id"], "title": r["title"], "credit_cost": r["credit_cost"],
                "level": r["level"], "category": r["category_name"], "matched_interest": interest["title"],
                "teacher": core.public_user(dict(r)), "overlap_slots": overlap,
                "score": round(score, 2),
                "next_slot": core.next_free_slot(conn, r["teacher_id"]),
                "source": "title" if title in r["title"].lower() else "category",
            }
            if key not in best or entry["score"] > best[key]["score"]:
                best[key] = entry
    matches = sorted(best.values(), key=lambda m: (-m["score"], -m["teacher"]["reputation"]))[:limit]
    return [m for m in matches if m["teacher"]["id"] not in dismissed]


def matches(ctx):
    user = core.require_user(ctx.user)
    found = find_matches(ctx.conn, user["id"])
    interests = core.rows(ctx.conn.execute("SELECT title FROM interests WHERE learner_id = ?", (user["id"],)))
    return 200, {"matches": found, "interests": [i["title"] for i in interests]}


def dismiss_match(ctx):
    user = core.require_user(ctx.user)
    teacher_id = ctx.params["id"]
    ctx.conn.execute(
        "INSERT OR IGNORE INTO dismissed_matches(learner_id, teacher_id, created_at) VALUES (?,?,?)",
        (user["id"], teacher_id, core.now_iso()),
    )
    core.log_activity(ctx.conn, user, "match_dismissed", f"teacher #{teacher_id}")
    ctx.conn.commit()
    return 200, {"message": "Match dismissed. We will not show it again."}


def public_profile(ctx):
    """FR2.3 / FR16.2 / FR24.2 - profile with skills, rating, sessions and badges."""
    user_id = ctx.params["id"]
    row = ctx.conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not row:
        raise ApiError(404, "Profile not found.")
    user = dict(row)
    skills = []
    for s in ctx.conn.execute(
        "SELECT s.*, c.name AS category_name FROM skills s JOIN categories c ON c.id = s.category_id "
        "WHERE s.teacher_id = ? AND s.active = 1", (user_id,)
    ):
        skills.append({
            "id": s["id"], "title": s["title"], "description": s["description"], "level": s["level"],
            "credit_cost": s["credit_cost"], "category": s["category_name"],
            "next_slot": core.next_free_slot(ctx.conn, user_id),
        })
    reviews = core.rows(ctx.conn.execute(
        "SELECT r.*, u.full_name, u.avatar_color FROM ratings r JOIN users u ON u.id = r.rater_id "
        "WHERE r.ratee_id = ? ORDER BY r.created_at DESC LIMIT 10", (user_id,)
    ))
    badges = core.rows(ctx.conn.execute("SELECT * FROM badges WHERE user_id = ? ORDER BY awarded_at", (user_id,)))
    completed = ctx.conn.execute(
        "SELECT COUNT(*) AS n FROM sessions WHERE teacher_id = ? AND status = 'completed'", (user_id,)
    ).fetchone()["n"]
    is_favorite = False
    if ctx.user:
        is_favorite = bool(ctx.conn.execute(
            "SELECT 1 FROM favorites WHERE learner_id = ? AND teacher_id = ?", (ctx.user["id"], user_id)
        ).fetchone())
    return 200, {"profile": {
        "user": core.public_user(user), "bio": user["bio"], "skills": skills, "badges": badges,
        "completed_sessions": completed, "is_favorite": is_favorite,
        "reviews": [{
            "stars": r["stars"], "review": r["review"], "author": r["full_name"],
            "initials": core.initials(r["full_name"]), "color": r["avatar_color"], "created_at": r["created_at"],
        } for r in reviews],
        "joined": user["created_at"][:10],
    }}


ROUTES = [
    ("GET", "/api/categories", categories),
    ("GET", "/api/skills/mine", my_skills),
    ("POST", "/api/skills", create_skill),
    ("GET", "/api/skills/{id}", skill_detail),
    ("PATCH", "/api/skills/{id}", update_skill),
    ("DELETE", "/api/skills/{id}", delete_skill),
    ("POST", "/api/skills/{id}/slots", add_slot),
    ("DELETE", "/api/slots/{id}", delete_slot),
    ("GET", "/api/interests", list_interests),
    ("POST", "/api/interests", add_interest),
    ("DELETE", "/api/interests/{id}", remove_interest),
    ("GET", "/api/search", search),
    ("GET", "/api/matches", matches),
    ("POST", "/api/matches/{id}/dismiss", dismiss_match),
    ("GET", "/api/users/{id}", public_profile),
]
