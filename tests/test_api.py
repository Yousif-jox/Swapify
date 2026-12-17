"""
Swapify - end-to-end API test suite (no third-party dependencies).

Runs against a live server:  python3 tests/test_api.py [base_url]

It walks the real user journeys from the use-case diagrams: registration and
email verification, admin approval, profile, skills, matching, booking, credit
escrow, completion, rating, messaging, favourites, reports and admin settings.
"""
import json
import sys
import urllib.error
import urllib.request
from http.cookiejar import CookieJar

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000").rstrip("/")
PASS, FAIL = [], []


class Client:
    def __init__(self):
        self.jar = CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def call(self, method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(BASE + path, data=data, method=method,
                                     headers={"Content-Type": "application/json"})
        try:
            with self.opener.open(req, timeout=15) as res:
                raw = res.read().decode()
                return res.status, (json.loads(raw) if raw.strip().startswith(("{", "[")) else raw)
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode()
            try:
                return exc.code, json.loads(raw)
            except json.JSONDecodeError:
                return exc.code, raw


def check(name, condition, detail=""):
    if condition:
        PASS.append(name)
        print(f"  PASS  {name}")
    else:
        FAIL.append((name, detail))
        print(f"  FAIL  {name}  {detail}")


def main():
    print("Swapify API end-to-end tests ->", BASE)

    print("\n[1] Public + auth guards")
    anon = Client()
    s, b = anon.call("GET", "/api/health")
    check("health endpoint", s == 200 and b.get("status") == "ok", b)
    s, b = anon.call("GET", "/api/public/landing")
    check("landing data has stats + categories", s == 200 and b["stats"]["skills"] > 0 and len(b["categories"]) == 8)
    s, b = anon.call("GET", "/api/me")
    check("anonymous /api/me blocked with 401", s == 401, s)
    s, b = anon.call("GET", "/api/admin/overview")
    check("admin area blocked for anonymous", s in (401, 403), s)

    print("\n[2] FR1 registration + 6-digit code + domain check")
    reg = Client()
    s, b = reg.call("POST", "/api/auth/register",
                    {"email": "student@gmail.com", "password": "Passw0rd1", "full_name": "Test Outsider"})
    check("non-university email rejected", s == 400 and "aiu.edu.eg" in b["error"], b)
    s, b = reg.call("POST", "/api/auth/register",
                    {"email": "test.demo.2025@aiu.edu.eg", "password": "short", "full_name": "Test Demo"})
    check("weak password rejected", s == 400, b)
    s, b = reg.call("POST", "/api/auth/register",
                    {"email": "test.demo.2025@aiu.edu.eg", "password": "Passw0rd1", "full_name": "Test Demo"})
    code = b.get("demo_code")
    check("registration returns demo verification code", s == 201 and len(str(code)) == 6, b)
    s, b = reg.call("POST", "/api/auth/verify", {"email": "test.demo.2025@aiu.edu.eg", "code": "000000"})
    check("wrong code rejected", s == 400, b)
    s, b = reg.call("POST", "/api/auth/verify", {"email": "test.demo.2025@aiu.edu.eg", "code": code})
    check("correct code -> pending_approval", s == 200 and b["status"] == "pending_approval", b)
    s, b = reg.call("POST", "/api/auth/login", {"email": "test.demo.2025@aiu.edu.eg", "password": "Passw0rd1"})
    check("unapproved account cannot log in", s == 403 and b.get("code") == "pending_approval", b)

    print("\n[3] FR13 admin approval + FR9.1 starting credits")
    admin = Client()
    s, b = admin.call("POST", "/api/auth/login", {"email": "admin@aiu.edu.eg", "password": "Admin@123"})
    check("admin login", s == 200 and b["user"]["role"] == "admin", b)
    s, b = admin.call("GET", "/api/admin/users?status=pending_approval")
    new_user = next((u for u in b["users"] if u["email"] == "test.demo.2025@aiu.edu.eg"), None)
    check("new account appears in the pending queue", s == 200 and new_user is not None)
    s, b = admin.call("POST", f"/api/admin/accounts/{new_user['id']}/review", {"approved": False})
    check("rejection requires a reason", s == 400, b)
    s, b = admin.call("POST", f"/api/admin/accounts/{new_user['id']}/review", {"approved": True})
    check("admin approves the account", s == 200, b)

    student = Client()
    s, b = student.call("POST", "/api/auth/login", {"email": "test.demo.2025@aiu.edu.eg", "password": "Passw0rd1"})
    check("approved student can log in", s == 200, b)
    s, b = student.call("GET", "/api/me")
    check("starting credits granted (3)", s == 200 and b["user"]["credits_available"] == 3, b.get("user"))
    s, b = student.call("GET", "/api/admin/overview")
    check("student blocked from admin overview", s == 403, s)
    student_id = b.get("user", {}).get("id") or new_user["id"]

    print("\n[4] FR2 profile + FR1.6 lockout")
    s, b = student.call("PATCH", "/api/me/profile",
                        {"full_name": "Test Demo", "faculty": "Computer Science", "year": "Year 2",
                         "bio": "Testing Swapify end to end."})
    check("profile saved", s == 200 and b["user"]["faculty"] == "Computer Science", b)
    lock = Client()
    for _ in range(5):
        lock.call("POST", "/api/auth/login", {"email": "test.demo.2025@aiu.edu.eg", "password": "wrong"})
    s, b = lock.call("POST", "/api/auth/login", {"email": "test.demo.2025@aiu.edu.eg", "password": "Passw0rd1"})
    check("5 failed logins lock the account (FR1.6)", s == 423, b)

    print("\n[5] FR3 skills + availability, FR22 policy bounds")
    s, b = student.call("GET", "/api/categories")
    cats = b["categories"]
    check("categories listed", s == 200 and len(cats) == 8)
    s, b = student.call("POST", "/api/skills", {"title": "Test Skill", "category_id": cats[0]["id"],
                                                "credit_cost": 99, "level": "Beginner"})
    check("credit cost outside policy rejected (FR22.2)", s == 400, b)
    s, b = student.call("POST", "/api/skills", {"title": "Intro to Testing", "category_id": cats[0]["id"],
                                                "credit_cost": 2, "level": "Beginner",
                                                "description": "How to test a web app end to end."})
    check("skill created", s == 201, b)
    skill_id = b["id"]
    s, b = student.call("POST", f"/api/skills/{skill_id}/slots", {"weekday": 3, "start_time": "18:00", "duration": 60})
    check("availability slot added", s == 201, b)
    s, b = student.call("POST", f"/api/skills/{skill_id}/slots", {"weekday": 3, "start_time": "18:00"})
    check("duplicate slot rejected", s == 400, b)
    s, b = student.call("GET", "/api/skills/mine")
    check("my skills include slot", s == 200 and b["skills"][0]["availability"], b)

    print("\n[6] FR4 interests + FR6 matching + FR5 search")
    s, b = student.call("POST", "/api/interests", {"title": "Python from Zero"})
    check("interest added", s == 201, b)
    s, b = student.call("GET", "/api/matches")
    check("matching returns ranked teachers", s == 200 and len(b["matches"]) >= 1, b.get("matches"))
    first_teacher = b["matches"][0]["teacher"]["id"] if b["matches"] else None
    s, b = student.call("POST", f"/api/matches/{first_teacher}/dismiss")
    check("match dismissed", s == 200, b)
    s, b = student.call("GET", "/api/matches")
    check("dismissed match hidden", all(m["teacher"]["id"] != first_teacher for m in b["matches"]))
    s, b = student.call("GET", "/api/search?q=python")
    check("partial search hits", s == 200 and b["count"] >= 1, b.get("count"))
    s, b = student.call("GET", "/api/search?q=zzzzz")
    check("no results returns related skills (FR5.4)", s == 200 and b["count"] == 0 and b["related"], b)
    s, b = student.call("GET", "/api/search?category=%d&min_rating=0" % cats[1]["id"])
    check("category filter", s == 200 and all(r["category"] == "Design" for r in b["results"]), b.get("count"))

    print("\n[7] FR7 booking, FR9 escrow, FR20 details")
    s, b = student.call("GET", "/api/search?q=guitar")
    guitar = b["results"][0]
    check("target skill found for booking", s == 200 and guitar["id"] and guitar["slots"], guitar)
    slot = guitar["slots"][0]["starts_at"]
    s, b = student.call("POST", "/api/sessions", {"skill_id": guitar["id"], "starts_at": slot, "topic": "First lesson"})
    check("session requested", s == 201, b)
    session_id = b["id"]
    s, b = student.call("POST", "/api/sessions", {"skill_id": guitar["id"], "starts_at": slot, "topic": "dup"})
    check("double booking blocked (FR7.3)", s in (400, 409), b)
    s, b = student.call("POST", f"/api/sessions/{session_id}/accept")
    check("learner cannot accept own request", s == 403, s)

    owner = Client()
    s, b = owner.call("POST", "/api/auth/login",
                      {"email": guitar["teacher"]["email"], "password": "Student@123"})
    check("teacher login", s == 200, b)
    s, b = owner.call("GET", "/api/wallet")
    before = b["balance"]
    s, b = owner.call("POST", f"/api/sessions/{session_id}/accept")
    check("teacher accepts request", s == 200, b)
    s, b = student.call("GET", "/api/wallet")
    check("credits reserved on accept (FR9.2)", s == 200 and b["reserved"] >= 2, b)
    s, b = owner.call("PATCH", f"/api/sessions/{session_id}/details",
                      {"meeting_link": "https://meet.jit.si/swapify-test"})
    check("teacher adds meeting link (FR20.1)", s == 200, b)
    s, b = student.call("GET", f"/api/sessions/{session_id}")
    check("learner sees the link", s == 200 and "jit.si" in b["session"]["meeting_link"], b["session"])
    s, b = student.call("POST", f"/api/sessions/{session_id}/confirm")
    check("cannot confirm before the end time (FR11.1)", s == 400, b)

    print("\n[8] FR17 messaging + blocking")
    s, b = student.call("POST", f"/api/messages/{session_id}", {"body": "Hi! Looking forward to the lesson."})
    check("message sent", s == 201, b)
    s, b = owner.call("GET", f"/api/messages/{session_id}")
    check("teacher reads the thread", s == 200 and len(b["messages"]) == 1, b)
    s, b = owner.call("GET", "/api/messages/threads")
    check("thread list for teacher", s == 200 and len(b["threads"]) >= 1, b.get("threads"))
    s, b = owner.call("POST", f"/api/users/{student_id}/block", {})
    check("teacher blocks learner (FR17.3)", s == 200, b)
    s, b = student.call("POST", f"/api/messages/{session_id}", {"body": "hello again"})
    check("blocked user cannot message", s == 403, b)
    s, b = owner.call("DELETE", f"/api/users/{student_id}/block")
    check("unblock works", s == 200, b)

    print("\n[9] FR18 favourites")
    s, b = student.call("POST", f"/api/favorites/{guitar['teacher']['id']}", {})
    check("favorite added", s == 201, b)
    s, b = student.call("GET", "/api/favorites")
    check("favorites list has rating + next slot", s == 200 and b["favorites"] and "next_slot" in b["favorites"][0], b)
    s, b = student.call("DELETE", f"/api/favorites/{guitar['teacher']['id']}")
    check("favorite removed", s == 200, b)

    print("\n[10] FR9.4 credit check blocks a booking")
    s, b = student.call("GET", "/api/search?q=react")
    pricey = b["results"][0]
    s, b = student.call("POST", "/api/sessions", {"skill_id": pricey["id"],
                                                  "starts_at": pricey["slots"][0]["starts_at"], "topic": "Hooks"})
    check("booking blocked when credits are too low (FR9.4)", s == 400 and "credits" in b.get("error", "").lower(), b)

    print("\n[11] FR12 rating + FR16 reputation")
    learner = Client()
    s, b = learner.call("POST", "/api/auth/login",
                        {"email": "mohammed.abdelhamid.2025@aiu.edu.eg", "password": "Student@123"})
    check("seeded learner login", s == 200, b)
    s, b = learner.call("GET", "/api/sessions?scope=past")
    open_ratings = [x for x in b["sessions"] if x["status"] == "completed" and x["role"] == "learner" and not x["rated"]]
    check("completed sessions awaiting a rating are listed", s == 200 and len(open_ratings) >= 1, b.get("counts"))
    target = open_ratings[0]
    s, b = learner.call("POST", f"/api/sessions/{target['id']}/rate", {"stars": 6})
    check("rating outside 1-5 rejected", s == 400, b)
    s, b = learner.call("POST", f"/api/sessions/{target['id']}/rate",
                        {"stars": 5, "review": "Excellent session, very clear explanations."})
    check("rating saved and reputation recalculated", s == 200 and b.get("reputation") is not None, b)
    s, b = learner.call("POST", f"/api/sessions/{target['id']}/rate", {"stars": 4})
    check("second rating refused (FR12.3)", s == 400, b)
    s, b = learner.call("GET", f"/api/users/{target['teacher']['id']}")
    check("reputation visible on the public profile (FR16.2)", s == 200 and b["profile"]["user"]["rating_count"] >= 1, b)

    print("\n[12] FR15 reports + admin resolution + credit adjustment")
    s, b = student.call("POST", "/api/reports", {"target_type": "user", "target_user_id": guitar["teacher"]["id"],
                                                 "reason": "Late start", "details": "Started 15 minutes late."})
    check("report submitted", s == 201, b)
    report_id = b["id"]
    s, b = admin.call("GET", "/api/admin/reports?status=open")
    check("admin sees open report", s == 200 and any(r["id"] == report_id for r in b["reports"]), b.get("counts"))
    s, b = admin.call("POST", f"/api/admin/reports/{report_id}/resolve",
                      {"decision": "resolved", "resolution": "Talked to the teacher, apology issued.", "credit_delta": 1})
    check("report resolved with credit adjustment", s == 200, b)

    print("\n[13] FR21 categories + FR22 policy + FR23 reports")
    s, b = admin.call("POST", "/api/admin/categories", {"name": "Testing", "icon": "sparkles"})
    check("category created", s == 201, b)
    cat_id = b.get("id")
    s, b = admin.call("PATCH", f"/api/admin/categories/{cat_id}", {"name": "Quality Assurance"})
    check("category renamed", s == 200, b)
    s, b = admin.call("DELETE", f"/api/admin/categories/{cats[0]['id']}")
    check("category in use cannot be deleted (FR21.2)", s == 400, b)
    s, b = admin.call("DELETE", f"/api/admin/categories/{cat_id}")
    check("unused category deleted", s == 200, b)
    s, b = admin.call("PUT", "/api/admin/policy",
                      {"starting_credits": 4, "min_credit_cost": 5, "max_credit_cost": 2})
    check("invalid policy bounds rejected (FR22.2)", s == 400, b)
    s, b = admin.call("PUT", "/api/admin/policy",
                      {"starting_credits": 4, "min_credit_cost": 1, "max_credit_cost": 10})
    check("policy updated", s == 200 and b["policy"]["starting_credits"] == 4, b)
    s, b = admin.call("GET", "/api/admin/summary")
    check("summary report generated", s == 200 and b["summary"]["registrations"] >= 1, b.get("summary"))
    s, b = admin.call("GET", "/api/admin/export.csv")
    check("CSV export returns a file", s == 200 and "Metric" in str(b), str(b)[:120])
    s, b = admin.call("GET", "/api/admin/overview")
    check("admin dashboard metrics", s == 200 and b["students"] >= 12 and "activity_series" in b, list(b)[:8])
    s, b = admin.call("GET", "/api/admin/activity")
    check("activity log readable", s == 200 and b["activity"], b.get("activity", [])[:1])

    print("\n[14] FR14.3 suspend / reactivate")
    s, b = admin.call("POST", f"/api/admin/users/{student_id}/suspend", {"suspended": True})
    check("account suspended", s == 200, b)
    blocked = Client()
    s, b = blocked.call("POST", "/api/auth/login", {"email": "test.demo.2025@aiu.edu.eg", "password": "Passw0rd1"})
    check("suspended account cannot log in", s == 403 and b.get("code") == "suspended", b)
    s, b = admin.call("POST", f"/api/admin/users/{student_id}/suspend", {"suspended": False})
    check("account reactivated", s == 200, b)

    print("\n[15] FR1.5 password reset + FR19 settings")
    s, b = student.call("POST", "/api/auth/forgot", {"email": "test.demo.2025@aiu.edu.eg"})
    token = b.get("demo_token")
    check("reset token issued", s == 200 and token, b)
    s, b = student.call("POST", "/api/auth/reset", {"token": token, "password": "NewPass123"})
    check("password reset", s == 200, b)
    fresh = Client()
    s, b = fresh.call("POST", "/api/auth/login",
                      {"email": "test.demo.2025@aiu.edu.eg", "password": "NewPass123"})
    check("login with the new password", s == 200, b)
    student = fresh
    s, b = student.call("PATCH", "/api/me/settings", {"email_notifications": False})
    check("email notifications toggled", s == 200, b)
    s, b = student.call("POST", "/api/me/password", {"current_password": "wrong", "new_password": "Another123"})
    check("password change needs the current password (FR19.1)", s == 400, b)

    print("\n[16] FR19.3 delete account guard")
    s, b = student.call("DELETE", "/api/me")
    check("cannot delete with pending sessions", s == 400, b)

    print("\n[17] FR7.4 cancellation + FR10.3 refund of reserved credits")
    s, b = student.call("POST", f"/api/sessions/{session_id}/cancel", {"reason": "Schedule clash"})
    check("accepted session cancelled 12h+ before start", s == 200, b)
    s, b = student.call("GET", "/api/wallet")
    check("reserved credits released after cancellation", s == 200 and b["reserved"] == 0, b)

    print("\n" + "=" * 60)
    print(f"PASSED {len(PASS)}   FAILED {len(FAIL)}")
    for name, detail in FAIL:
        print("  FAILED:", name, str(detail)[:200])
    return 1 if FAIL else 0


if __name__ == "__main__":
    sys.exit(main())
