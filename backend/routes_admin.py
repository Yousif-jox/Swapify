"""Swapify - admin governance: verification, monitoring, reports, categories,
credit policy and reporting export (FR13, FR14, FR15, FR21, FR22, FR23)."""
import csv
import io
from datetime import timedelta

import core
from core import ApiError


def _clean(value, limit=200):
    return (value or "").strip()[:limit]


def _require_admin(ctx):
    return core.require_role(ctx.user, "admin")


# ------------------------------------------------------------------- dashboard
def overview(ctx):
    """FR14.1 - headline metrics for the admin dashboard."""
    admin = _require_admin(ctx)
    conn = ctx.conn
    students = conn.execute("SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND status = 'active'").fetchone()["n"]
    pending = conn.execute("SELECT COUNT(*) AS n FROM users WHERE status = 'pending_approval'").fetchone()["n"]
    sessions_total = conn.execute("SELECT COUNT(*) AS n FROM sessions").fetchone()["n"]
    sessions_done = conn.execute("SELECT COUNT(*) AS n FROM sessions WHERE status = 'completed'").fetchone()["n"]
    avg = conn.execute("SELECT AVG(stars) AS a FROM ratings").fetchone()["a"] or 0
    credits = conn.execute("SELECT COALESCE(SUM(amount),0) AS s FROM credit_tx WHERE type = 'earn'").fetchone()["s"]
    open_reports = conn.execute("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'").fetchone()["n"]
    suspended = conn.execute("SELECT COUNT(*) AS n FROM users WHERE status = 'suspended'").fetchone()["n"]

    week_ago = core.iso(core.now() - timedelta(days=7))
    new_users = conn.execute("SELECT COUNT(*) AS n FROM users WHERE created_at >= ?", (week_ago,)).fetchone()["n"]

    days = []
    for offset in range(6, -1, -1):
        day = core.now() - timedelta(days=offset)
        start = day.replace(hour=0, minute=0, second=0).isoformat()
        end = (day.replace(hour=23, minute=59, second=59)).isoformat()
        days.append({
            "label": day.strftime("%a"),
            "sessions": conn.execute(
                "SELECT COUNT(*) AS n FROM sessions WHERE created_at BETWEEN ? AND ?", (start, end)
            ).fetchone()["n"],
            "signups": conn.execute(
                "SELECT COUNT(*) AS n FROM users WHERE created_at BETWEEN ? AND ?", (start, end)
            ).fetchone()["n"],
        })

    flagged = core.rows(conn.execute(
        "SELECT id, full_name, email, reputation, rating_count FROM users "
        "WHERE rating_count >= 5 AND reputation < 2.5"
    ))
    return 200, {
        "students": students, "pending": pending, "suspended": suspended,
        "sessions_total": sessions_total, "sessions_completed": sessions_done,
        "avg_rating": round(avg, 2), "credits_exchanged": credits,
        "open_reports": open_reports, "new_users_week": new_users,
        "activity_series": days,
        "completion_rate": round(sessions_done * 100 / sessions_total, 1) if sessions_total else 0,
        "flagged": flagged,
        "recent_activity": core.rows(conn.execute(
            "SELECT * FROM activity_log ORDER BY id DESC LIMIT 8"
        )),
    }


def users(ctx):
    _require_admin(ctx)
    status = ctx.query.get("status")
    q = _clean(ctx.query.get("q"), 60)
    sql = ("SELECT u.*, (SELECT COUNT(*) FROM sessions s WHERE s.teacher_id = u.id AND s.status = 'completed') AS taught "
           "FROM users u WHERE 1=1")
    params = []
    if status and status != "all":
        sql += " AND u.status = ?"
        params.append(status)
    if q:
        sql += " AND (lower(u.full_name) LIKE ? OR lower(u.email) LIKE ?)"
        params += [f"%{q.lower()}%", f"%{q.lower()}%"]
    sql += " ORDER BY CASE u.status WHEN 'pending_approval' THEN 0 WHEN 'suspended' THEN 1 ELSE 2 END, u.created_at DESC"
    rows = core.rows(ctx.conn.execute(sql, params))
    out = []
    for r in rows:
        item = core.me_user(r)
        item["taught"] = r["taught"] or 0
        item["failed_attempts"] = r["failed_attempts"]
        out.append(item)
    return 200, {"users": out}


