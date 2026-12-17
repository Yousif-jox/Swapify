'use strict';
// S2 - Skill Management (skills, availability, learning interests)
const { getDb } = require('../db');
const U = require('../util');
const { ApiError, str, num } = U;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const FORMATS = ['Online', 'On campus', 'Either'];

function skillView(s) {
  const db = getDb();
  const cat = db.prepare('SELECT name FROM categories WHERE id=?').get(s.category_id);
  const slots = db.prepare('SELECT * FROM availability WHERE skill_id=? ORDER BY day, start_time').all(s.id);
  return { ...s, category: cat ? cat.name : 'Uncategorised', slots };
}

function mustOwnSkill(user, id) {
  const db = getDb();
  const s = db.prepare('SELECT * FROM skills WHERE id=?').get(Number(id));
  if (!s) throw new ApiError(404, 'Skill not found');
  if (s.owner_id !== user.id) throw new ApiError(403, 'This is not your skill');
  return s;
}

function validatePrice(price) {
  const p = num(price, 'Price', { int: true });
  const policy = U.currentPolicy();
  if (p < policy.min_price || p > policy.max_price) {
    throw new ApiError(400, 'Price must be between ' + policy.min_price + ' and ' + policy.max_price + ' credits per hour (current policy v' + policy.version + ')');
  }
  return p;
}

