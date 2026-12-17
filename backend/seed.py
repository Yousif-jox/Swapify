"""
Swapify - demo data.

Creates a realistic AIU dataset: the six project members as real accounts plus
extra students, 8 categories, 20+ skills with availability, sessions in every
state, a consistent credit ledger, ratings, badges, messages, favorites,
complaints and accounts waiting for admin approval.

    python3 backend/seed.py --reset
"""
import os
import random
import sys
from datetime import timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import core  # noqa: E402
import db  # noqa: E402
import routes_skills  # noqa: E402

random.seed(251)

STUDENT_PASSWORD = "Student@123"
ADMIN_PASSWORD = "Admin@123"

CATEGORIES = [
    ("Programming", "code"), ("Design", "palette"), ("Languages", "globe"), ("Mathematics", "sigma"),
    ("Music", "music"), ("Business", "briefcase"), ("Photography", "camera"), ("Writing", "pen"),
]

PEOPLE = [
    # name, email, faculty, year, bio, role
    ("Ahmed Walid Ahmed", "ahmed.fayad.2025@aiu.edu.eg", "Computer Science", "Year 3",
     "Team lead on Swapify. I teach Python the way I wish someone taught me: small steps, real projects.", "student"),
    ("Yousif Emad Hassan", "yousif.saad.2025@aiu.edu.eg", "Computer Science", "Year 3",
     "Product owner by day, Figma addict by night. I care about interfaces that feel obvious.", "student"),
    ("Nader Elsayed Elsadat", "nader.elsayed.2025@aiu.edu.eg", "Computer Science", "Year 3",
     "Maths tutor for two years. If you hate calculus, you probably had the wrong explanation.", "student"),
    ("Mostafa Ibrahem Hasona", "mostafa.hasona@aiu.edu.eg", "Computer Science", "Year 4",
     "Flutter developer and part-time guitarist. I like turning ideas into apps in a weekend.", "student"),
    ("Mohammed Mohammed Ali", "mohammed.abdelhamid.2025@aiu.edu.eg", "Computer Science", "Year 3",
     "I run the messaging module on Swapify. Happy to practise English or debug your code with you.", "student"),
    ("Mohamed Gaber Hanafy", "Mohamed.hanafy.2025@aiu.edu.eg", "Computer Science", "Year 3",
     "Design tools nerd: Photoshop, Premiere, Figma. I can make your project look expensive.", "student"),
    ("Mariam Khaled Fouad", "mariam.khaled.2025@aiu.edu.eg", "Languages", "Year 2",
     "Half Spanish by heart. DELE B2 certified, teaching beginners since school.", "student"),
    ("Omar Tarek Sabry", "omar.tarek.2025@aiu.edu.eg", "Computer Science", "Year 4",
     "React + Node freelancer. I have shipped 6 dashboards and 1 very large mistake.", "student"),
    ("Salma Nabil Rashad", "salma.nabil.2025@aiu.edu.eg", "Business Administration", "Year 3",
     "Growth intern at a Cairo startup. I teach marketing that actually converts.", "student"),
    ("Karim Adel Mansour", "karim.adel.2025@aiu.edu.eg", "Engineering", "Year 2",
     "Conservatory-trained violinist. First lesson is always about holding the bow properly.", "student"),
    ("Hana Youssef Amin", "hana.youssef.2025@aiu.edu.eg", "Computer Science", "Year 2",
     "Statistics TA. I make probability intuitive with dice, cards and bad jokes.", "student"),
    ("Ziad Fathy Helmy", "ziad.fathy.2025@aiu.edu.eg", "Mass Communication", "Year 4",
     "Freelance photographer, 4 years of weddings and product shoots on the North Coast.", "student"),
    ("Aya Hossam Eldin", "aya.hossam.2025@aiu.edu.eg", "Computer Science", "Year 1",
     "First year CS student. Learning Python and React, teaching nothing yet.", "student"),
]