def review_account(ctx):
    """FR13.2 / FR9.1 - approve (and grant credits) or reject with a reason."""
    admin = _require_admin(ctx)
    user_id = int(ctx.params["id"])
    target = ctx.conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not target:
        raise ApiError(404, "Account not found.")
    if target["role"] == "admin":
        raise ApiError(400, "Admin accounts are not reviewed here.")
    approved = bool(ctx.body.get("approved"))
    reason = _clean(ctx.body.get("reason"), 300)
    if not approved and len(reason) < 3:
        raise ApiError(400, "Add a reason so the student knows what to fix.")

    if approved:
        policy = core.conn_policy(ctx.conn)
        ctx.conn.execute("UPDATE users SET status = 'active', rejection_reason = '' WHERE id = ?", (user_id,))
        if target["credits_available"] == 0 and target["credits_reserved"] == 0:
            core.grant_starting_credits(ctx.conn, user_id, policy["starting_credits"],
                                        f"Starting credits ({policy['starting_credits']}) on approval")
        core.notify(ctx.conn, user_id, "account", "Your account is approved",
                    f"Welcome to Swapify! You received {policy['starting_credits']} starting credits.", "#/search")
    else:
        ctx.conn.execute("UPDATE users SET status = 'rejected', rejection_reason = ? WHERE id = ?", (reason, user_id))
        core.notify(ctx.conn, user_id, "account", "Your account was rejected", reason, "#/login")
        core.queue_email(ctx.conn, target["email"], "Swapify account decision", reason)

    core.log_activity(ctx.conn, admin, "account_review",
                      f"{target['email']} -> {'approved' if approved else 'rejected'}")
    ctx.conn.commit()
    return 200, {"message": f"Account {'approved' if approved else 'rejected'}."}


def suspend(ctx):
    """FR14.3 - suspend or reactivate an account."""
    admin = _require_admin(ctx)
    user_id = int(ctx.params["id"])
    target = ctx.conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not target:
        raise ApiError(404, "Account not found.")
    if target["role"] == "admin":
        raise ApiError(400, "Admin accounts cannot be suspended.")
    suspended = bool(ctx.body.get("suspended"))
    new_status = "suspended" if suspended else "active"
    ctx.conn.execute(
        "UPDATE users SET status = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?",
        (new_status, user_id),
    )
    if suspended:
        ctx.conn.execute("DELETE FROM auth_tokens WHERE user_id = ?", (user_id,))
    core.notify(ctx.conn, user_id, "account",
                "Account suspended" if suspended else "Account reactivated",
                "Contact the admin office if you think this is a mistake." if suspended else "Welcome back.",
                "#/login")
    core.log_activity(ctx.conn, admin, "account_suspend" if suspended else "account_reactivate", target["email"])
    ctx.conn.commit()
    return 200, {"message": f"{target['full_name']} was {'suspended' if suspended else 'reactivated'}."}


def activity(ctx):
    _require_admin(ctx)
    limit = 120
    rows = core.rows(ctx.conn.execute("SELECT * FROM activity_log ORDER BY id DESC LIMIT ?", (limit,)))
    return 200, {"activity": rows}