module.exports = function register(r) {
  r.get('/api/categories', () => {
    return { categories: getDb().prepare('SELECT id, name FROM categories WHERE active=1 ORDER BY name').all() };
  });

  r.get('/api/skills/mine', ({ user }) => {
    const rows = getDb().prepare('SELECT * FROM skills WHERE owner_id=? ORDER BY status, id DESC').all(user.id);
    return { skills: rows.map(skillView) };
  }, { auth: 'active' });

  r.post('/api/skills', ({ user, body }) => {
    const db = getDb();
    const title = str(body.title, 'Skill title', { required: true, min: 3, max: 80 });
    const category = db.prepare('SELECT * FROM categories WHERE id=? AND active=1').get(num(body.category_id, 'Category', { int: true }));
    if (!category) throw new ApiError(400, 'Pick an active category');
    const description = str(body.description, 'Description', { max: 600 });
    const price = validatePrice(body.price);
    const level = LEVELS.includes(body.level) ? body.level : 'Beginner';
    const format = FORMATS.includes(body.format) ? body.format : 'Online';
    const res = db.prepare("INSERT INTO skills(owner_id, title, category_id, description, price, level, format, status, created_at) VALUES (?,?,?,?,?,?,?,'active',?)")
      .run(user.id, title, category.id, description, price, level, format, U.nowIso());
    const skill = skillView(db.prepare('SELECT * FROM skills WHERE id=?').get(Number(res.lastInsertRowid)));
    return { ok: true, skill };
  }, { auth: 'active' });

  r.patch('/api/skills/:id', ({ user, params, body }) => {
    const db = getDb();
    const s = mustOwnSkill(user, params.id);
    const title = body.title !== undefined ? str(body.title, 'Skill title', { required: true, min: 3, max: 80 }) : s.title;
    let categoryId = s.category_id;
    if (body.category_id !== undefined) {
      const c = db.prepare('SELECT * FROM categories WHERE id=? AND active=1').get(num(body.category_id, 'Category', { int: true }));
      if (!c) throw new ApiError(400, 'Pick an active category');
      categoryId = c.id;
    }
    const description = body.description !== undefined ? str(body.description, 'Description', { max: 600 }) : s.description;
    const price = body.price !== undefined ? validatePrice(body.price) : s.price;
    const level = body.level !== undefined && LEVELS.includes(body.level) ? body.level : s.level;
    const format = body.format !== undefined && FORMATS.includes(body.format) ? body.format : s.format;
    db.prepare('UPDATE skills SET title=?, category_id=?, description=?, price=?, level=?, format=? WHERE id=?')
      .run(title, categoryId, description, price, level, format, s.id);
    return { ok: true, skill: skillView(db.prepare('SELECT * FROM skills WHERE id=?').get(s.id)) };
  }, { auth: 'active' });

  r.post('/api/skills/:id/archive', ({ user, params }) => {
    const s = mustOwnSkill(user, params.id);
    getDb().prepare("UPDATE skills SET status='archived' WHERE id=?").run(s.id);
    return { ok: true };
  }, { auth: 'active' });

  r.post('/api/skills/:id/activate', ({ user, params }) => {
    const db = getDb();
    const s = mustOwnSkill(user, params.id);
    const cat = db.prepare('SELECT * FROM categories WHERE id=? AND active=1').get(s.category_id);
    if (!cat) throw new ApiError(400, 'The category of this skill was deactivated. Edit the skill and pick an active category first.');
    db.prepare("UPDATE skills SET status='active' WHERE id=?").run(s.id);
    return { ok: true };
  }, { auth: 'active' });

  r.post('/api/skills/:id/slots', ({ user, params, body }) => {
    const db = getDb();
    const s = mustOwnSkill(user, params.id);
    const day = num(body.day, 'Day', { int: true, min: 0, max: 6 });
    const start = str(body.start_time, 'Start time', { required: true, pattern: TIME_RE, message: 'Start time must look like 14:00' });
    const end = str(body.end_time, 'End time', { required: true, pattern: TIME_RE, message: 'End time must look like 15:00' });
    if (end <= start) throw new ApiError(400, 'The end time must be after the start time');
    const res = db.prepare('INSERT INTO availability(skill_id, day, start_time, end_time) VALUES (?,?,?,?)').run(s.id, day, start, end);
    return { ok: true, slot: db.prepare('SELECT * FROM availability WHERE id=?').get(Number(res.lastInsertRowid)) };
  }, { auth: 'active' });

  r.delete('/api/skills/slots/:id', ({ user, params }) => {
    const db = getDb();
    const slot = db.prepare('SELECT * FROM availability WHERE id=?').get(Number(params.id));
    if (!slot) throw new ApiError(404, 'Slot not found');
    const s = db.prepare('SELECT * FROM skills WHERE id=?').get(slot.skill_id);
    if (!s || s.owner_id !== user.id) throw new ApiError(403, 'This is not your slot');
    db.prepare('DELETE FROM availability WHERE id=?').run(slot.id);
    return { ok: true };
  }, { auth: 'active' });

  r.get('/api/interests', ({ user }) => {
    const rows = getDb().prepare('SELECT i.id, i.category_id, i.skill_name, i.created_at, c.name AS category FROM interests i JOIN categories c ON c.id=i.category_id WHERE i.user_id=? ORDER BY i.id DESC').all(user.id);
    return { interests: rows };
  }, { auth: 'active' });

  r.post('/api/interests', ({ user, body }) => {
    const db = getDb();
    const c = db.prepare('SELECT * FROM categories WHERE id=? AND active=1').get(num(body.category_id, 'Category', { int: true }));
    if (!c) throw new ApiError(400, 'Pick an active category');
    const name = str(body.skill_name, 'Skill name', { max: 60 });
    const dup = db.prepare('SELECT 1 AS x FROM interests WHERE user_id=? AND category_id=? AND skill_name=?').get(user.id, c.id, name);
    if (dup) throw new ApiError(409, 'This interest is already on your list');
    const res = db.prepare('INSERT INTO interests(user_id, category_id, skill_name, created_at) VALUES (?,?,?,?)').run(user.id, c.id, name, U.nowIso());
    return { ok: true, interest: { id: Number(res.lastInsertRowid), category_id: c.id, category: c.name, skill_name: name, created_at: U.nowIso() } };
  }, { auth: 'active' });

  r.delete('/api/interests/:id', ({ user, params }) => {
    const db = getDb();
    const row = db.prepare('SELECT * FROM interests WHERE id=? AND user_id=?').get(Number(params.id), user.id);
    if (!row) throw new ApiError(404, 'Interest not found');
    db.prepare('DELETE FROM interests WHERE id=?').run(row.id);
    return { ok: true };
  }, { auth: 'active' });
};
