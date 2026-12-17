'use strict';
// S3 - Search Service, S11 - Matching Service, S8 - Favourites, plus public profiles and user reports
const { getDb } = require('../db');
const U = require('../util');
const { ApiError, str, num } = U;

function nextSlotOf(slots) {
  const now = Date.now();
  const base = U.localDate(new Date(now));
  const [by, bm, bd] = base.split('-').map(Number);
  let best = null;
  for (const s of slots) {
    for (let i = 0; i < 8; i++) {
      const d = new Date(Date.UTC(by, bm - 1, bd + i));
      if (d.getUTCDay() !== s.day) continue;
      const dateStr = d.toISOString().slice(0, 10);
      const st = U.cairoMs(dateStr, s.start_time);
      if (st > now) {
        const cand = { date: dateStr, day: s.day, start_time: s.start_time, end_time: s.end_time, ts: st };
        if (!best || cand.ts < best.ts) best = cand;
        break;
      }
    }
  }
  if (!best) return null;
  const { ts, ...rest } = best;
  return rest;
}

function cardOf(skill) {
  const db = getDb();
  const u = db.prepare('SELECT id, name, color, faculty, year, bio FROM users WHERE id=?').get(skill.owner_id);
  const slots = db.prepare('SELECT id, day, start_time, end_time FROM availability WHERE skill_id=? ORDER BY day, start_time').all(skill.id);
  const rep = U.avgRating(u.id, 'learner');
  return {
    id: skill.id, title: skill.title, description: skill.description, price: skill.price, level: skill.level,
    format: skill.format, category_id: skill.category_id, category: skill.category,
    teacher: { id: u.id, name: u.name, color: u.color, faculty: u.faculty, year: u.year, bio: u.bio, reputation: rep },
    slots, next_slot: nextSlotOf(slots)
  };
}

function activeSkillsBase() {
  return `SELECT s.*, c.name AS category FROM skills s
          JOIN users u ON u.id = s.owner_id
          JOIN categories c ON c.id = s.category_id
          WHERE s.status = 'active' AND u.status = 'active' AND u.role = 'student'`;
}