SKILLS = [
    # title, category, level, cost, description, owner email
    ("Python from Zero", "Programming", "Beginner", 3,
     "Six hands-on weeks: variables, loops, functions, files and a small project. Bring a laptop; no prior coding needed.", "ahmed.fayad.2025@aiu.edu.eg"),
    ("Data Structures Crash Course", "Programming", "Intermediate", 4,
     "Arrays, linked lists, stacks, queues, trees and graphs, each with a coding exercise and a mock interview question.", "ahmed.fayad.2025@aiu.edu.eg"),
    ("Git and GitHub for Teams", "Programming", "Beginner", 2,
     "Branches, pull requests, merge conflicts and code review - the workflow your graduation project needs.", "ahmed.fayad.2025@aiu.edu.eg"),
    ("UI/UX with Figma", "Design", "Beginner", 3,
     "Wireframes, auto-layout, components and a clickable prototype you can put in your portfolio the same day.", "yousif.saad.2025@aiu.edu.eg"),
    ("Design Systems in Figma", "Design", "Advanced", 4,
     "Variables, tokens, variants and handoff. For students who already know the basics and want production quality.", "yousif.saad.2025@aiu.edu.eg"),
    ("Calculus I Problem Solving", "Mathematics", "Beginner", 2,
     "Limits, derivatives and integration drilled with past AIU midterms. We solve, you explain back to me.", "nader.elsayed.2025@aiu.edu.eg"),
    ("Linear Algebra for CS", "Mathematics", "Intermediate", 3,
     "Vectors, matrices and eigenvalues explained through graphics and machine-learning examples.", "nader.elsayed.2025@aiu.edu.eg"),
    ("Flutter: First App", "Programming", "Beginner", 4,
     "Widgets, state, navigation and a Firebase-backed to-do app you build with me over 3 sessions.", "mostafa.hasona@aiu.edu.eg"),
    ("Guitar for Absolute Beginners", "Music", "Beginner", 2,
     "Chords, strumming patterns and your first song. I have two acoustic guitars, so you can come empty-handed.", "mostafa.hasona@aiu.edu.eg"),
    ("English Conversation Practice", "Languages", "Intermediate", 2,
     "One hour of pure speaking about topics you choose. I correct gently and send you a note of new words after.", "mohammed.abdelhamid.2025@aiu.edu.eg"),
    ("Technical Writing for Engineers", "Writing", "Intermediate", 3,
     "Reports, documentation and READMEs that people actually read. We rewrite your own project docs together.", "mohammed.abdelhamid.2025@aiu.edu.eg"),
    ("Photoshop Retouching", "Design", "Beginner", 3,
     "Layers, masks, curves and skin retouching on real photos. You leave with 3 edited images.", "Mohamed.hanafy.2025@aiu.edu.eg"),
    ("Video Editing in Premiere Pro", "Design", "Intermediate", 4,
     "Cuts, transitions, colour and sound. We edit a 60-second reel of your own footage from scratch.", "Mohamed.hanafy.2025@aiu.edu.eg"),
    ("Spanish for Travellers", "Languages", "Beginner", 2,
     "Survival Spanish: greetings, ordering, directions and small talk, with a native-style accent drill each session.", "mariam.khaled.2025@aiu.edu.eg"),
    ("React Fundamentals", "Programming", "Beginner", 4,
     "Components, props, state, hooks and fetching an API. We finish with a live portfolio page.", "omar.tarek.2025@aiu.edu.eg"),
    ("Node and REST APIs", "Programming", "Intermediate", 4,
     "Routing, validation, auth and database access - build the backend of your graduation project with me.", "omar.tarek.2025@aiu.edu.eg"),
    ("Digital Marketing that Converts", "Business", "Beginner", 3,
     "Positioning, content calendars, paid ads and the metrics that matter for a small online store.", "salma.nabil.2025@aiu.edu.eg"),
    ("Pitch Deck Workshop", "Business", "Intermediate", 3,
     "We build and rehearse a 5-minute investor pitch for your startup idea, with live feedback.", "salma.nabil.2025@aiu.edu.eg"),
    ("Violin Basics", "Music", "Beginner", 3,
     "Posture, bow hold, first position and a simple piece. Instrument required after the second session.", "karim.adel.2025@aiu.edu.eg"),
    ("Statistics and Probability", "Mathematics", "Intermediate", 3,
     "Distributions, hypothesis testing and regression, taught with Python notebooks and exam-style questions.", "hana.youssef.2025@aiu.edu.eg"),
    ("Portrait Photography", "Photography", "Beginner", 3,
     "Light, framing, posing and editing. We shoot a real portrait session on campus together.", "ziad.fathy.2025@aiu.edu.eg"),
    ("Arabic Calligraphy (Ruqaa)", "Writing", "Beginner", 2,
     "Pen angle, letter forms and a finished piece you can frame. Materials provided for the first session.", "Mohamed.hanafy.2025@aiu.edu.eg"),
]

