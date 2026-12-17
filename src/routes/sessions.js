'use strict';
// S4 - Session Management, S6 - Rating & Reputation, S8 - Chat (messages)
const { getDb } = require('../db');
const U = require('../util');
const { ApiError, str, num } = U;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function getSession(id) {
  const s = getDb().prepare('SELECT * FROM sessions WHERE id=?').get(Number(id));
  if (!s) throw new ApiError(404, 'Session not found');
  return s;
}

function view(s, viewer) {
  const db = getDb();
  const skill = db.prepare('SELECT s.*, c.name AS category FROM skills s JOIN categories c ON c.id=s.category_id WHERE s.id=?').get(s.skill_id);
  const learner = db.prepare('SELECT id, name, color, email FROM users WHERE id=?').get(s.learner_id);
  const teacher = db.prepare('SELECT id, name, color, email FROM users WHERE id=?').get(s.teacher_id);
  const role = viewer.id === s.learner_id ? 'learner' : (viewer.id === s.teacher_id ? 'teacher' : null);
  const other = role === 'learner' ? teacher : learner;
  const start = U.sessionStartMs(s);
  const end = U.sessionEndMs(s);
  const now = Date.now();
  const DAY = 24 * U.HOUR;
  const chatReadOnlyAt = end + 30 * DAY;
  const chatDeleteAt = end + 90 * DAY;
  let chatState = 'open';
  if (s.status !== 'requested' && s.status !== 'accepted') chatState = 'readonly';
  if (now > chatReadOnlyAt && now <= chatDeleteAt) chatState = 'readonly';
  if (now > chatDeleteAt) chatState = 'closed';
  const activeThread = s.status === 'requested' || s.status === 'accepted';
  const ratedLearner = !!db.prepare("SELECT 1 AS x FROM ratings WHERE session_id=? AND rater_role='learner'").get(s.id);
  const ratedTeacher = !!db.prepare("SELECT 1 AS x FROM ratings WHERE session_id=? AND rater_role='teacher'").get(s.id);
  const unread = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE session_id=? AND sender_id<>? AND read_at IS NULL').get(s.id, viewer.id).n;
  const myConfirm = role === 'learner' ? !!s.confirmed_learner : (role === 'teacher' ? !!s.confirmed_teacher : false);
  const otherConfirm = role === 'learner' ? !!s.confirmed_teacher : (role === 'teacher' ? !!s.confirmed_learner : false);
  const pendingReschedule = !!(s.reschedule_date && s.reschedule_by);
  // FR20.4: the Join button opens 10 minutes before the session starts.
  const joinOpensAt = start - 10 * 60 * 1000;
  return {
    id: s.id, role, status: s.status, date: s.date, start_time: s.start_time, end_time: s.end_time,
    price: s.price, topic: s.topic, meeting_link: s.meeting_link, location: s.location,
    created_at: s.created_at, expires_at: s.expires_at, completed_at: s.completed_at, decline_reason: s.decline_reason,
    skill: skill ? { id: skill.id, title: skill.title, category: skill.category, format: skill.format, level: skill.level } : { id: s.skill_id, title: 'Skill #' + s.skill_id },
    learner, teacher, other, unread_messages: unread,
    confirmed: { me: myConfirm, other: otherConfirm },
    rated: { learner: ratedLearner, teacher: ratedTeacher },
    my_rating_submitted: role === 'learner' ? ratedLearner : (role === 'teacher' ? ratedTeacher : false),
    reschedule: pendingReschedule ? {
      date: s.reschedule_date, start_time: s.reschedule_start, end_time: s.reschedule_end,
      by: s.reschedule_by, by_me: s.reschedule_by === viewer.id,
      created_at: s.reschedule_at || null,
      expires_at: s.reschedule_at ? U.addHours(s.reschedule_at, 24) : null
    } : null,
    chat: {
      state: chatState, read_only: chatState !== 'open', closed: chatState === 'closed',
      read_only_at: new Date(chatReadOnlyAt).toISOString(), delete_at: new Date(chatDeleteAt).toISOString()
    },
    join_opens_at: new Date(joinOpensAt).toISOString(),
    can: {
      accept: role === 'teacher' && s.status === 'requested',
      decline: role === 'teacher' && s.status === 'requested',
      cancel_request: s.status === 'requested',
      cancel: s.status === 'accepted' && now < start - 12 * U.HOUR,
      cancel_too_late: s.status === 'accepted' && !(now < start - 12 * U.HOUR),
      reschedule: s.status === 'accepted' && !pendingReschedule && now < start,
      respond_reschedule: s.status === 'accepted' && pendingReschedule && s.reschedule_by !== viewer.id,
      confirm: s.status === 'accepted' && !myConfirm && now >= start,
      noshow: role === 'learner' && s.status === 'accepted' && now > end && now < end + 24 * U.HOUR,
      rate: s.status === 'completed' && !(role === 'learner' ? ratedLearner : ratedTeacher),
      message: activeThread && !!role && now <= chatReadOnlyAt,
      join: !!role && s.status === 'accepted' && !!s.meeting_link && now >= joinOpensAt
    },
    is_past: end < now
  };
}