module.exports = function register(r) {
  // ---------- S3 Search ----------
  r.get('/api/search', ({ user, query }) => {
    const db = getDb();
    const q = (query.get('q') || '').trim();
    const category = Number(query.get('category') || 0);
    const day = query.get('day');
    const minPrice = Number(query.get('minPrice') || NaN);
    const maxPrice = Number(query.get('maxPrice') || NaN);
    const minRating = Number(query.get('minRating') || 0);
    const sort = query.get('sort') || 'relevance';

    let sql = activeSkillsBase();
    const args = [];
    if (q) {
      sql += ' AND (s.title LIKE ? OR s.description LIKE ? OR c.name LIKE ? OR u.name LIKE ?)';
      const like = '%' + q + '%';
      args.push(like, like, like, like);
    }
    if (category) { sql += ' AND s.category_id = ?'; args.push(category); }
    if (!Number.isNaN(minPrice)) { sql += ' AND s.price >= ?'; args.push(minPrice); }
    if (!Number.isNaN(maxPrice)) { sql += ' AND s.price <= ?'; args.push(maxPrice); }
    let rows = db.prepare(sql).all(...args);

    if (day !== null && day !== '' && day !== undefined) {
      const d = Number(day);
      rows = rows.filter(x => db.prepare('SELECT 1 AS x FROM availability WHERE skill_id=? AND day=?').get(x.id, d));
    }
    let cards = rows.map(cardOf).filter(c => c.teacher.id !== user.id);
    if (minRating > 0) cards = cards.filter(c => c.teacher.reputation.score >= minRating);

    const rep = (c) => c.teacher.reputation.score;
    if (sort === 'price_asc') cards.sort((a, b) => a.price - b.price);
    else if (sort === 'price_desc') cards.sort((a, b) => b.price - a.price);
    else if (sort === 'rating') cards.sort((a, b) => rep(b) - rep(a));
    else if (sort === 'newest') cards.sort((a, b) => b.id - a.id);
    else cards.sort((a, b) => rep(b) - rep(a));

    return { results: cards, count: cards.length };
  }, { auth: 'active' });

  // ---------- S11 Matching ----------
  // FR6.2: matches are ranked by rating first, then by how many of the teacher's
  // slots overlap the learner's own free slots, then by the teacher's response rate.
  function overlapCount(teacherSlots, mySlots) {
    let n = 0;
    for (const t of teacherSlots) {
      if (mySlots.some(m => m.day === t.day && m.start_time < t.end_time && t.start_time < m.end_time)) n++;
    }
    return n;
  }
  function responseRate(teacherId) {
    const r = getDb().prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status IN ('requested','expired') THEN 1 ELSE 0 END) AS unanswered FROM sessions WHERE teacher_id=?").get(teacherId);
    if (!r.total) return 0;
    return Math.round(((r.total - (r.unanswered || 0)) / r.total) * 100) / 100;
  }
  function attachMatchMetrics(cards, mySlots) {
    for (const c of cards) {
      c.fit = c.teacher.reputation.score;
      c.overlap = overlapCount(c.slots, mySlots);
      c.response_rate = responseRate(c.teacher.id);
    }
  }
  function byMatchRank(a, b) {
    return (b.teacher.reputation.score - a.teacher.reputation.score || 0)
      || (b.overlap - a.overlap)
      || (b.response_rate - a.response_rate)
      || (b.fit - a.fit);
  }

  r.get('/api/matches', ({ user }) => {
    const db = getDb();
    const interests = db.prepare('SELECT * FROM interests WHERE user_id=?').all(user.id);
    const dismissed = new Set(db.prepare('SELECT teacher_id FROM match_dismissals WHERE user_id=?').all(user.id).map(x => x.teacher_id));
    const mySlots = db.prepare("SELECT a.day, a.start_time, a.end_time FROM availability a JOIN skills s ON s.id=a.skill_id WHERE s.owner_id=? AND s.status='active'").all(user.id);
    const catIds = [...new Set(interests.map(i => i.category_id))];
    let cards = [];
    let reason = 'Based on your learning interests';
    if (catIds.length) {
      const placeholders = catIds.map(() => '?').join(',');
      let rows = db.prepare(activeSkillsBase() + ' AND s.category_id IN (' + placeholders + ')').all(...catIds);
      cards = rows.map(cardOf).filter(c => c.teacher.id !== user.id && !dismissed.has(c.teacher.id));
      attachMatchMetrics(cards, mySlots);
      for (const c of cards) {
        const mine = interests.filter(i => i.category_id === c.category_id);
        const named = mine.find(i => i.skill_name && (c.title.toLowerCase().includes(i.skill_name.toLowerCase()) || i.skill_name.toLowerCase().includes(c.title.toLowerCase())));
        if (named) c.reason = 'You want to learn ' + named.skill_name;
        else if (mine.length) c.reason = 'You are interested in ' + c.category;
        else c.reason = 'Matches your interests';
      }
      cards.sort(byMatchRank);
    }
    if (cards.length < 4) {
      // fall back to the best ranked teachers so the page is never empty
      const rows = db.prepare(activeSkillsBase()).all();
      const seen = new Set(cards.map(c => c.id));
      const extra = rows.map(cardOf).filter(c => c.teacher.id !== user.id && !dismissed.has(c.teacher.id) && !seen.has(c.id));
      attachMatchMetrics(extra, mySlots);
      extra.sort(byMatchRank);
      for (const c of extra.slice(0, 4 - cards.length)) {
        c.reason = catIds.length ? 'Popular with other students' : 'Add your learning interests to personalise this list';
        cards.push(c);
      }
      if (catIds.length) reason = 'Based on your learning interests';
      else reason = 'Top rated skills right now';
    }
    return { matches: cards.slice(0, 12), reason, has_interests: interests.length > 0, interest_count: interests.length };
  }, { auth: 'active' });

  r.post('/api/matches/dismiss', ({ user, body }) => {
    const teacher = num(body.teacher_id, 'Teacher', { int: true });
    getDb().prepare('INSERT OR IGNORE INTO match_dismissals(user_id, teacher_id, created_at) VALUES (?,?,?)').run(user.id, teacher, U.nowIso());
    return { ok: true };
  }, { auth: 'active' });

  // ---------- S8 Favourites ----------
  r.get('/api/favourites', ({ user }) => {
    const db = getDb();
    const rows = db.prepare(`SELECT u.id, u.name, u.color, u.faculty, u.year, u.bio, f.created_at AS saved_at
                             FROM favourites f JOIN users u ON u.id = f.teacher_id WHERE f.user_id=? AND u.status='active' ORDER BY f.created_at DESC`).all(user.id);
    const teachers = rows.map(t => {
      const skills = db.prepare("SELECT s.*, c.name AS category FROM skills s JOIN categories c ON c.id=s.category_id WHERE s.owner_id=? AND s.status='active' AND c.active=1").all(t.id).map(skill => ({
        id: skill.id, title: skill.title, price: skill.price, category: skill.category,
        next_slot: nextSlotOf(db.prepare('SELECT * FROM availability WHERE skill_id=?').all(skill.id))
      }));
      return { ...t, reputation: U.avgRating(t.id, 'learner'), skills, has_free_slot: skills.some(s => s.next_slot) };
    });
    return { favourites: teachers };
  }, { auth: 'active' });

  r.post('/api/favourites', ({ user, body }) => {
    const db = getDb();
    const teacherId = num(body.teacher_id, 'Teacher', { int: true });
    if (teacherId === user.id) throw new ApiError(400, 'You cannot add yourself to favourites');
    const t = db.prepare("SELECT id FROM users WHERE id=? AND status='active' AND role='student'").get(teacherId);
    if (!t) throw new ApiError(404, 'Teacher not found');
    db.prepare('INSERT OR IGNORE INTO favourites(user_id, teacher_id, created_at) VALUES (?,?,?)').run(user.id, teacherId, U.nowIso());
    return { ok: true };
  }, { auth: 'active' });

  r.delete('/api/favourites/:id', ({ user, params }) => {
    getDb().prepare('DELETE FROM favourites WHERE user_id=? AND teacher_id=?').run(user.id, Number(params.id));
    return { ok: true };
  }, { auth: 'active' });

  // ---------- Public profile ----------
  r.get('/api/users/:id', ({ params }) => {
    const db = getDb();
    const u = db.prepare('SELECT id, name, color, faculty, year, bio, created_at FROM users WHERE id=?').get(Number(params.id));
    if (!u) throw new ApiError(404, 'User not found');
    const skills = db.prepare("SELECT s.*, c.name AS category FROM skills s JOIN categories c ON c.id=s.category_id JOIN users o ON o.id=s.owner_id AND o.status='active' WHERE s.owner_id=? AND s.status='active' AND c.active=1").all(u.id);
    const cards = skills.map(skill => ({
      id: skill.id, title: skill.title, description: skill.description, price: skill.price, level: skill.level, format: skill.format,
      category: skill.category, slots: db.prepare('SELECT id, day, start_time, end_time FROM availability WHERE skill_id=? ORDER BY day, start_time').all(skill.id),
      next_slot: nextSlotOf(db.prepare('SELECT * FROM availability WHERE skill_id=?').all(skill.id))
    }));
    const ratings = db.prepare(`SELECT r.stars, r.review, r.created_at, r.rater_role, u.name AS rater_name, u.color AS rater_color
                                FROM ratings r JOIN users u ON u.id=r.rater_id WHERE r.ratee_id=? AND r.rater_role='learner' ORDER BY r.id DESC LIMIT 12`).all(u.id);
    const completed = db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE teacher_id=? AND status='completed'").get(u.id).n;
    return {
      user: { ...u, reputation: U.avgRating(u.id, 'learner'), as_learner: U.avgRating(u.id, 'teacher'), badges: U.badgesOf(u.id), completed_as_teacher: completed },
      skills: cards, ratings
    };
  }, { auth: 'active' });

  // ---------- Reports & appeals (S7 entry points for students) ----------
  const REASONS = ['Harassment or rude behaviour', 'No-show', 'Fake profile', 'Spam or scam', 'Inappropriate content', 'Other'];
  r.post('/api/reports', ({ user, body }) => {
    const db = getDb();
    const targetType = body.target_type === 'session' ? 'session' : 'user';
    const targetId = num(body.target_id, 'Target', { int: true });
    const reason = str(body.reason, 'Reason', { required: true });
    if (!REASONS.includes(reason)) throw new ApiError(400, 'Pick a reason from the list');
    const details = str(body.details, 'Details', { max: 500 });
    if (targetType === 'user') {
      const t = db.prepare('SELECT id FROM users WHERE id=?').get(targetId);
      if (!t) throw new ApiError(404, 'User not found');
      if (targetId === user.id) throw new ApiError(400, 'You cannot report yourself');
    } else {
      const s = db.prepare('SELECT * FROM sessions WHERE id=?').get(targetId);
      if (!s) throw new ApiError(404, 'Session not found');
      if (s.learner_id !== user.id && s.teacher_id !== user.id) throw new ApiError(403, 'You can only report your own sessions');
    }
    const res = db.prepare("INSERT INTO reports(reporter_id, target_type, target_id, reason, details, status, created_at) VALUES (?,?,?,?,?,'open',?)")
      .run(user.id, targetType, targetId, reason, details, U.nowIso());
    U.notifyAdmins('moderation', 'New report submitted', 'Report #' + res.lastInsertRowid + ' (' + reason + ') is waiting for review.', '#/app/admin/reports');
    return { ok: true, report_id: Number(res.lastInsertRowid) };
  }, { auth: 'active' });

  r.post('/api/appeals', ({ user, body }) => {
    const db = getDb();
    if (user.role === 'admin') throw new ApiError(400, 'Admins cannot submit appeals');
    if (!['suspended', 'rejected'].includes(user.status)) throw new ApiError(400, 'Only suspended or rejected accounts can appeal');
    const existing = db.prepare('SELECT * FROM appeals WHERE user_id=?').get(user.id);
    if (existing) throw new ApiError(409, 'You already used your one-time appeal. The decision is final.', 'APPEAL_USED');
    const message = str(body.message, 'Appeal message', { required: true, min: 10, max: 600 });
    db.prepare("INSERT INTO appeals(user_id, message, status, created_at) VALUES (?,?,'open',?)").run(user.id, message, U.nowIso());
    U.notifyAdmins('moderation', 'New appeal', user.name + ' submitted an appeal: "' + message.slice(0, 60) + '..."', '#/app/admin/appeals');
    return { ok: true };
  }, { auth: 'user' });

  r.get('/api/appeals/mine', ({ user }) => {
    return { appeals: getDb().prepare('SELECT id, message, status, decision_note, created_at, decided_at FROM appeals WHERE user_id=? ORDER BY id DESC').all(user.id) };
  }, { auth: 'user' });

  // Public appeal entry point: suspended/rejected users cannot log in, so they prove
  // who they are with their e-mail and password instead of a session token.
  r.post('/api/auth/appeal', ({ body }) => {
    const db = getDb();
    const email = str(body.email, 'E-mail', { required: true }).toLowerCase();
    const password = str(body.password, 'Password', { required: true });
    const userRow = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!userRow || !U.verifyPassword(password, userRow.pass_hash)) throw new ApiError(401, 'Incorrect e-mail or password', 'BAD_CREDENTIALS');
    if (!['suspended', 'rejected'].includes(userRow.status)) throw new ApiError(400, 'Only suspended or rejected accounts can appeal');
    const existing = db.prepare('SELECT * FROM appeals WHERE user_id=?').get(userRow.id);
    if (existing) throw new ApiError(409, 'You already used your one-time appeal. The decision is final.', 'APPEAL_USED');
    const message = str(body.message, 'Appeal message', { required: true, min: 10, max: 600 });
    db.prepare("INSERT INTO appeals(user_id, message, status, created_at) VALUES (?,?,'open',?)").run(userRow.id, message, U.nowIso());
    U.notifyAdmins('moderation', 'New appeal', userRow.name + ' submitted an appeal: "' + message.slice(0, 60) + '..."', '#/app/admin/appeals');
    return { ok: true };
  });

  // Lets a suspended/rejected student check the decision on their appeal without a session.
  r.post('/api/auth/appeal/status', ({ body }) => {
    const db = getDb();
    const email = str(body.email, 'E-mail', { required: true }).toLowerCase();
    const password = str(body.password, 'Password', { required: true });
    const userRow = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!userRow || !U.verifyPassword(password, userRow.pass_hash)) throw new ApiError(401, 'Incorrect e-mail or password', 'BAD_CREDENTIALS');
    const appeal = db.prepare('SELECT id, message, status, decision_note, created_at, decided_at FROM appeals WHERE user_id=? ORDER BY id DESC').get(userRow.id) || null;
    return { appeal, status: userRow.status, reject_reason: userRow.reject_reason || null };
  });
};