AVAILABILITY = {
    "Python from Zero": [(0, "18:00"), (2, "18:00"), (5, "11:00")],
    "Data Structures Crash Course": [(1, "19:00"), (3, "19:00")],
    "Git and GitHub for Teams": [(4, "17:00"), (6, "12:00")],
    "UI/UX with Figma": [(0, "16:00"), (2, "16:00"), (4, "16:00")],
    "Design Systems in Figma": [(1, "17:30"), (3, "17:30")],
    "Calculus I Problem Solving": [(0, "20:00"), (2, "20:00")],
    "Linear Algebra for CS": [(1, "20:00"), (5, "14:00")],
    "Flutter: First App": [(1, "18:00"), (4, "18:00")],
    "Guitar for Absolute Beginners": [(6, "15:00"), (6, "16:30")],
    "English Conversation Practice": [(0, "19:00"), (3, "19:00"), (6, "10:00")],
    "Technical Writing for Engineers": [(2, "17:00"), (5, "13:00")],
    "Photoshop Retouching": [(1, "15:00"), (4, "15:00")],
    "Video Editing in Premiere Pro": [(3, "15:00"), (6, "17:00")],
    "Spanish for Travellers": [(0, "17:00"), (2, "17:00")],
    "React Fundamentals": [(1, "16:00"), (3, "16:00"), (5, "16:00")],
    "Node and REST APIs": [(2, "19:00"), (4, "19:00")],
    "Digital Marketing that Converts": [(0, "13:00"), (3, "13:00")],
    "Pitch Deck Workshop": [(5, "15:00")],
    "Violin Basics": [(2, "18:30"), (6, "11:00")],
    "Statistics and Probability": [(1, "14:00"), (4, "14:00")],
    "Portrait Photography": [(6, "09:00"), (6, "16:00")],
    "Arabic Calligraphy (Ruqaa)": [(3, "18:00"), (5, "18:00")],
}

REVIEWS = [
    (5, "Explained loops and functions in a way that finally clicked. Patient and very organised."),
    (5, "Came with a plan, a slide deck and exercises. Left with my first working script."),
    (4, "Great session, we moved fast. Would like a little more time on exercises next time."),
    (5, "Best two hours I have spent this semester. The mock interview questions were spot on."),
    (4, "Very helpful and friendly. The notes sent afterwards were really useful."),
    (5, "Genuinely made calculus bearable. We solved five past exam questions together."),
    (4, "Good explanations and lots of practice. Recording was a nice bonus."),
    (3, "Useful content but we started 10 minutes late and had to rush the end."),
    (5, "Turned my messy Figma file into something portfolio-ready."),
    (5, "She corrected my pronunciation without making me feel silly. Booking again."),
]