function notifyOther(s, actor) {
  const isLearner = actor.id === s.learner_id;
  return isLearner ? s.teacher_id : s.learner_id;
}

function slotMatches(skillId, date, start, end) {
  const day = new Date(date + 'T00:00:00Z').getUTCDay();
  const slots = getDb().prepare('SELECT * FROM availability WHERE skill_id=? AND day=?').all(skillId, day);
  return slots.some(sl => start >= sl.start_time && end <= sl.end_time);
}

function overlaps(aDate, aStart, aEnd, bDate, bStart, bEnd) {
  if (aDate !== bDate) return false;
  return aStart < bEnd && bStart < aEnd;
}

function hasConflict(userId, date, start, end, skipId) {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM sessions WHERE (learner_id=? OR teacher_id=?) AND status IN ('requested','accepted') AND date=? AND id<>?").all(userId, userId, date, skipId || 0);
  return rows.some(r => overlaps(date, start, end, r.date, r.start_time, r.end_time));
}

module.exports = function register(r) {
  r.get('/api/sessions', ({ user }) => {
    U.sweep();
    const db = getDb();
    const rows = db.prepare('SELECT * FROM sessions WHERE learner_id=? OR teacher_id=? ORDER BY id DESC').all(user.id, user.id);
    return { sessions: rows.map(s => view(s, user)) };
  }, { auth: 'active' });

  r.get('/api/sessions/:id', ({ user, params }) => {
    U.sweep();
    const s = getSession(params.id);
    if (s.learner_id !== user.id && s.teacher_id !== user.id) throw new ApiError(403, 'This is not your session');
    return { session: view(s, user) };
  }, { auth: 'active' });

  r.post('/api/sessions', ({ user, body }) => {
    U.sweep();
    const db = getDb();
    const skill = db.prepare("SELECT s.*, c.active AS cat_active, u.status AS owner_status FROM skills s JOIN categories c ON c.id=s.category_id JOIN users u ON u.id=s.owner_id WHERE s.id=?").get(num(body.skill_id, 'Skill', { int: true }));
    if (!skill || skill.status !== 'active' || !skill.cat_active || skill.owner_status !== 'active') throw new ApiError(404, 'This skill is not available');
    if (skill.owner_id === user.id) throw new ApiError(400, 'You cannot book your own skill');
    const date = str(body.date, 'Date', { required: true, pattern: DATE_RE, message: 'Date must look like 2026-12-20' });
    const start = str(body.start_time, 'Start time', { required: true, pattern: TIME_RE, message: 'Start time must look like 14:00' });
    const end = str(body.end_time, 'End time', { required: true, pattern: TIME_RE, message: 'End time must look like 15:00' });
    if (end <= start) throw new ApiError(400, 'The end time must be after the start time');
    if (U.sessionStartMs({ date, start_time: start }) < Date.now()) throw new ApiError(400, 'Pick a date and time in the future');
    if (!slotMatches(skill.id, date, start, end)) throw new ApiError(400, 'This time is outside the teacher\'s offered slots for this skill');
    if (hasConflict(user.id, date, start, end)) throw new ApiError(409, 'You already have another session at this time');
    if (hasConflict(skill.owner_id, date, start, end)) throw new ApiError(409, 'The teacher already has a session at this time');
    const bal = U.balanceOf(user.id);
    if (bal < skill.price) throw new ApiError(400, 'You need ' + (skill.price - bal) + ' more credit(s) for this session. Teach a skill to earn credits.', 'INSUFFICIENT');
    const topic = str(body.topic, 'Topic', { max: 200 });
    const meetingLink = str(body.meeting_link, 'Meeting link', { max: 300 });
    const location = str(body.location, 'Location', { max: 120 });
    if (skill.format === 'Online' && !meetingLink) throw new ApiError(400, 'This is an online skill. Add a meeting link or leave a note and let the teacher share a link on acceptance.');
    const now = U.nowIso();
    const res = db.prepare(`INSERT INTO sessions(skill_id, learner_id, teacher_id, date, start_time, end_time, price, topic, meeting_link, location, status, created_at, expires_at)
                            VALUES (?,?,?,?,?,?,?,?,?,?,'requested',?,?)`)
      .run(skill.id, user.id, skill.owner_id, date, start, end, skill.price, topic, meetingLink, location, now, U.addHours(now, 24));
    const id = Number(res.lastInsertRowid);
    U.notify(skill.owner_id, 'session', 'New session request', user.name + ' requested "' + skill.title + '" on ' + U.fmtDate(date) + ' at ' + start + '. You have 24 hours to answer.', '#/app/sessions');
    U.notify(user.id, 'session', 'Request sent', 'Your request for "' + skill.title + '" was sent. It expires in 24 hours if the teacher does not answer.', '#/app/sessions');
    return { ok: true, session: view(getSession(id), user) };
  }, { auth: 'active' });

  r.post('/api/sessions/:id/accept', ({ user, params }) => {
    U.sweep();
    const db = getDb();
    const s = getSession(params.id);
    if (s.teacher_id !== user.id) throw new ApiError(403, 'Only the teacher can accept a request');
    if (s.status !== 'requested') throw new ApiError(400, 'This request can no longer be accepted (it is ' + s.status + ')');
    const bal = U.balanceOf(s.learner_id);
    if (bal < s.price) {
      db.prepare("UPDATE sessions SET status='declined', decline_reason=? WHERE id=?").run('Learner no longer has enough credits', s.id);
      U.notify(s.learner_id, 'session', 'Request declined', 'Your request #' + s.id + ' was declined because your balance no longer covers the price.', '#/app/wallet');
      throw new ApiError(400, 'The learner no longer has enough credits. The request was declined automatically.');
    }
    U.addLedger(s.learner_id, -s.price, 'reserve', 'session:' + s.id, 'reserve:session:' + s.id, 'Reserved for session #' + s.id);
    db.prepare("UPDATE sessions SET status='accepted' WHERE id=?").run(s.id);
    U.notify(s.learner_id, 'session', 'Request accepted', user.name + ' accepted your request for ' + U.fmtDate(s.date) + ' at ' + s.start_time + '. ' + s.price + ' credit(s) are now reserved.', '#/app/sessions');
    return { ok: true, session: view(getSession(s.id), user) };
  }, { auth: 'active' });

  r.post('/api/sessions/:id/decline', ({ user, params, body }) => {
    const db = getDb();
    const s = getSession(params.id);
    if (s.teacher_id !== user.id) throw new ApiError(403, 'Only the teacher can decline a request');
    if (s.status !== 'requested') throw new ApiError(400, 'This request can no longer be declined');
    const reason = str(body.reason, 'Reason', { max: 200 }) || 'Not available at this time';
    db.prepare("UPDATE sessions SET status='declined', decline_reason=? WHERE id=?").run(reason, s.id);
    U.notify(s.learner_id, 'session', 'Request declined', user.name + ' declined your request: ' + reason, '#/app/sessions');
    return { ok: true, session: view(getSession(s.id), user) };
  }, { auth: 'active' });

  r.post('/api/sessions/:id/cancel', ({ user, params }) => {
    const db = getDb();
    const s = getSession(params.id);
    if (s.learner_id !== user.id && s.teacher_id !== user.id) throw new ApiError(403, 'This is not your session');
    const otherId = notifyOther(s, user);
    if (s.status === 'requested') {
      db.prepare("UPDATE sessions SET status='cancelled' WHERE id=?").run(s.id);
      U.notify(otherId, 'session', 'Request withdrawn', user.name + ' withdrew the session request #' + s.id + '.', '#/app/sessions');
      return { ok: true, session: view(getSession(s.id), user) };
    }
    if (s.status !== 'accepted') throw new ApiError(400, 'Only a pending or accepted session can be cancelled');
    if (Date.now() >= U.sessionStartMs(s) - 12 * U.HOUR) throw new ApiError(400, 'Sessions can only be cancelled at least 12 hours before the start time', 'CANCEL_WINDOW');
    db.prepare("UPDATE sessions SET status='cancelled' WHERE id=?").run(s.id);
    U.addLedger(s.learner_id, s.price, 'refund', 'session:' + s.id, 'refund:session:' + s.id, 'Refund for cancelled session #' + s.id);
    U.notify(otherId, 'session', 'Session cancelled', user.name + ' cancelled session #' + s.id + '. The reserved credits were refunded.', '#/app/sessions');
    U.notify(s.learner_id, 'wallet', 'Credits refunded', s.price + ' credit(s) from session #' + s.id + ' were returned to your balance.', '#/app/wallet');
    return { ok: true, session: view(getSession(s.id), user) };
  }, { auth: 'active' });

  r.post('/api/sessions/:id/reschedule', ({ user, params, body }) => {
    const db = getDb();
    const s = getSession(params.id);
    if (s.learner_id !== user.id && s.teacher_id !== user.id) throw new ApiError(403, 'This is not your session');
    if (s.status !== 'accepted') throw new ApiError(400, 'Only an accepted session can be rescheduled');
    if (s.reschedule_date) throw new ApiError(400, 'There is already a reschedule proposal waiting for an answer');
    const date = str(body.date, 'Date', { required: true, pattern: DATE_RE, message: 'Date must look like 2026-12-20' });
    const start = str(body.start_time, 'Start time', { required: true, pattern: TIME_RE, message: 'Start time must look like 14:00' });
    const end = str(body.end_time, 'End time', { required: true, pattern: TIME_RE, message: 'End time must look like 15:00' });
    if (end <= start) throw new ApiError(400, 'The end time must be after the start time');
    if (U.sessionStartMs({ date, start_time: start }) < Date.now()) throw new ApiError(400, 'Pick a date and time in the future');
    if (!slotMatches(s.skill_id, date, start, end)) throw new ApiError(400, 'The new time is outside the offered slots of this skill');
    if (hasConflict(s.learner_id, date, start, end, s.id) || hasConflict(s.teacher_id, date, start, end, s.id)) throw new ApiError(409, 'Someone already has a session at that time');
    db.prepare('UPDATE sessions SET reschedule_date=?, reschedule_start=?, reschedule_end=?, reschedule_by=?, reschedule_at=? WHERE id=?').run(date, start, end, user.id, U.nowIso(), s.id);
    U.notify(notifyOther(s, user), 'session', 'Reschedule proposed', user.name + ' proposed a new time for session #' + s.id + ': ' + U.fmtDate(date) + ' ' + start + '-' + end + '. Answer within 24 hours or the original time stays.', '#/app/sessions/' + s.id);
    return { ok: true, session: view(getSession(s.id), user) };
  }, { auth: 'active' });

  r.post('/api/sessions/:id/reschedule/respond', ({ user, params, body }) => {
    const db = getDb();
    const s = getSession(params.id);
    if (s.learner_id !== user.id && s.teacher_id !== user.id) throw new ApiError(403, 'This is not your session');
    if (!s.reschedule_date || s.reschedule_by === user.id) throw new ApiError(400, 'There is no proposal for you to answer');
    if (s.reschedule_at && Date.now() > new Date(U.addHours(s.reschedule_at, 24)).getTime()) {
      db.prepare('UPDATE sessions SET reschedule_date=NULL, reschedule_start=NULL, reschedule_end=NULL, reschedule_by=NULL, reschedule_at=NULL WHERE id=?').run(s.id);
      throw new ApiError(400, 'This reschedule proposal expired after 24 hours. The original time stays.');
    }
    if (body.accept) {
      db.prepare('UPDATE sessions SET date=?, start_time=?, end_time=?, reschedule_date=NULL, reschedule_start=NULL, reschedule_end=NULL, reschedule_by=NULL, reschedule_at=NULL WHERE id=?')
        .run(s.reschedule_date, s.reschedule_start, s.reschedule_end, s.id);
      U.notify(s.reschedule_by, 'session', 'Reschedule accepted', 'Session #' + s.id + ' moved to ' + U.fmtDate(s.reschedule_date) + ' ' + s.reschedule_start + '.', '#/app/sessions');
    } else {
      db.prepare('UPDATE sessions SET reschedule_date=NULL, reschedule_start=NULL, reschedule_end=NULL, reschedule_by=NULL, reschedule_at=NULL WHERE id=?').run(s.id);
      U.notify(s.reschedule_by, 'session', 'Reschedule declined', 'The proposed time for session #' + s.id + ' was declined. The original time stays.', '#/app/sessions');
    }
    return { ok: true, session: view(getSession(s.id), user) };
  }, { auth: 'active' });

  r.post('/api/sessions/:id/confirm', ({ user, params }) => {
    const db = getDb();
    const s = getSession(params.id);
    if (s.learner_id !== user.id && s.teacher_id !== user.id) throw new ApiError(403, 'This is not your session');
    if (s.status !== 'accepted') throw new ApiError(400, 'Only an accepted session can be confirmed');
    if (Date.now() < U.sessionStartMs(s)) throw new ApiError(400, 'You can confirm completion only after the session has started');
    const col = s.learner_id === user.id ? 'confirmed_learner' : 'confirmed_teacher';
    if (s[col]) throw new ApiError(400, 'You already confirmed this session');
    db.prepare('UPDATE sessions SET ' + col + '=1 WHERE id=?').run(s.id);
    const fresh = getSession(s.id);
    const otherId = notifyOther(s, user);
    if (fresh.confirmed_learner && fresh.confirmed_teacher) {
      U.completeSession(fresh, false);
    } else {
      U.notify(otherId, 'session', 'Completion confirmation', user.name + ' confirmed that session #' + fresh.id + ' took place. Confirm it too so the credits are released.', '#/app/sessions');
    }
    return { ok: true, session: view(getSession(s.id), user), completed: getSession(s.id).status === 'completed' };
  }, { auth: 'active' });

  r.post('/api/sessions/:id/noshow', ({ user, params }) => {
    const db = getDb();
    const s = getSession(params.id);
    if (s.learner_id !== user.id) throw new ApiError(403, 'Only the learner can report a no-show');
    if (s.status !== 'accepted') throw new ApiError(400, 'Only an accepted session can be reported');
    const end = U.sessionEndMs(s);
    if (Date.now() < end) throw new ApiError(400, 'You can report a no-show only after the session end time');
    if (Date.now() > end + 24 * U.HOUR) throw new ApiError(400, 'The no-show window (24 hours after the session) has closed');
    db.prepare("UPDATE sessions SET status='no_show', completed_at=? WHERE id=?").run(U.nowIso(), s.id);
    U.addLedger(s.learner_id, s.price, 'refund', 'session:' + s.id, 'refund:session:' + s.id, 'Refund: teacher did not attend session #' + s.id);
    U.notify(s.learner_id, 'wallet', 'Credits refunded', s.price + ' credit(s) were refunded because the teacher did not attend session #' + s.id + '.', '#/app/wallet');
    U.notify(s.teacher_id, 'moderation', 'No-show reported', user.name + ' reported that you did not attend session #' + s.id + '. The credits were refunded. You can be reported to the admin.', '#/app/sessions');
    U.notifyAdmins('moderation', 'No-show report', 'Session #' + s.id + ' was marked as no-show by the learner.', '#/app/admin/reports');
    return { ok: true, session: view(getSession(s.id), user) };
  }, { auth: 'active' });

  // ---------- S6 Ratings ----------
  r.post('/api/sessions/:id/rate', ({ user, params, body }) => {
    const db = getDb();
    const s = getSession(params.id);
    if (s.learner_id !== user.id && s.teacher_id !== user.id) throw new ApiError(403, 'This is not your session');
    if (s.status !== 'completed') throw new ApiError(400, 'You can rate only a completed session');
    const isLearner = s.learner_id === user.id;
    const role = isLearner ? 'learner' : 'teacher';
    const ratee = isLearner ? s.teacher_id : s.learner_id;
    const stars = num(body.stars, 'Stars', { int: true, min: 1, max: 5 });
    const review = str(body.review, 'Review', { max: 400 });
    try {
      db.prepare('INSERT INTO ratings(session_id, rater_id, ratee_id, rater_role, stars, review, created_at) VALUES (?,?,?,?,?,?,?)')
        .run(s.id, user.id, ratee, role, stars, review, U.nowIso());
    } catch (e) {
      throw new ApiError(409, 'You already rated this session');
    }
    U.notify(ratee, 'rating', 'New rating', user.name + ' rated you ' + stars + ' star(s)' + (isLearner ? ' as a teacher.' : ' as a learner.'), '#/app/profile');
    return { ok: true, session: view(getSession(s.id), user) };
  }, { auth: 'active' });

  r.get('/api/users/:id/ratings', ({ params }) => {
    const db = getDb();
    const rows = db.prepare(`SELECT r.stars, r.review, r.created_at, r.rater_role, u.name AS rater_name, u.color AS rater_color
                             FROM ratings r JOIN users u ON u.id=r.rater_id WHERE r.ratee_id=? ORDER BY r.id DESC LIMIT 30`).all(Number(params.id));
    return { ratings: rows, reputation: U.avgRating(Number(params.id), 'learner') };
  }, { auth: 'active' });

  // ---------- S8 Chat ----------
  function mustParticipate(s, user) {
    if (s.learner_id !== user.id && s.teacher_id !== user.id) throw new ApiError(403, 'This is not your session');
  }

  r.get('/api/sessions/:id/messages', ({ user, params }) => {
    U.sweep();
    const db = getDb();
    const s = getSession(params.id);
    mustParticipate(s, user);
    const msgs = db.prepare('SELECT m.*, u.name AS sender_name, u.color AS sender_color FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.session_id=? ORDER BY m.id').all(s.id);
    db.prepare('UPDATE messages SET read_at=? WHERE session_id=? AND sender_id<>? AND read_at IS NULL').run(U.nowIso(), s.id, user.id);
    return { messages: msgs, session: view(s, user) };
  }, { auth: 'active' });

  r.post('/api/sessions/:id/messages', ({ user, params, body }) => {
    const db = getDb();
    const s = getSession(params.id);
    mustParticipate(s, user);
    const end = U.sessionEndMs(s);
    const now = Date.now();
    if (now > end + 90 * U.HOUR * 24) throw new ApiError(400, 'This conversation was deleted 90 days after the session.');
    if (s.status !== 'requested' && s.status !== 'accepted') {
      if (s.status === 'completed') throw new ApiError(400, 'This conversation is read-only because the session is completed.');
      throw new ApiError(400, 'This conversation is closed.');
    }
    if (now > end + 30 * U.HOUR * 24) throw new ApiError(400, 'This conversation is read-only 30 days after the session.');
    const otherId = notifyOther(s, user);
    const blocked = db.prepare('SELECT 1 AS x FROM blocks WHERE user_id=? AND blocked_id=?').get(otherId, user.id);
    if (blocked) throw new ApiError(403, 'You cannot send messages to this participant.');
    const text = str(body.text, 'Message', { required: true, max: 1000 });
    const res = db.prepare('INSERT INTO messages(session_id, sender_id, text, created_at) VALUES (?,?,?,?)').run(s.id, user.id, text, U.nowIso());
    U.notify(otherId, 'message', 'New message from ' + user.name, text.slice(0, 90) + (text.length > 90 ? '...' : ''), '#/app/sessions/' + s.id);
    return { ok: true, message: db.prepare('SELECT m.*, u.name AS sender_name, u.color AS sender_color FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.id=?').get(Number(res.lastInsertRowid)) };
  }, { auth: 'active' });
};