def reports(ctx):
    """FR15.2 / FR15.3 / FR15.4 - review, resolve, adjust credits, notify reporter."""
    _require_admin(ctx)
    status = ctx.query.get("status", "open")
    sql = ("SELECT r.*, rep.full_name AS reporter_name, rep.email AS reporter_email, "
           "tgt.full_name AS target_name, tgt.email AS target_email "
           "FROM reports r JOIN users rep ON rep.id = r.reporter_id "
           "LEFT JOIN users tgt ON tgt.id = r.target_user_id")
    params = []
    if status in ("open", "resolved", "dismissed"):
        sql += " WHERE r.status = ?"
        params.append(status)
    sql += " ORDER BY r.created_at DESC"
    rows = core.rows(ctx.conn.execute(sql, params))
    counts = {k: ctx.conn.execute("SELECT COUNT(*) AS n FROM reports WHERE status = ?", (k,)).fetchone()["n"]
              for k in ("open", "resolved", "dismissed")}
    return 200, {"reports": rows, "counts": counts}


def resolve_report(ctx):
    admin = _require_admin(ctx)
    report_id = int(ctx.params["id"])
    report = ctx.conn.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
    if not report:
        raise ApiError(404, "Report not found.")
    if report["status"] != "open":
        raise ApiError(400, "This report is already closed.")
    decision = ctx.body.get("decision")
    if decision not in ("resolved", "dismissed"):
        raise ApiError(400, "Choose resolved or dismissed.")
    note = _clean(ctx.body.get("resolution"), 400)
    if decision == "resolved" and len(note) < 3:
        raise ApiError(400, "Add a short resolution note.")

    delta = 0
    if ctx.body.get("credit_delta") not in (None, "", 0, "0"):
        try:
            delta = int(ctx.body.get("credit_delta"))
        except (TypeError, ValueError):
            raise ApiError(400, "Credit adjustment must be a whole number.")
        target_id = report["target_user_id"]
        if not target_id:
            raise ApiError(400, "This report has no target user to adjust.")
        core.adjust_credits(ctx.conn, target_id, delta,
                            f"Dispute adjustment for report #{report_id}")
        core.notify(ctx.conn, target_id, "account", "Credit adjustment",
                    f"An admin adjusted your balance by {delta:+d} credits after a dispute.", "#/wallet")

    ctx.conn.execute(
        "UPDATE reports SET status = ?, resolution = ?, credit_delta = ?, resolved_at = ?, resolved_by = ? WHERE id = ?",
        (decision, note, delta, core.now_iso(), admin["id"], report_id),
    )
    core.notify(ctx.conn, report["reporter_id"], "report", f"Report {decision}",
                note or "The admin team reviewed your report.", "#/notifications")
    core.log_activity(ctx.conn, admin, "report_" + decision, f"report #{report_id}")
    ctx.conn.commit()
    return 200, {"message": f"Report {decision} and the reporter was notified."}


# ------------------------------------------------------------------ categories
def list_categories(ctx):
    _require_admin(ctx)
    rows = core.rows(ctx.conn.execute(
        "SELECT c.*, (SELECT COUNT(*) FROM skills s WHERE s.category_id = c.id) AS skill_count "
        "FROM categories c ORDER BY c.name"
    ))
    return 200, {"categories": rows}


def create_category(ctx):
    """FR21.1"""
    admin = _require_admin(ctx)
    name = _clean(ctx.body.get("name"), 40)
    if len(name) < 2:
        raise ApiError(400, "Type a category name.")
    if ctx.conn.execute("SELECT 1 FROM categories WHERE lower(name) = lower(?)", (name,)).fetchone():
        raise ApiError(400, "That category already exists.")
    cur = ctx.conn.execute("INSERT INTO categories(name, icon, active) VALUES (?,?,1)",
                           (name, _clean(ctx.body.get("icon"), 30) or "sparkles"))
    core.log_activity(ctx.conn, admin, "category_created", name)
    ctx.conn.commit()
    return 201, {"id": cur.lastrowid, "message": f"Category {name} created."}


