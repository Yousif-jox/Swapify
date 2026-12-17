'use strict';
const crypto = require('node:crypto');

function hash(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(String(pw), salt, 32).toString('hex');
}

function localDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function dateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return localDate(d);
}
function iso(msAgo) { return new Date(Date.now() - msAgo).toISOString(); }
const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;

function seed(db) {
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  const now = new Date().toISOString();

  // ---- categories ----
  const CATS = ['Programming', 'Mathematics', 'Languages', 'Design', 'Music', 'Study Skills', 'Engineering', 'Career'];
  for (const c of CATS) run('INSERT INTO categories(name, active, created_at) VALUES (?,1,?)', c, iso(40 * DAY));
  const catId = {};
  for (const r of db.prepare('SELECT id, name FROM categories').all()) catId[r.name] = r.id;

  // ---- policy ----
  run('INSERT INTO policy_versions(version, starting_credits, min_price, max_price, author_id, created_at) VALUES (1,5,1,3,1,?)', iso(40 * DAY));

  // ---- users ----
  const PW = 'Student@123';
  function addUser(u) {
    const res = run(`INSERT INTO users(name, email, pass_hash, role, status, faculty, year, bio, color, created_at, verified_at, approved_at, reject_reason)
                     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      u.name, u.email, hash(u.pw || PW), u.role || 'student', u.status || 'active', u.faculty || '', u.year || 1, u.bio || '', u.color || '#6366f1',
      u.created_at || iso(30 * DAY), u.verified_at || u.created_at || iso(30 * DAY), u.approved_at || u.verified_at || u.created_at || iso(30 * DAY), u.reject_reason || null);
    return Number(res.lastInsertRowid);
  }

  const adminId = addUser({ name: 'Mona Khalil', email: 'admin@aiu.edu.eg', pw: 'Admin@1234', role: 'admin', status: 'active', faculty: 'Student Affairs', bio: 'Swapify platform administrator at AIU.', color: '#0f172a', created_at: iso(45 * DAY) });

  const students = [
    { key: 'omar', name: 'Omar Hassan', email: 'omar@aiu.edu.eg', faculty: 'Computer Science & Engineering', year: 3, bio: 'CS student. I break Python and algorithms down into small steps you can actually remember.', color: '#6366f1', created_at: iso(28 * DAY) },
    { key: 'layla', name: 'Layla Mahmoud', email: 'layla@aiu.edu.eg', faculty: 'Engineering', year: 2, bio: 'Engineering student, math tutor and AutoCAD nerd.', color: '#0ea5e9', created_at: iso(27 * DAY) },
    { key: 'youssef', name: 'Youssef Ali', email: 'youssef@aiu.edu.eg', faculty: 'Languages', year: 4, bio: 'IELTS 8.5. I help with essay writing and Arabic grammar.', color: '#f59e0b', created_at: iso(26 * DAY) },
    { key: 'nour', name: 'Nour Ibrahim', email: 'nour@aiu.edu.eg', faculty: 'Computer Science & Engineering', year: 4, bio: 'Product designer. Figma is my second language.', color: '#ec4899', created_at: iso(25 * DAY) },
    { key: 'karim', name: 'Karim Sami', email: 'karim@aiu.edu.eg', faculty: 'Engineering', year: 1, bio: 'First-year student, guitar player and exam planner.', color: '#10b981', created_at: iso(24 * DAY) },
    { key: 'hana', name: 'Hana Mostafa', email: 'hana@aiu.edu.eg', faculty: 'Business', year: 4, bio: 'Career coach in training. CVs, LinkedIn and public speaking.', color: '#8b5cf6', created_at: iso(23 * DAY) },
    { key: 'tarek', name: 'Tarek Adel', email: 'tarek@aiu.edu.eg', faculty: 'Computer Science & Engineering', year: 2, bio: 'Java and databases. I like clean schemas.', color: '#14b8a6', created_at: iso(22 * DAY) },
    { key: 'salma', name: 'Salma Younis', email: 'salma@aiu.edu.eg', faculty: 'Design', year: 3, bio: 'Visual communication student and presentation design fan.', color: '#ef4444', created_at: iso(21 * DAY) }
  ];
  const U = {};
  const welcome = (id, at) => run("INSERT INTO ledger(user_id, delta, type, ref, idem, note, created_at) VALUES (?,5,'welcome','welcome',?,'Welcome credits (5)',?)", id, 'welcome:' + id, at);
  for (const s of students) {
    U[s.key] = addUser({ ...s, status: 'active' });
    welcome(U[s.key], s.created_at);
  }

  // pending accounts (verified e-mail, waiting for admin approval)
  const mariamId = addUser({ name: 'Mariam Fouad', email: 'mariam@aiu.edu.eg', faculty: 'Pharmacy', year: 2, bio: 'Pharmacy student, interested in chemistry tutoring.', color: '#d946ef', status: 'pending', created_at: iso(2 * HOUR), verified_at: iso(1.5 * HOUR), approved_at: null });
  const aliId = addUser({ name: 'Ali Tawfik', email: 'ali@aiu.edu.eg', faculty: 'Engineering', year: 1, bio: 'Looking to improve my English speaking.', color: '#2563eb', status: 'pending', created_at: iso(6 * HOUR), verified_at: iso(5 * HOUR), approved_at: null });
  welcome(mariamId, iso(1.5 * HOUR));
  welcome(aliId, iso(5 * HOUR));
  const saraId = addUser({ name: 'Sara Adel', email: 'sara@aiu.edu.eg', faculty: 'Business', year: 2, bio: 'Exchange student.', color: '#64748b', status: 'rejected', created_at: iso(3 * DAY), verified_at: iso(3 * DAY), approved_at: null, reject_reason: 'Name does not match student records' });
  welcome(saraId, iso(3 * DAY));

  // audit trail of approvals
  for (const s of students) {
    run('INSERT INTO audit_log(actor_id, action, target, detail, created_at) VALUES (?,?,?,?,?)', adminId, 'account.approve', 'user:' + U[s.key], s.name + ' (' + s.email + ')', s.created_at);
  }
  run('INSERT INTO audit_log(actor_id, action, target, detail, created_at) VALUES (?,?,?,?,?)', adminId, 'account.reject', 'user:' + saraId, 'Name does not match student records', iso(3 * DAY - HOUR));
  run('INSERT INTO audit_log(actor_id, action, target, detail, created_at) VALUES (?,?,?,?,?)', adminId, 'policy.publish', 'policy:v1', 'starting=5, min=1, max=3', iso(40 * DAY));

  // ---- skills ----
  const SK = {};
  function addSkill(key, title, category, description, price, level, format, slots) {
    const res = run('INSERT INTO skills(owner_id, title, category_id, description, price, level, format, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      U[key], title, catId[category], description, price, level, format, 'active', iso(20 * DAY));
    const id = Number(res.lastInsertRowid);
    SK[key + ':' + title] = id;
    for (const sl of slots) run('INSERT INTO availability(skill_id, day, start_time, end_time) VALUES (?,?,?,?)', id, sl[0], sl[1], sl[2]);
    return id;
  }
  addSkill('omar', 'Python Programming', 'Programming', 'Variables, conditions, loops and functions with small exercises in every session. Bring your laptop or use an online notebook.', 2, 'Beginner', 'Online', [[1, '17:00', '19:00'], [3, '17:00', '19:00'], [6, '11:00', '13:00']]);
  addSkill('omar', 'Data Structures', 'Programming', 'Lists, stacks, queues, trees and hash maps. We solve one problem per structure together.', 3, 'Intermediate', 'Online', [[2, '18:00', '20:00'], [4, '18:00', '20:00']]);
  addSkill('layla', 'Calculus I', 'Mathematics', 'Limits, derivatives and integration with past exam questions from the faculty.', 2, 'Beginner', 'On campus', [[0, '10:00', '12:00'], [2, '10:00', '12:00']]);
  addSkill('layla', 'AutoCAD Basics', 'Engineering', '2D drafting: layers, dimensions and plotting. We draw a simple floor plan together.', 3, 'Beginner', 'On campus', [[4, '13:00', '15:00']]);
  addSkill('youssef', 'IELTS Writing', 'Languages', 'Task 1 and Task 2 structure, linking words and how examiners grade your essay.', 2, 'Intermediate', 'Online', [[1, '19:00', '21:00'], [5, '16:00', '18:00']]);
  addSkill('youssef', 'Arabic Grammar', 'Languages', 'Nouns, verbs and sentence structure explained simply with examples.', 1, 'Beginner', 'Online', [[3, '19:00', '20:00'], [6, '17:00', '18:00']]);
  addSkill('nour', 'UI/UX with Figma', 'Design', 'Wireframes, components and a clickable prototype of your first app screen.', 2, 'Beginner', 'Online', [[1, '14:00', '16:00'], [4, '14:00', '16:00']]);
  addSkill('nour', 'Photoshop Basics', 'Design', 'Layers, masks and retouching for social media posts.', 1, 'Beginner', 'Online', [[5, '12:00', '14:00']]);
  addSkill('karim', 'Guitar for Beginners', 'Music', 'Tuning, posture, your first four chords and a simple song. Bring your guitar if you have one.', 1, 'Beginner', 'On campus', [[2, '16:00', '17:00'], [6, '14:00', '16:00']]);
  addSkill('karim', 'Exam Time Management', 'Study Skills', 'How to plan a two-week revision timetable and stick to it.', 1, 'Beginner', 'Online', [[0, '18:00', '19:00']]);
  addSkill('hana', 'CV & LinkedIn Review', 'Career', 'A line-by-line review of your CV and LinkedIn profile with feedback you can apply the same day.', 2, 'Beginner', 'Online', [[0, '13:00', '15:00'], [3, '13:00', '15:00']]);
  addSkill('hana', 'Public Speaking', 'Career', 'Structure your talk, control pace and nerves, and practise a short presentation.', 2, 'Beginner', 'On campus', [[2, '15:00', '17:00']]);
  addSkill('tarek', 'Java OOP', 'Programming', 'Classes, inheritance and interfaces with a small project in every session.', 2, 'Intermediate', 'Online', [[1, '16:00', '18:00'], [3, '16:00', '18:00']]);
  addSkill('tarek', 'SQL Basics', 'Programming', 'SELECT, JOIN and GROUP BY on a real practice database.', 1, 'Beginner', 'Online', [[4, '18:00', '20:00']]);
  addSkill('salma', 'Canva for Presentations', 'Design', 'Turn a boring slide deck into a clean, consistent presentation.', 1, 'Beginner', 'Online', [[0, '11:00', '13:00'], [3, '11:00', '13:00']]);
  addSkill('salma', 'Color Theory', 'Design', 'Color wheels, contrast and building a palette for your project.', 1, 'Beginner', 'On campus', [[5, '10:00', '12:00']]);

  // ---- sessions ----
  const S = {};
  function addSession(key, o) {
    const res = run(`INSERT INTO sessions(skill_id, learner_id, teacher_id, date, start_time, end_time, price, topic, meeting_link, location, status, created_at, expires_at, confirmed_learner, confirmed_teacher, completed_at, decline_reason)
                     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      SK[o.skill], U[o.learner], U[o.teacher], o.date, o.start, o.end, o.price, o.topic || '', o.link || '', o.location || '', o.status, o.created_at, o.expires_at,
      o.confL ? 1 : 0, o.confT ? 1 : 0, o.completed_at || null, o.decline_reason || null);
    S[key] = Number(res.lastInsertRowid);
    return S[key];
  }
  const ledger = (userId, delta, type, ref, ts) => run('INSERT INTO ledger(user_id, delta, type, ref, idem, note, created_at) VALUES (?,?,?,?,?,?,?)',
    userId, delta, type, ref, type + ':' + ref, type === 'reserve' ? 'Reserved for session #' + ref.split(':')[1] : (type === 'transfer' ? 'Credits earned for session #' + ref.split(':')[1] : 'Refund for session #' + ref.split(':')[1]), ts);
  const rating = (sid, rater, ratee, role, stars, review, ts) => run('INSERT INTO ratings(session_id, rater_id, ratee_id, rater_role, stars, review, created_at) VALUES (?,?,?,?,?,?,?)', sid, rater, ratee, role, stars, review, ts);

  // (a) Layla learned Python from Omar, 14 days ago
  let sid = addSession('a', { skill: 'omar:Python Programming', learner: 'layla', teacher: 'omar', date: dateOffset(-14), start: '17:00', end: '19:00', price: 2, topic: 'Loops and functions', status: 'completed', created_at: iso(16 * DAY), expires_at: iso(15 * DAY), confL: true, confT: true, completed_at: iso(14 * DAY) });
  ledger(U.layla, -2, 'reserve', 'session:' + sid, iso(15 * DAY)); ledger(U.omar, 2, 'transfer', 'session:' + sid, iso(14 * DAY));
  rating(sid, U.layla, U.omar, 'learner', 5, 'Omar explains loops and functions with real examples. Very patient!', iso(13 * DAY));
  rating(sid, U.omar, U.layla, 'teacher', 5, 'Came prepared with questions and finished all the exercises.', iso(13 * DAY));

  // (b) Omar learned Figma from Nour, 5 days ago
  sid = addSession('b', { skill: 'nour:UI/UX with Figma', learner: 'omar', teacher: 'nour', date: dateOffset(-5), start: '14:00', end: '16:00', price: 2, topic: 'First clickable prototype', status: 'completed', created_at: iso(7 * DAY), expires_at: iso(6 * DAY), confL: true, confT: true, completed_at: iso(5 * DAY) });
  ledger(U.omar, -2, 'reserve', 'session:' + sid, iso(6 * DAY)); ledger(U.nour, 2, 'transfer', 'session:' + sid, iso(5 * DAY));
  rating(sid, U.omar, U.nour, 'learner', 5, 'She walked me through a full Figma prototype. Super clear!', iso(4 * DAY));
  rating(sid, U.nour, U.omar, 'teacher', 4, 'Good questions, already had a rough idea of the wireframe.', iso(4 * DAY));

  // (c) Karim learned Calculus from Layla, 9 days ago
  sid = addSession('c', { skill: 'layla:Calculus I', learner: 'karim', teacher: 'layla', date: dateOffset(-9), start: '10:00', end: '12:00', price: 2, topic: 'Derivatives', status: 'completed', created_at: iso(11 * DAY), expires_at: iso(10 * DAY), confL: true, confT: true, completed_at: iso(9 * DAY) });
  ledger(U.karim, -2, 'reserve', 'session:' + sid, iso(10 * DAY)); ledger(U.layla, 2, 'transfer', 'session:' + sid, iso(9 * DAY));
  rating(sid, U.karim, U.layla, 'learner', 4, 'Derivatives finally make sense. A bit fast at the end.', iso(8 * DAY));
  rating(sid, U.layla, U.karim, 'teacher', 4, 'Attentive and asked good questions.', iso(8 * DAY));

  // (d) Hana learned IELTS Writing from Youssef, 7 days ago
  sid = addSession('d', { skill: 'youssef:IELTS Writing', learner: 'hana', teacher: 'youssef', date: dateOffset(-7), start: '19:00', end: '21:00', price: 2, topic: 'Task 2 essays', status: 'completed', created_at: iso(9 * DAY), expires_at: iso(8 * DAY), confL: true, confT: true, completed_at: iso(7 * DAY) });
  ledger(U.hana, -2, 'reserve', 'session:' + sid, iso(8 * DAY)); ledger(U.youssef, 2, 'transfer', 'session:' + sid, iso(7 * DAY));
  rating(sid, U.hana, U.youssef, 'learner', 5, 'My Task 2 essay went from band 6 to 7. Great feedback.', iso(6 * DAY));
  rating(sid, U.youssef, U.hana, 'teacher', 5, 'Well prepared, had her essay drafts ready.', iso(6 * DAY));

  // (e) Salma learned Guitar from Karim, 3 days ago
  sid = addSession('e', { skill: 'karim:Guitar for Beginners', learner: 'salma', teacher: 'karim', date: dateOffset(-3), start: '16:00', end: '17:00', price: 1, topic: 'First chords', status: 'completed', created_at: iso(5 * DAY), expires_at: iso(4 * DAY), confL: true, confT: true, completed_at: iso(3 * DAY) });
  ledger(U.salma, -1, 'reserve', 'session:' + sid, iso(4 * DAY)); ledger(U.karim, 1, 'transfer', 'session:' + sid, iso(3 * DAY));
  rating(sid, U.salma, U.karim, 'learner', 5, 'Learned my first chords in one hour!', iso(2 * DAY));
  rating(sid, U.karim, U.salma, 'teacher', 4, 'Focused and practised between explanations.', iso(2 * DAY));

  // (f) Karim learned Data Structures from Omar yesterday, waiting for completion confirmation
  sid = addSession('f', { skill: 'omar:Data Structures', learner: 'karim', teacher: 'omar', date: dateOffset(-1), start: '18:00', end: '20:00', price: 3, topic: 'Stacks and queues', status: 'accepted', created_at: iso(3 * DAY), expires_at: iso(2 * DAY) });
  ledger(U.karim, -3, 'reserve', 'session:' + sid, iso(2 * DAY));
  run("INSERT INTO messages(session_id, sender_id, text, created_at, read_at) VALUES (?,?,?,?,?)", sid, U.karim, 'Thanks for yesterday! Should I push my stack exercise to GitHub before confirming?', iso(20 * HOUR), iso(18 * HOUR));
  run("INSERT INTO messages(session_id, sender_id, text, created_at, read_at) VALUES (?,?,?,?,?)", sid, U.omar, 'Yes, send the link. Once we both confirm, the 3 credits go through.', iso(18 * HOUR), null);

  // (g) Omar learns CV review from Hana tomorrow (accepted, reserved)
  sid = addSession('g', { skill: 'hana:CV & LinkedIn Review', learner: 'omar', teacher: 'hana', date: dateOffset(1), start: '14:00', end: '15:00', price: 2, topic: 'Software internship CV', link: 'https://meet.google.com/swap-demo-cv', status: 'accepted', created_at: iso(2 * DAY), expires_at: iso(1 * DAY) });
  ledger(U.omar, -2, 'reserve', 'session:' + sid, iso(1 * DAY));
  run("INSERT INTO messages(session_id, sender_id, text, created_at, read_at) VALUES (?,?,?,?,?)", sid, U.omar, 'Hi Hana! Should I send my CV as PDF before the session?', iso(22 * HOUR), iso(21 * HOUR));
  run("INSERT INTO messages(session_id, sender_id, text, created_at, read_at) VALUES (?,?,?,?,?)", sid, U.hana, 'Yes please, the PDF link is enough. See you tomorrow at 2!', iso(21 * HOUR), null);

  // (h) Karim requested Salma's Canva skill (waiting for Salma)
  sid = addSession('h', { skill: 'salma:Canva for Presentations', learner: 'karim', teacher: 'salma', date: dateOffset(3), start: '11:00', end: '12:00', price: 1, topic: 'Final project slides', status: 'requested', created_at: iso(2 * HOUR), expires_at: iso(-22 * HOUR) });

  // (i) Hana requested Omar's Python Programming (waiting for Omar)
  sid = addSession('i', { skill: 'omar:Python Programming', learner: 'hana', teacher: 'omar', date: dateOffset(5), start: '17:00', end: '19:00', price: 2, topic: 'Python for data analysis basics', status: 'requested', created_at: iso(1 * HOUR), expires_at: iso(-23 * HOUR) });

  // (j) Karim requested AutoCAD, declined by Layla 2 days ago
  addSession('j', { skill: 'layla:AutoCAD Basics', learner: 'karim', teacher: 'layla', date: dateOffset(2), start: '13:00', end: '15:00', price: 3, topic: 'Floor plan drafting', status: 'declined', created_at: iso(3 * DAY), expires_at: iso(2 * DAY), decline_reason: 'I am out of town that day, sorry!' });

  // ---- interests ----
  const interest = (key, cat, name) => run('INSERT INTO interests(user_id, category_id, skill_name, created_at) VALUES (?,?,?,?)', U[key], catId[cat], name, iso(10 * DAY));
  interest('omar', 'Design', 'UI/UX');
  interest('omar', 'Career', 'Interview practice');
  interest('karim', 'Programming', 'Java');
  interest('karim', 'Music', 'Guitar chords');
  interest('salma', 'Career', 'Portfolio review');
  interest('salma', 'Languages', 'Italian');
  interest('hana', 'Languages', 'Business English');
  interest('layla', 'Programming', 'Python');

  // ---- favourites ----
  run('INSERT INTO favourites(user_id, teacher_id, created_at) VALUES (?,?,?)', U.omar, U.hana, iso(2 * DAY));
  run('INSERT INTO favourites(user_id, teacher_id, created_at) VALUES (?,?,?)', U.omar, U.nour, iso(6 * DAY));
  run('INSERT INTO favourites(user_id, teacher_id, created_at) VALUES (?,?,?)', U.layla, U.omar, iso(15 * DAY));

  // ---- badges ----
  const badge = (teacherKey, level, at) => run('INSERT OR IGNORE INTO badges(user_id, badge, sessions_count, created_at) VALUES (?,?,?,?)', U[teacherKey], level, level, at);
  badge('omar', 1, iso(14 * DAY)); badge('nour', 1, iso(5 * DAY)); badge('layla', 1, iso(9 * DAY)); badge('youssef', 1, iso(7 * DAY)); badge('karim', 1, iso(3 * DAY));

  // ---- notifications ----
  const notifId = (userId, kind, title, body, link, ago, read) => run('INSERT INTO notifications(user_id, kind, title, body, link, read_at, created_at) VALUES (?,?,?,?,?,?,?)',
    userId, kind, title, body, link || '', read ? iso(ago - 10 * MIN) : null, iso(ago));
  const notif = (key, kind, title, body, link, ago, read) => notifId(U[key], kind, title, body, link, ago, read);
  notif('omar', 'message', 'New message from Hana Mostafa', 'Yes please, the PDF link is enough. See you tomorrow at 2!', '#/app/sessions/' + S.g, 21 * HOUR, false);
  notif('omar', 'session', 'New session request', 'Hana Mostafa requested "Python Programming" on ' + dateOffset(5) + ' at 17:00. You have 24 hours to answer.', '#/app/sessions', 1 * HOUR, false);
  notif('omar', 'reminder', 'Session reminder', 'Session #' + S.g + ' starts on ' + dateOffset(1) + ' at 14:00.', '#/app/sessions', 3 * HOUR, false);
  notif('omar', 'rating', 'New rating', 'Nour Ibrahim rated you 4 star(s) as a learner.', '#/app/profile', 4 * DAY, true);
  notif('omar', 'badge', 'New badge unlocked', 'You earned the 1-session badge as a teacher.', '#/app/profile', 14 * DAY, true);
  notif('layla', 'session', 'New session request', 'Karim Sami requested "AutoCAD Basics".', '#/app/sessions', 3 * DAY, true);
  notif('salma', 'session', 'New session request', 'Karim Sami requested "Canva for Presentations" on ' + dateOffset(3) + ' at 11:00. You have 24 hours to answer.', '#/app/sessions', 2 * HOUR, false);
  notif('hana', 'session', 'Request accepted', 'Omar Hassan accepted your request for ' + dateOffset(5) + ' at 17:00.', '#/app/sessions', 30 * MIN, false);
  notif('karim', 'session', 'Request sent', 'Your request for "Canva for Presentations" was sent. It expires in 24 hours.', '#/app/sessions', 2 * HOUR, true);
  notifId(adminId, 'moderation', 'New report submitted', 'Report against Karim Sami is waiting for review.', '#/app/admin/reports', DAY, false);

  // ---- open report for the admin queue ----
  run("INSERT INTO reports(reporter_id, target_type, target_id, reason, details, status, created_at) VALUES (?,?,?,?,?,'open',?)",
    U.salma, 'user', U.karim, 'No-show', 'We agreed in chat on a follow-up practice session and he did not show up or reply for two days.', iso(DAY));

  // a previously resolved report, so the history is not empty
  run("INSERT INTO reports(reporter_id, target_type, target_id, reason, details, status, decision, resolved_by, created_at, resolved_at) VALUES (?,?,?,?,?,'resolved',?,?,?,?)",
    U.nour, 'user', U['karim'], 'Spam or scam', 'Sent the same promotional message to several students.', 'Warned the user. No suspension this time.', adminId, iso(12 * DAY), iso(11 * DAY));
  run('INSERT INTO audit_log(actor_id, action, target, detail, created_at) VALUES (?,?,?,?,?)', adminId, 'report.resolve', 'report:2', 'Warned the user. No suspension this time.', iso(11 * DAY));
}

module.exports = { seed };
