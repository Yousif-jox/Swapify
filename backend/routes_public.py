"""Swapify - public landing data and health check."""
import core

ICONS = {
    "Programming": "code", "Design": "palette", "Languages": "globe", "Music": "music",
    "Mathematics": "sigma", "Business": "briefcase", "Photography": "camera", "Writing": "pen",
}


def landing(ctx):
    conn = ctx.conn
    students = conn.execute("SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND status = 'active'").fetchone()["n"]
    skills = conn.execute("SELECT COUNT(*) AS n FROM skills WHERE active = 1").fetchone()["n"]
    completed = conn.execute("SELECT COUNT(*) AS n FROM sessions WHERE status = 'completed'").fetchone()["n"]
    avg = conn.execute("SELECT AVG(stars) AS a FROM ratings").fetchone()["a"] or 0
    credits = conn.execute("SELECT COALESCE(SUM(amount),0) AS s FROM credit_tx WHERE type = 'earn'").fetchone()["s"]

    categories = core.rows(conn.execute(
        "SELECT c.id, c.name, c.icon, COUNT(s.id) AS skill_count FROM categories c "
        "LEFT JOIN skills s ON s.category_id = c.id AND s.active = 1 "
        "WHERE c.active = 1 GROUP BY c.id ORDER BY skill_count DESC, c.name"
    ))
    for c in categories:
        c["icon"] = ICONS.get(c["name"], c["icon"])

    teachers = core.rows(conn.execute(
        "SELECT u.*, COUNT(s.id) AS skill_count FROM users u JOIN skills s ON s.teacher_id = u.id "
        "WHERE u.status = 'active' AND u.role = 'student' AND s.active = 1 "
        "GROUP BY u.id ORDER BY u.reputation DESC, u.rating_count DESC LIMIT 4"
    ))
    top = []
    for t in teachers:
        first = ctx.conn.execute(
            "SELECT title, credit_cost FROM skills WHERE teacher_id = ? AND active = 1 "
            "ORDER BY credit_cost DESC LIMIT 1", (t["id"],)
        ).fetchone()
        top.append({
            "user": core.public_user(t),
            "skill_count": t["skill_count"],
            "top_skill": dict(first) if first else None,
            "next_slot": core.next_free_slot(conn, t["id"]),
        })

    reviews = core.rows(conn.execute(
        "SELECT r.stars, r.review, r.created_at, u.full_name, u.avatar_color, u.faculty "
        "FROM ratings r JOIN users u ON u.id = r.rater_id WHERE length(r.review) > 20 "
        "ORDER BY r.created_at DESC LIMIT 3"
    ))
    return 200, {
        "stats": {"students": students, "skills": skills, "completed_sessions": completed,
                  "avg_rating": round(avg, 2), "credits_exchanged": credits},
        "categories": categories, "teachers": top,
        "reviews": [{"stars": r["stars"], "review": r["review"], "author": r["full_name"],
                     "initials": core.initials(r["full_name"]), "color": r["avatar_color"],
                     "faculty": r["faculty"]} for r in reviews],
        "policy": core.conn_policy(conn),
        "university": {"name": "Alamein International University",
                       "faculty": "Faculty of Computer Science and Engineering",
                       "domain": core.conn_domain(conn)},
    }


def health(ctx):
    return 200, {"status": "ok", "database": "sqlite", "app": "Swapify"}


ROUTES = [
    ("GET", "/api/public/landing", landing),
    ("GET", "/api/health", health),
]