def update_category(ctx):
    """FR21.2"""
    admin = _require_admin(ctx)
    cat = ctx.conn.execute("SELECT * FROM categories WHERE id = ?", (ctx.params["id"],)).fetchone()
    if not cat:
        raise ApiError(404, "Category not found.")
    name = _clean(ctx.body.get("name"), 40)
    if len(name) < 2:
        raise ApiError(400, "Type a category name.")
    if ctx.conn.execute("SELECT 1 FROM categories WHERE lower(name) = lower(?) AND id != ?", (name, cat["id"])).fetchone():
        raise ApiError(400, "Another category already uses that name.")
    ctx.conn.execute("UPDATE categories SET name = ?, icon = ? WHERE id = ?",
                     (name, _clean(ctx.body.get("icon"), 30) or cat["icon"], cat["id"]))
    core.log_activity(ctx.conn, admin, "category_renamed", f"{cat['name']} -> {name}")
    ctx.conn.commit()
    return 200, {"message": "Category updated."}


def delete_category(ctx):
    admin = _require_admin(ctx)
    cat = ctx.conn.execute("SELECT * FROM categories WHERE id = ?", (ctx.params["id"],)).fetchone()
    if not cat:
        raise ApiError(404, "Category not found.")
    used = ctx.conn.execute("SELECT COUNT(*) AS n FROM skills WHERE category_id = ?", (cat["id"],)).fetchone()["n"]
    if used:
        raise ApiError(400, f"{used} skill(s) still use this category, so it cannot be deleted.")
    ctx.conn.execute("DELETE FROM categories WHERE id = ?", (cat["id"],))
    core.log_activity(ctx.conn, admin, "category_deleted", cat["name"])
    ctx.conn.commit()
    return 200, {"message": "Category deleted."}


# ---------------------------------------------------------------- credit policy
def get_policy(ctx):
    _require_admin(ctx)
    return 200, {"policy": core.conn_policy(ctx.conn),
                 "email_domain": core.conn_domain(ctx.conn)}


def update_policy(ctx):
    """FR22.1 - FR22.3 - validated bounds, applied to new accounts and sessions, logged."""
    admin = _require_admin(ctx)
    policy = core.conn_policy(ctx.conn)
    try:
        starting = int(ctx.body.get("starting_credits", policy["starting_credits"]))
        low = int(ctx.body.get("min_credit_cost", policy["min_credit_cost"]))
        high = int(ctx.body.get("max_credit_cost", policy["max_credit_cost"]))
    except (TypeError, ValueError):
        raise ApiError(400, "All policy fields must be whole numbers.")
    if min(starting, low, high) < 0:
        raise ApiError(400, "Values cannot be negative.")
    if low > high:
        raise ApiError(400, "Minimum credit cost cannot be higher than the maximum.")
    if starting > 50:
        raise ApiError(400, "Starting credits seem too high (max 50).")

    core.set_setting(ctx.conn, "starting_credits", starting)
    core.set_setting(ctx.conn, "min_credit_cost", low)
    core.set_setting(ctx.conn, "max_credit_cost", high)
    core.log_activity(ctx.conn, admin, "policy_updated",
                      f"starting={starting}, min={low}, max={high}")
    ctx.conn.commit()
    return 200, {"policy": core.conn_policy(ctx.conn),
                 "message": "Policy updated. It applies to new accounts and new sessions only."}