def run(force=False):
    db.init_db()
    conn = db.connect()
    existing = conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"]
    if existing and not force:
        print(f"Seed skipped: {existing} users already exist (use --reset to rebuild).")
        conn.close()
        return
    if force:
        for table in ("credit_tx", "ratings", "messages", "notifications", "reports", "badges",
                      "dismissed_matches", "favorites", "blocks", "sessions", "availability",
                      "interests", "skills", "categories", "activity_log", "verification_codes",
                      "reset_tokens", "auth_tokens", "email_outbox", "users"):
            conn.execute(f"DELETE FROM {table}")
        conn.commit()

    now = core.now()

    # ---------------------------------------------------------------- categories
    for name, icon in CATEGORIES:
        conn.execute("INSERT OR IGNORE INTO categories(name, icon, active) VALUES (?,?,1)", (name, icon))
    cats = {r["name"]: r["id"] for r in conn.execute("SELECT id, name FROM categories")}

    # --------------------------------------------------------------------- users
    ids = {}
    for name, email, faculty, year, bio, role in PEOPLE:
        cur = conn.execute(
            "INSERT INTO users(email, password_hash, full_name, faculty, year, bio, avatar_color, role, status, "
            "email_verified, credits_available, credits_reserved, created_at) VALUES (?,?,?,?,?,?,?,?, 'active', 1, 0, 0, ?)",
            (email, core.hash_password(STUDENT_PASSWORD), name, faculty, year, bio,
             core.avatar_color(name), role, core.iso(now - timedelta(days=random.randint(20, 90)))),
        )
        ids[email] = cur.lastrowid

    # admin account
    admin_email = "admin@aiu.edu.eg"
    cur = conn.execute(
        "INSERT INTO users(email, password_hash, full_name, faculty, year, bio, avatar_color, role, status, "
        "email_verified, credits_available, credits_reserved, created_at) VALUES (?,?,?,?,?,?,?, 'admin','active',1,0,0,?)",
        (admin_email, core.hash_password(ADMIN_PASSWORD), "Dr. Hala Mostafa", "Student Affairs", "Admin",
         "Platform administrator at the Faculty of Computer Science and Engineering.",
         core.avatar_color("Hala Mostafa"), core.iso(now - timedelta(days=120))),
    )
    admin_id = cur.lastrowid

    # accounts waiting for approval + one unverified
    for name, email, days in [("Yara Sameh Fouad", "yara.sameh.2025@aiu.edu.eg", 1),
                              ("Tarek Magdy Aly", "tarek.magdy.2025@aiu.edu.eg", 2)]:
        conn.execute(
            "INSERT INTO users(email, password_hash, full_name, faculty, year, bio, avatar_color, role, status, "
            "email_verified, created_at) VALUES (?,?,?,?,?,?,?, 'student','pending_approval',1,?)",
            (email, core.hash_password(STUDENT_PASSWORD), name, "Computer Science", "Year 1",
             "New student on campus.", core.avatar_color(name), core.iso(now - timedelta(days=days))),
        )
    conn.execute(
        "INSERT INTO users(email, password_hash, full_name, faculty, year, role, status, created_at) "
        "VALUES (?,?,?,?,?, 'student','pending_email',?)",
        ("nour.hassan.2025@aiu.edu.eg", core.hash_password(STUDENT_PASSWORD), "Nour Hassan Ibrahim",
         "Computer Science", "Year 1", core.iso(now - timedelta(hours=3))),
    )

    # -------------------------------------------------------------------- skills
    skill_ids = {}
    for title, category, level, cost, description, owner in SKILLS:
        cur = conn.execute(
            "INSERT INTO skills(teacher_id, title, category_id, level, description, credit_cost, active, created_at) "
            "VALUES (?,?,?,?,?,?,1,?)",
            (ids[owner], title, cats[category], level, description, cost,
             core.iso(now - timedelta(days=random.randint(5, 60)))),
        )
        skill_ids[title] = cur.lastrowid
        pattern = AVAILABILITY.get(title, [])
        for weekday, start in pattern:
            conn.execute("INSERT INTO availability(skill_id, weekday, start_time, duration) VALUES (?,?,?,60)",
                         (cur.lastrowid, weekday, start))
        # most teachers keep a second weekly time so the booking calendar looks real
        if pattern and len(pattern) < 3:
            weekday, start = pattern[0]
            alt = "20:00" if start != "20:00" else "17:30"
            conn.execute("INSERT INTO availability(skill_id, weekday, start_time, duration) VALUES (?,?,?,60)",
                         (cur.lastrowid, (weekday + 2) % 7, alt))

    # ----------------------------------------------------------------- interests
    interest_map = {
        "mohammed.abdelhamid.2025@aiu.edu.eg": [("Guitar for Absolute Beginners", "Music"),
                                                ("React Fundamentals", "Programming"),
                                                ("Spanish for Travellers", "Languages")],
        "nader.elsayed.2025@aiu.edu.eg": [("Python from Zero", "Programming"),
                                          ("Violin Basics", "Music")],
        "aya.hossam.2025@aiu.edu.eg": [("Python from Zero", "Programming"), ("UI/UX with Figma", "Design")],
        "mariam.khaled.2025@aiu.edu.eg": [("English Conversation Practice", "Languages")],
    }
    for email, items in interest_map.items():
        for title, cat in items:
            conn.execute("INSERT INTO interests(learner_id, title, category_id, created_at) VALUES (?,?,?,?)",
                         (ids[email], title, cats[cat], core.iso(now - timedelta(days=random.randint(1, 10)))))

    conn.commit()

    # ----------------------------------------------------------------- sessions
    def book(learner_email, skill_title, when_offset_days, status, topic, cost=None, link="", location=""):
        skill = conn.execute("SELECT * FROM skills WHERE id = ?", (skill_ids[skill_title],)).fetchone()
        start = (now + timedelta(days=when_offset_days)).replace(hour=18, minute=0, second=0, microsecond=0)
        cur = conn.execute(
            "INSERT INTO sessions(skill_id, learner_id, teacher_id, starts_at, duration, topic, status, credit_cost, "
            "meeting_link, location, created_at, responded_at) VALUES (?,?,?,?,60,?,?,?,?,?,?,?)",
            (skill["id"], ids[learner_email], skill["teacher_id"], core.iso(start), topic, status,
             cost if cost is not None else skill["credit_cost"], link, location,
             core.iso(start - timedelta(days=2)), core.iso(start - timedelta(days=1)) if status != "requested" else None),
        )
        return cur.lastrowid, skill, start

    completed_plan = [
        ("mohammed.abdelhamid.2025@aiu.edu.eg", "UI/UX with Figma", -18),
        ("mohammed.abdelhamid.2025@aiu.edu.eg", "UI/UX with Figma", -9),
        ("mohammed.abdelhamid.2025@aiu.edu.eg", "Calculus I Problem Solving", -12),
        ("nader.elsayed.2025@aiu.edu.eg", "Python from Zero", -15),
        ("nader.elsayed.2025@aiu.edu.eg", "Python from Zero", -6),
        ("aya.hossam.2025@aiu.edu.eg", "Python from Zero", -4),
        ("aya.hossam.2025@aiu.edu.eg", "UI/UX with Figma", -3),
        ("mariam.khaled.2025@aiu.edu.eg", "English Conversation Practice", -7),
        ("aya.hossam.2025@aiu.edu.eg", "React Fundamentals", -2),
        ("mohammed.abdelhamid.2025@aiu.edu.eg", "Guitar for Absolute Beginners", -5),
        ("salma.nabil.2025@aiu.edu.eg", "Statistics and Probability", -8),
        ("mohammed.abdelhamid.2025@aiu.edu.eg", "Video Editing in Premiere Pro", -4),
        ("mohammed.abdelhamid.2025@aiu.edu.eg", "Statistics and Probability", -7),
    ]
    completed = []
    for learner, title, delta in completed_plan:
        sid, skill, start = book(learner, title, delta, "completed", "Practice session", location="Library room 2B")
        completed.append((sid, skill, learner, start))

    # accepted upcoming
    upcoming = [
        ("mohammed.abdelhamid.2025@aiu.edu.eg", "Guitar for Absolute Beginners", 2, "Chords for a first song"),
        ("mohammed.abdelhamid.2025@aiu.edu.eg", "React Fundamentals", 4, "Hooks and fetching data"),
        ("aya.hossam.2025@aiu.edu.eg", "UI/UX with Figma", 3, "Auto layout and components"),
        ("nader.elsayed.2025@aiu.edu.eg", "Python from Zero", 5, "Functions and files"),
        ("mariam.khaled.2025@aiu.edu.eg", "Violin Basics", 6, "First position"),
    ]
    accepted = []
    for learner, title, delta, topic in upcoming:
        sid, skill, start = book(learner, title, delta, "accepted", topic,
                                 link="https://meet.jit.si/swapify-" + str(random.randint(1000, 9999)))
        accepted.append((sid, skill, learner, start))

    # pending requests (teacher = Ahmed sees them in My Sessions)
    requested = [
        ("aya.hossam.2025@aiu.edu.eg", "Data Structures Crash Course", 7, "Trees and traversal"),
        ("aya.hossam.2025@aiu.edu.eg", "Python from Zero", 8, "Loops and lists"),
        ("mariam.khaled.2025@aiu.edu.eg", "Technical Writing for Engineers", 7, "README for my project"),
    ]
    pending = []
    for learner, title, delta, topic in requested:
        sid, skill, start = book(learner, title, delta, "requested", topic)
        pending.append((sid, skill, learner, start))

    # other states
    book("aya.hossam.2025@aiu.edu.eg", "Violin Basics", -10, "cancelled", "Intro lesson")
    book("nader.elsayed.2025@aiu.edu.eg", "Guitar for Absolute Beginners", -14, "declined", "Chords")

    conn.commit()

    # ----------------------------------------------------------- credit ledger
    starting = 3
    teacher_earnings = {}
    learner_spend = {}
    reserved_by_learner = {}

    for email in ids:
        core.grant_starting_credits(conn, ids[email], starting, "Welcome credits (pilot policy)")

    for sid, skill, learner_email, start in completed:
        learner_id = ids[learner_email]
        conn.execute(
            "INSERT INTO credit_tx(user_id, session_id, type, amount, note, created_at) VALUES (?,?,?,?,?,?)",
            (learner_id, sid, "reserve", -skill["credit_cost"], "Reserved for a booked session", core.iso(start - timedelta(days=2))),
        )
        learner_spend[learner_email] = learner_spend.get(learner_email, 0) + skill["credit_cost"]
        conn.execute(
            "INSERT INTO credit_tx(user_id, session_id, type, amount, note, created_at) VALUES (?,?,?,?,?,?)",
            (skill["teacher_id"], sid, "earn", skill["credit_cost"], "Earned from a completed session", core.iso(start)),
        )
        teacher_earnings[skill["teacher_id"]] = teacher_earnings.get(skill["teacher_id"], 0) + skill["credit_cost"]

    for sid, skill, learner_email, start in accepted:
        learner_id = ids[learner_email]
        conn.execute(
            "INSERT INTO credit_tx(user_id, session_id, type, amount, note, created_at) VALUES (?,?,?,?,?,?)",
            (learner_id, sid, "reserve", -skill["credit_cost"], "Reserved for a booked session", core.iso(now - timedelta(days=1))),
        )
        learner_spend[learner_email] = learner_spend.get(learner_email, 0) + skill["credit_cost"]
        reserved_by_learner[learner_email] = reserved_by_learner.get(learner_email, 0) + skill["credit_cost"]

    email_by_id = {v: k for k, v in ids.items()}
    for user_id, email in email_by_id.items():
        earned = teacher_earnings.get(user_id, 0)
        spent = learner_spend.get(email, 0)
        reserved = reserved_by_learner.get(email, 0)
        # completed sessions were settled: money left the learner, reached the teacher
        settled = spent - reserved
        available = starting + earned - settled - reserved
        floor = 8  # pilot students keep a working balance to book with
        if available < floor:
            core.grant_starting_credits(conn, user_id, floor - available, "Pilot stipend credit")
            available = floor
        conn.execute("UPDATE users SET credits_available = ?, credits_reserved = ? WHERE id = ?",
                     (available, reserved, user_id))

    # --------------------------------------------------------------- ratings
    unrated = {completed[-1][0], completed[-2][0]}  # left open so a rating can be demoed live
    for idx, (sid, skill, learner_email, start) in enumerate(completed):
        conn.execute("UPDATE users SET taught_count = taught_count + 1 WHERE id = ?", (skill["teacher_id"],))
        if sid in unrated:
            conn.execute("UPDATE sessions SET rated = 0, learner_confirmed = 1, teacher_confirmed = 1 WHERE id = ?", (sid,))
            core.notify(conn, ids[learner_email], "rating", "How was your session?",
                        f"Rate {email_by_id.get(skill['teacher_id'], 'your teacher')} to help other students choose.",
                        f"#/sessions/{sid}")
            continue
        stars, review = REVIEWS[idx % len(REVIEWS)]
        conn.execute(
            "INSERT OR IGNORE INTO ratings(session_id, rater_id, ratee_id, stars, review, created_at) "
            "VALUES (?,?,?,?,?,?)",
            (sid, ids[learner_email], skill["teacher_id"], stars, review, core.iso(start + timedelta(hours=3))),
        )
        conn.execute("UPDATE sessions SET rated = 1, learner_confirmed = 1, teacher_confirmed = 1 WHERE id = ?", (sid,))

    for user in conn.execute("SELECT id FROM users WHERE role = 'student'").fetchall():
        core.recalc_reputation(conn, user["id"])
        core.evaluate_badges(conn, user["id"])

    # ------------------------------------------------------------ notifications
    for sid, skill, learner_email, start in pending:
        core.notify(conn, skill["teacher_id"], "request", "New session request",
                    f"{email_by_id[ids[learner_email]]} wants to learn {skill['title']}.",
                    f"#/sessions/{sid}")

    core.notify(conn, ids["mohammed.abdelhamid.2025@aiu.edu.eg"], "session", "Session completed",
                "Both sides confirmed. Rate your teacher to help other students.", "#/sessions/1")
    core.notify(conn, ids["ahmed.fayad.2025@aiu.edu.eg"], "badge", "New badge: Rising Mentor",
                "You have completed 5 teaching sessions. Keep going!", "#/profile/me")
    core.notify(conn, admin_id, "admin", "New account awaiting verification",
                "2 accounts verified their email and need approval.", "#/admin/accounts")

    # --------------------------------------------------------------- messages
    sid, skill, learner_email, start = accepted[0]
    thread = [
        (ids["mohammed.abdelhamid.2025@aiu.edu.eg"], "Hi! I have zero experience - should I bring anything to the first session?",
         -2, False),
        (skill["teacher_id"], "Just yourself. I have two guitars here, so no need to buy one yet.", -2, True),
        (ids["mohammed.abdelhamid.2025@aiu.edu.eg"], "Perfect. I would love to learn a song by the end of the month.",
         -1, True),
    ]
    for sender, body, delta_hours, read in thread:
        recipient = skill["teacher_id"] if sender != skill["teacher_id"] else ids["mohammed.abdelhamid.2025@aiu.edu.eg"]
        conn.execute(
            "INSERT INTO messages(session_id, sender_id, recipient_id, body, is_read, created_at) VALUES (?,?,?,?,?,?)",
            (sid, sender, recipient, body, 1 if read else 0, core.iso(now + timedelta(hours=delta_hours))),
        )

    # -------------------------------------------------------------- favorites
    for learner, teacher in [("mohammed.abdelhamid.2025@aiu.edu.eg", "mostafa.hasona@aiu.edu.eg"),
                             ("mohammed.abdelhamid.2025@aiu.edu.eg", "omar.tarek.2025@aiu.edu.eg"),
                             ("nader.elsayed.2025@aiu.edu.eg", "ahmed.fayad.2025@aiu.edu.eg"),
                             ("aya.hossam.2025@aiu.edu.eg", "yousif.saad.2025@aiu.edu.eg")]:
        conn.execute("INSERT OR IGNORE INTO favorites(learner_id, teacher_id, created_at) VALUES (?,?,?)",
                     (ids[learner], ids[teacher], core.now_iso()))

    # ------------------------------------------------------- dismissed matches
    conn.execute("INSERT OR IGNORE INTO dismissed_matches(learner_id, teacher_id, created_at) VALUES (?,?,?)",
                 (ids["mohammed.abdelhamid.2025@aiu.edu.eg"], ids["karim.adel.2025@aiu.edu.eg"], core.now_iso()))

    # ----------------------------------------------------------------- reports
    report_rows = [
        (ids["aya.hossam.2025@aiu.edu.eg"], "session", ids["nader.elsayed.2025@aiu.edu.eg"], None,
         "Teacher did not attend", "Waited 20 minutes on the meeting link and nobody joined.", "open", "", 0),
        (ids["mariam.khaled.2025@aiu.edu.eg"], "user", ids["ziad.fathy.2025@aiu.edu.eg"], None,
         "Rude message", "The reply to my booking request was unprofessional.", "open", "", 0),
        (ids["nader.elsayed.2025@aiu.edu.eg"], "session", ids["aya.hossam.2025@aiu.edu.eg"], None,
         "Late cancellation", "Cancelled one hour before the session started.", "resolved",
         "Checked the log; the learner cancelled 14 hours early, within policy. No credits changed.", 0),
    ]
    for reporter, ttype, target, session_ref, reason, details, status, resolution, delta in report_rows:
        conn.execute(
            "INSERT INTO reports(reporter_id, target_type, target_user_id, session_id, reason, details, status, "
            "resolution, credit_delta, created_at, resolved_at, resolved_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (reporter, ttype, target, session_ref, reason, details, status, resolution, delta,
             core.iso(now - timedelta(days=random.randint(1, 5))),
             core.iso(now - timedelta(days=1)) if status != "open" else None,
             admin_id if status != "open" else None),
        )

    # ------------------------------------------------------------ activity log
    events = [
        (admin_id, "Dr. Hala Mostafa", "account_review", "aya.hossam.2025@aiu.edu.eg -> approved", -22),
        (admin_id, "Dr. Hala Mostafa", "policy_updated", "starting=3, min=1, max=10", -20),
        (admin_id, "Dr. Hala Mostafa", "report_resolved", "report #3", -1),
        (ids["ahmed.fayad.2025@aiu.edu.eg"], "Ahmed Walid Ahmed", "skill_created", "Python from Zero", -30),
        (ids["yousif.saad.2025@aiu.edu.eg"], "Yousif Emad Hassan", "skill_created", "UI/UX with Figma", -28),
        (ids["mohammed.abdelhamid.2025@aiu.edu.eg"], "Mohammed Mohammed Ali", "login", "student signed in", -2),
    ]
    for user_id, name, action, detail, delta in events:
        conn.execute(
            "INSERT INTO activity_log(user_id, actor_name, action, detail, created_at) VALUES (?,?,?,?,?)",
            (user_id, name, action, detail, core.iso(now + timedelta(days=delta))),
        )

    conn.commit()
    conn.close()

    print("Seed complete.")
    print(f"  Students: {len(ids)}  |  Admin: {admin_email} / {ADMIN_PASSWORD}")
    print(f"  Demo logins - learner: mohammed.abdelhamid.2025@aiu.edu.eg / {STUDENT_PASSWORD}")
    print(f"                teacher: ahmed.fayad.2025@aiu.edu.eg / {STUDENT_PASSWORD}")
    print(f"                admin  : {admin_email} / {ADMIN_PASSWORD}")


if __name__ == "__main__":
    run(force="--reset" in sys.argv)