# ---------------------------------------------------------------------- reports
def _summary_data(conn, date_from, date_to):
    start = (date_from or (core.now() - timedelta(days=30)).date().isoformat()) + "T00:00:00"
    end = (date_to or core.now().date().isoformat()) + "T23:59:59"
    regs = conn.execute("SELECT COUNT(*) AS n FROM users WHERE created_at BETWEEN ? AND ?", (start, end)).fetchone()["n"]
    total_sessions = conn.execute("SELECT COUNT(*) AS n FROM sessions WHERE created_at BETWEEN ? AND ?",
                                  (start, end)).fetchone()["n"]
    completed = conn.execute("SELECT COUNT(*) AS n FROM sessions WHERE status = 'completed' AND created_at BETWEEN ? AND ?",
                             (start, end)).fetchone()["n"]
    credits = conn.execute("SELECT COALESCE(SUM(amount),0) AS s FROM credit_tx WHERE type = 'earn' "
                           "AND created_at BETWEEN ? AND ?", (start, end)).fetchone()["s"]
    ratings = conn.execute("SELECT COUNT(*) AS n, AVG(stars) AS a FROM ratings WHERE created_at BETWEEN ? AND ?",
                           (start, end)).fetchone()
    by_category = core.rows(conn.execute(
        "SELECT c.name AS category, COUNT(s.id) AS sessions FROM sessions s "
        "JOIN skills sk ON sk.id = s.skill_id JOIN categories c ON c.id = sk.category_id "
        "WHERE s.created_at BETWEEN ? AND ? GROUP BY c.name ORDER BY sessions DESC", (start, end)
    ))
    return {
        "from": start[:10], "to": end[:10],
        "registrations": regs, "sessions": total_sessions, "completed": completed,
        "credits_exchanged": credits,
        "avg_rating": round(ratings["a"] or 0, 2), "ratings": ratings["n"],
        "by_category": by_category,
    }


def summary(ctx):
    """FR23.1 / FR23.2"""
    _require_admin(ctx)
    data = _summary_data(ctx.conn, ctx.query.get("from"), ctx.query.get("to"))
    return 200, {"summary": data}


def export_csv(ctx):
    """FR23.3 - CSV export of the summary."""
    _require_admin(ctx)
    data = _summary_data(ctx.conn, ctx.query.get("from"), ctx.query.get("to"))
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Swapify admin summary"])
    writer.writerow(["From", data["from"]])
    writer.writerow(["To", data["to"]])
    writer.writerow([])
    writer.writerow(["Metric", "Value"])
    writer.writerow(["Registrations", data["registrations"]])
    writer.writerow(["Sessions requested", data["sessions"]])
    writer.writerow(["Sessions completed", data["completed"]])
    writer.writerow(["Credits exchanged", data["credits_exchanged"]])
    writer.writerow(["Average rating", data["avg_rating"]])
    writer.writerow(["Ratings submitted", data["ratings"]])
    writer.writerow([])
    writer.writerow(["Category", "Sessions"])
    for row in data["by_category"]:
        writer.writerow([row["category"], row["sessions"]])
    return 200, {"_csv": buf.getvalue(), "_filename": f"swapify-report-{data['from']}-to-{data['to']}.csv"}


def admin_audit(ctx):
    """FR14.2 - action log limited to sensitive admin actions."""
    _require_admin(ctx)
    rows = core.rows(ctx.conn.execute(
        "SELECT * FROM activity_log WHERE action IN "
        "('account_review','account_suspend','account_reactivate','policy_updated','category_created',"
        "'category_renamed','category_deleted','report_resolved','report_dismissed') "
        "ORDER BY id DESC LIMIT 80"
    ))
    return 200, {"audit": rows}


ROUTES = [
    ("GET", "/api/admin/overview", overview),
    ("GET", "/api/admin/users", users),
    ("POST", "/api/admin/accounts/{id}/review", review_account),
    ("POST", "/api/admin/users/{id}/suspend", suspend),
    ("GET", "/api/admin/activity", activity),
    ("GET", "/api/admin/audit", admin_audit),
    ("GET", "/api/admin/reports", reports),
    ("POST", "/api/admin/reports/{id}/resolve", resolve_report),
    ("GET", "/api/admin/categories", list_categories),
    ("POST", "/api/admin/categories", create_category),
    ("PATCH", "/api/admin/categories/{id}", update_category),
    ("DELETE", "/api/admin/categories/{id}", delete_category),
    ("GET", "/api/admin/policy", get_policy),
    ("PUT", "/api/admin/policy", update_policy),
    ("GET", "/api/admin/summary", summary),
    ("GET", "/api/admin/export.csv", export_csv),
]
