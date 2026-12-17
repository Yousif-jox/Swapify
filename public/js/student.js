'use strict';

/* ================================================================== shared helpers */
const skillCache = {};

function needsAction(s) {
  return !!(s.can.accept || s.can.respond_reschedule || (s.can.confirm && !s.confirmed.me));
}
function bySchedule(a, b) {
  return (a.date + ' ' + a.start_time).localeCompare(b.date + ' ' + b.start_time);
}
function pad2(n) { return String(n).padStart(2, '0'); }
function ymdOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

function slotOccurrences(slots) {
  const out = [];
  const now = new Date();
  for (const s of slots) {
    let count = 0;
    for (let i = 0; i < 15 && count < 3; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      if (d.getDay() !== s.day) continue;
      const parts = s.start_time.split(':').map(Number);
      const st = new Date(d.getFullYear(), d.getMonth(), d.getDate(), parts[0], parts[1]);
      if (st.getTime() <= now.getTime()) continue;
      out.push({
        slotId: s.id, date: ymdOf(d), start_time: s.start_time, end_time: s.end_time, ts: st.getTime(),
        label: iDayShort(d.getDay()) + ' ' + d.getDate() + ' ' + iMonth(d.getMonth()) + ' · ' + timeRange(s)
      });
      count++;
    }
  }
  out.sort((a, b) => a.ts - b.ts);
  return out;
}

/* ------------------------------------------------------------------ skill card */
function skillCard(c, opts) {
  opts = opts || {};
  const t = c.teacher;
  skillCache[c.id] = c;
  return '<div class="skill-card">' +
    (c.reason ? '<span class="reason-chip">' + icon('sparkles', 13) + esc(c.reason) + '</span>' : '') +
    (t ? '<div class="sc-top" data-profile="' + t.id + '">' + avatar(t) + '<div class="who-cell"><b>' + esc(t.name) + '</b><span>' + esc(t.faculty || '') + (t.year ? ' · Year ' + t.year : '') + '</span></div><span class="sc-rep">' + repText(t.reputation) + '</span></div>' : '') +
    '<div><h3 data-profile="' + (t ? t.id : '') + '">' + esc(c.title) + '</h3><p class="sc-desc">' + esc(c.description || '') + '</p></div>' +
    '<div class="sc-meta"><span class="tag violet">' + esc(c.category) + '</span><span class="tag">' + esc(c.level) + '</span><span class="tag sky">' + esc(c.format) + '</span><span class="price-badge">' + c.price + ' credit' + (c.price > 1 ? 's' : '') + ' / hour</span></div>' +
    '<div class="sc-next">' + icon('clock', 15) + (c.next_slot ? '<span>Next slot: <b>' + esc(nextSlotText(c.next_slot)) + '</b></span>' : '<span>No upcoming slots right now</span>') + '</div>' +
    '<div class="sc-foot">' +
      '<button class="btn btn-primary btn-sm" data-book="' + c.id + '" type="button"' + (c.slots && c.slots.length ? '' : ' disabled') + '>' + icon('calendar', 15) + 'Book a slot</button>' +
      (t ? '<a class="btn btn-ghost btn-sm" href="#/app/users/' + t.id + '">Profile</a>' : '') +
      (opts.favKey ? '<button class="fav-btn' + (opts.saved ? ' on' : '') + '" data-fav="' + opts.favKey + '" type="button" title="Save teacher">' + icon('heart', 16) + '</button>' : '') +
    '</div>' +
  '</div>';
}

function wireSkillCards(root, onChanged) {
  on(root, 'click', '[data-profile]', (e, el) => {
    e.preventDefault();
    if (el.dataset.profile) location.hash = '#/app/users/' + el.dataset.profile;
  });
  qsa('[data-book]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = skillCache[Number(btn.dataset.book)];
      if (c) openBookingModal(c);
    });
  });
  qsa('[data-fav]', root).forEach((btn) => {
    btn.addEventListener('click', guard(async () => {
      const id = Number(btn.dataset.fav);
      if (btn.classList.contains('on')) {
        await api('DELETE', '/api/favourites/' + id);
        btn.classList.remove('on');
        toast('Removed from favourites');
      } else {
        await api('POST', '/api/favourites', { teacher_id: id });
        btn.classList.add('on');
        toast('Saved to favourites', 'ok');
      }
      if (onChanged) onChanged();
    }));
  });
}

/* ------------------------------------------------------------------ booking modal */
function openBookingModal(c) {
  const teacher = c.teacher || {};
  const occ = slotOccurrences(c.slots || []);
  const needsLink = c.format === 'Online' || c.format === 'Either';
  const needsPlace = c.format === 'On campus' || c.format === 'Either';
  const bal = App.user.balance;
  const slotsHtml = occ.length
    ? '<div class="slot-pick">' + occ.map((o, i) =>
        '<label class="' + (i === 0 ? 'sel' : '') + '"><input type="radio" name="slot" value="' + o.date + '|' + o.start_time + '|' + o.end_time + '"' + (i === 0 ? ' checked' : '') + '><span><b>' + esc(o.label) + '</b></span></label>').join('') + '</div>'
    : '<div class="form-error">This skill has no upcoming slots in the next two weeks.</div>';
  const body =
    '<div class="card" style="background:#f8f9fd;margin-bottom:16px;padding:14px 16px">' +
      '<div class="row">' + avatar(teacher || { name: c.title, color: '#6366f1' }) + '<div class="who-cell"><b>' + esc(c.title) + '</b><span>' + (teacher.name ? esc(teacher.name) + ' · ' : '') + esc(c.category) + ' · ' + esc(c.level) + ' · ' + esc(c.format) + '</span></div><span class="price-badge">' + c.price + ' credit' + (c.price > 1 ? 's' : '') + '</span></div>' +
    '</div>' +
    '<form id="bookForm" class="form-grid" novalidate>' +
      '<div class="form-error" id="bookErr" style="display:none"></div>' +
      '<div class="field"><label>Pick one of the offered slots</label>' + slotsHtml + '<span class="hint">The teacher set these weekly times. Sessions last the whole slot.</span></div>' +
      '<div class="field"><label>What do you want to focus on? <span class="muted">(optional)</span></label><input class="input" name="topic" maxlength="200" placeholder="e.g. I have an exam in two weeks and struggle with loops"></div>' +
      (needsLink ? '<div class="field"><label>Meeting link' + (c.format === 'Online' ? '' : ' (optional)') + '</label><input class="input" name="meeting_link" maxlength="300" placeholder="https://meet.google.com/..."></div>' : '') +
      (needsPlace ? '<div class="field"><label>Campus location' + (c.format === 'On campus' ? '' : ' (optional)') + '</label><input class="input" name="location" maxlength="120" placeholder="e.g. Library, 2nd floor"></div>' : '') +
      '<div class="' + (bal >= c.price ? 'alert alert-info' : 'alert alert-warn') + '">' + icon('info', 17) + '<div>' + (bal >= c.price
        ? 'You have <b>' + bal + ' credit' + (bal === 1 ? '' : 's') + '</b>. The ' + c.price + ' credit' + (c.price > 1 ? 's are' : ' is') + ' reserved only when the teacher accepts, and released back to you if the session is cancelled on time.'
        : 'You have <b>' + bal + ' credit' + (bal === 1 ? '' : 's') + '</b> but this session costs ' + c.price + '. Offer a skill to earn credits first.') + '</div></div>' +
    '</form>';
  const foot = '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn btn-primary" data-submit type="button"' + (occ.length ? '' : ' disabled') + '>Send request</button>';
  const m = openModal({ title: 'Book ' + c.title, sub: teacher.name ? 'with ' + teacher.name : '', body, footer: foot, wide: true });
  qsa('input[name=slot]', m.el).forEach((r) => r.addEventListener('change', () => {
    qsa('.slot-pick label', m.el).forEach(l => l.classList.toggle('sel', l.contains(r) && r.checked));
  }));
  const errBox = qs('#bookErr', m.el);
  qs('[data-cancel]', m.el).addEventListener('click', m.close);
  qs('[data-submit]', m.el).addEventListener('click', async (e) => {
    errBox.style.display = 'none';
    const form = qs('#bookForm', m.el);
    const v = formValues(form);
    if (!v.slot) { errBox.textContent = 'Pick a slot first.'; errBox.style.display = ''; return; }
    const parts = v.slot.split('|');
    await withBusy(e.currentTarget, async () => {
      try {
        const r = await api('POST', '/api/sessions', {
          skill_id: c.id, date: parts[0], start_time: parts[1], end_time: parts[2],
          topic: v.topic || '', meeting_link: v.meeting_link || '', location: v.location || ''
        });
        m.close();
        toast('Request sent! ' + (teacher.name || 'The teacher') + ' has 24 hours to answer.', 'ok');
        const target = '#/app/sessions/' + r.session.id;
        if (location.hash === target) render(); else location.hash = target;
      } catch (err) {
        errBox.textContent = err.message; errBox.style.display = '';
      }
    });
  });
}

/* ================================================================== dashboard */
async function DashboardView({ root }) {
  const [me, sres, nres] = await Promise.all([refreshMe(), api('GET', '/api/sessions'), api('GET', '/api/notifications')]);
  const sessions = sres.sessions;
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const first = me.name.split(' ')[0];
  const doneT = sessions.filter(s => s.status === 'completed' && s.role === 'teacher').length;
  const doneL = sessions.filter(s => s.status === 'completed' && s.role === 'learner').length;
  const reserved = sessions.filter(s => s.status === 'accepted' && s.role === 'learner').reduce((a, s) => a + s.price, 0);
  const attention = sessions.filter(needsAction);
  const upcoming = sessions.filter(s => ['accepted', 'requested'].includes(s.status)).sort(bySchedule).slice(0, 4);
  const rep = me.reputation || { count: 0, score: 3.5 };
  const today = new Date();
  const dateStr = iDayName(today.getDay()) + (isAr() ? '، ' : ', ') + today.getDate() + ' ' + iMonth(today.getMonth()) + ' ' + today.getFullYear();

  function attentionText(s) {
    const who = s.other.name.split(' ')[0];
    if (s.can.accept) return who + ' is waiting for your answer to a ' + s.price + '-credit request';
    if (s.can.respond_reschedule) return who + ' proposed moving this session to ' + fmtDateShort(s.reschedule.date) + ' at ' + s.reschedule.start_time;
    if (s.can.confirm && !s.confirmed.me) return s.confirmed.other ? who + ' confirmed. Confirm your side to release the credits' : 'The session time has passed. Confirm it took place';
    return '';
  }

  root.innerHTML =
    '<div class="card mb-16" style="background:linear-gradient(135deg,#1e1b4b,#4338ca 60%,#6d28d9);color:#fff;border:none;padding:26px 28px;display:flex;gap:20px;align-items:center;flex-wrap:wrap">' +
      '<div style="flex:1;min-width:240px"><div style="color:#c7d2fe;font-size:.86rem">' + esc(dateStr) + '</div><h2 style="font-size:1.6rem;margin-top:4px">' + greet + ', ' + esc(first) + '</h2>' +
      '<p style="margin:6px 0 0;color:#dbe2ff;font-size:.94rem">' + (attention.length ? 'You have <b>' + attention.length + '</b> session' + (attention.length > 1 ? 's' : '') + ' that need' + (attention.length > 1 ? '' : 's') + ' your attention.' : 'Nothing needs your attention right now. Explore a new skill or check your matches.') + '</p></div>' +
      '<div class="row"><a class="btn" style="background:rgba(255,255,255,.14);color:#fff;border-color:rgba(255,255,255,.25)" href="#/app/explore">' + icon('search', 16) + 'Explore skills</a>' +
      '<a class="btn" style="background:#fff;color:#3730a3" href="#/app/skills">' + icon('plus', 16) + 'Offer a skill</a></div>' +
    '</div>' +

    '<div class="grid g4 mb-16">' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#fff7e6;color:#d97706">' + icon('wallet', 17) + '</span>Credits</div><div class="s-val">' + me.balance + '</div><div class="s-sub">' + (reserved ? reserved + ' reserved for accepted sessions' : 'None reserved right now') + '</div></div>' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#e7f9f2;color:#047857">' + icon('check', 17) + '</span>Completed sessions</div><div class="s-val">' + (doneT + doneL) + '</div><div class="s-sub">' + doneT + ' taught · ' + doneL + ' attended</div></div>' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#f1ebff;color:#6d28d9">' + icon('star', 17) + '</span>Reputation as teacher</div><div class="s-val">' + rep.score.toFixed(2) + '</div><div class="s-sub">' + (rep.count ? rep.count + ' review' + (rep.count > 1 ? 's' : '') + ' from learners' : 'No reviews yet · neutral 3.50 start') + '</div></div>' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#e3f4fd;color:#0369a1">' + icon('calendar', 17) + '</span>Upcoming sessions</div><div class="s-val">' + upcoming.filter(s => s.status === 'accepted').length + '</div><div class="s-sub">' + upcoming.filter(s => s.status === 'requested').length + ' request(s) waiting for an answer</div></div>' +
    '</div>' +

    '<div class="grid g-2-1">' +
      '<div class="stack">' +
        (attention.length ?
        '<div class="card"><div class="card-head"><h3 class="card-title">Needs your attention</h3><span class="tag amber">' + attention.length + '</span></div><div class="stack" style="gap:10px">' +
          attention.map(s =>
            '<div class="row" style="padding:12px 14px;border:1px solid var(--line);border-radius:13px;flex-wrap:wrap;gap:12px">' +
              avatar(s.other) +
              '<div style="flex:1;min-width:180px"><b style="font-size:.93rem">' + esc(s.skill.title) + '</b><div class="small muted">' + esc(attentionText(s)) + '</div></div>' +
              '<a class="btn btn-primary btn-sm" href="#/app/sessions/' + s.id + '">Open</a>' +
            '</div>').join('') +
        '</div></div>' : '') +

        '<div class="card"><div class="card-head"><h3 class="card-title">Upcoming and pending</h3><a class="right small" href="#/app/sessions">All sessions →</a></div>' +
          (upcoming.length ? '<div class="stack" style="gap:10px">' + upcoming.map(sessionCard).join('') + '</div>'
            : emptyBox('calendar', 'No sessions yet', 'Find a skill you want to learn and book your first slot.', '<a class="btn btn-primary" href="#/app/explore">Explore skills</a>')) +
        '</div>' +
      '</div>' +

      '<div class="stack">' +
        '<div class="card"><div class="card-head"><h3 class="card-title">' + icon('sparkles', 16) + ' Quick actions</h3></div>' +
          '<div class="stack" style="gap:8px">' +
            '<a class="btn btn-soft btn-block" style="justify-content:flex-start" href="#/app/explore">' + icon('search', 16) + ' Find a skill to learn</a>' +
            '<a class="btn btn-ghost btn-block" style="justify-content:flex-start" href="#/app/matches">' + icon('sparkles', 16) + ' See my matches</a>' +
            '<a class="btn btn-ghost btn-block" style="justify-content:flex-start" href="#/app/skills">' + icon('book', 16) + ' Manage my skills and slots</a>' +
            '<a class="btn btn-ghost btn-block" style="justify-content:flex-start" href="#/app/interests">' + icon('heart', 16) + ' Update learning interests</a>' +
            '<a class="btn btn-ghost btn-block" style="justify-content:flex-start" href="#/app/wallet">' + icon('wallet', 16) + ' Open my wallet</a>' +
          '</div></div>' +
        '<div class="card"><div class="card-head"><h3 class="card-title">Latest notifications</h3><a class="right small" href="#/app/notifications">See all →</a></div>' +
          (nres.notifications.length ? '<div class="stack" style="gap:12px">' + nres.notifications.slice(0, 4).map(n =>
            '<a href="' + esc(n.link || '#/app/notifications') + '" style="text-decoration:none;color:inherit;display:flex;gap:10px"><span class="notif-dot" style="width:8px;height:8px;border-radius:50%;margin-top:6px;flex:none;background:' + (n.read_at ? '#cbd5e1' : 'var(--primary)') + '"></span><span><b class="small">' + esc(n.title) + '</b><div class="tiny muted">' + esc(n.body) + '</div><div class="tiny" style="color:#94a3b8">' + esc(timeAgo(n.created_at)) + '</div></span></a>').join('') + '</div>'
            : '<p class="small muted" style="margin:0">Nothing yet.</p>') +
        '</div>' +
      '</div>' +
    '</div>';
  on(root, 'click', '[data-session]', (e, el) => { if (!e.target.closest('a')) location.hash = '#/app/sessions/' + el.dataset.session; });
}

/* ================================================================== explore */
async function ExploreView({ root, query }) {
  const [catsRes, favRes] = await Promise.all([api('GET', '/api/categories'), api('GET', '/api/favourites')]);
  const cats = catsRes.categories;
  const saved = new Set(favRes.favourites.map(f => f.id));
  const q = { q: query.q || '', category: query.category || '', day: query.day || '', minPrice: query.minPrice || '', maxPrice: query.maxPrice || '', minRating: query.minRating || '', sort: query.sort || 'relevance' };

  root.innerHTML =
    '<div class="page-head"><div><h2>Explore skills</h2><p>' + cats.length + ' categories · every listing is offered by an approved AIU student.</p></div></div>' +
    '<form class="card mb-16" id="exploreForm" style="padding:16px">' +
      '<div class="row wrap" style="gap:10px;align-items:flex-end">' +
        '<div class="field" style="flex:2;min-width:200px"><label>Search</label><input class="input" name="q" value="' + esc(q.q) + '" placeholder="Skill, topic or teacher name"></div>' +
        '<div class="field" style="flex:1;min-width:140px"><label>Category</label><select class="select" name="category"><option value="">All categories</option>' + cats.map(c => '<option value="' + c.id + '"' + (String(c.id) === String(q.category) ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select></div>' +
        '<div class="field" style="flex:1;min-width:120px"><label>Weekday</label><select class="select" name="day"><option value="">Any day</option>' + DAY_NAMES.map((d, i) => '<option value="' + i + '"' + (String(i) === String(q.day) ? ' selected' : '') + '>' + iDayName(i) + '</option>').join('') + '</select></div>' +
        '<div class="field" style="width:110px"><label>Max price</label><select class="select" name="maxPrice"><option value="">Any</option><option value="1"' + (q.maxPrice === '1' ? ' selected' : '') + '>1 credit</option><option value="2"' + (q.maxPrice === '2' ? ' selected' : '') + '>≤ 2</option><option value="3"' + (q.maxPrice === '3' ? ' selected' : '') + '>≤ 3</option></select></div>' +
        '<div class="field" style="width:130px"><label>Min rating</label><select class="select" name="minRating"><option value="">Any</option><option value="3.5"' + (q.minRating === '3.5' ? ' selected' : '') + '>3.5+</option><option value="4"' + (q.minRating === '4' ? ' selected' : '') + '>4.0+</option><option value="4.5"' + (q.minRating === '4.5' ? ' selected' : '') + '>4.5+</option></select></div>' +
        '<div class="field" style="width:150px"><label>Sort by</label><select class="select" name="sort"><option value="relevance"' + (q.sort === 'relevance' ? ' selected' : '') + '>Top rated</option><option value="price_asc"' + (q.sort === 'price_asc' ? ' selected' : '') + '>Price: low to high</option><option value="price_desc"' + (q.sort === 'price_desc' ? ' selected' : '') + '>Price: high to low</option><option value="newest"' + (q.sort === 'newest' ? ' selected' : '') + '>Newest</option></select></div>' +
        '<button class="btn btn-primary" type="submit">' + icon('search', 16) + 'Search</button>' +
        '<button class="btn btn-ghost" type="button" id="exploreReset">Reset</button>' +
      '</div>' +
    '</form>' +
    '<div id="exploreResults"><div class="grid g3">' + '<div class="skeleton" style="height:260px"></div>'.repeat(6) + '</div></div>';

  const form = qs('#exploreForm', root);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = formValues(form);
    const p = new URLSearchParams();
    for (const k of ['q', 'category', 'day', 'maxPrice', 'minRating', 'sort']) if (v[k] && !(k === 'sort' && v[k] === 'relevance')) p.set(k, v[k].trim ? v[k].trim() : v[k]);
    const href = '#/app/explore' + (p.toString() ? '?' + p.toString() : '');
    if (location.hash === href) render(); else location.hash = href;
  });
  qs('#exploreReset', root).addEventListener('click', () => { location.hash = '#/app/explore'; });

  const params = new URLSearchParams();
  for (const k of Object.keys(q)) if (q[k] && !(k === 'sort' && q[k] === 'relevance')) params.set(k, q[k]);
  const res = await api('GET', '/api/search' + (params.toString() ? '?' + params.toString() : ''));
  const box = qs('#exploreResults', root);
  const hasFilter = Object.values(q).some(x => x && x !== 'relevance');
  if (!res.results.length) {
    box.innerHTML = '<div class="card">' + emptyBox('search', 'No skills match these filters', hasFilter ? 'Try removing a filter or searching with a different word.' : 'No active skills have been listed yet. Be the first to offer one.', (hasFilter ? '<button class="btn btn-ghost" type="button" onclick="location.hash=\'#/app/explore\'">Clear filters</button>' : '') + ' <a class="btn btn-primary" href="#/app/skills">Offer a skill</a>') + '</div>';
    return;
  }
  const cards = res.results.map(c => skillCard(c, { saved: saved.has(c.teacher.id), favKey: c.teacher.id }));
  box.innerHTML = '<div class="row between mb-12"><span class="small muted"><b>' + res.count + '</b> skill' + (res.count > 1 ? 's' : '') + ' found</span><span class="small muted">Your own listings are not shown here — manage them in <a href="#/app/skills">My skills</a>.</span></div><div class="grid g3">' + cards.join('') + '</div>';
  wireSkillCards(box, () => {});
}

/* ================================================================== matches */
async function MatchesView({ root }) {
  const [mres, ires, catsRes, favRes] = await Promise.all([api('GET', '/api/matches'), api('GET', '/api/interests'), api('GET', '/api/categories'), api('GET', '/api/favourites')]);
  const saved = new Set(favRes.favourites.map(f => f.id));
  const cats = catsRes.categories;

  root.innerHTML =
    '<div class="page-head"><div><h2>Matches for you</h2><p>' + esc(mres.reason) + ' · ' + mres.matches.length + ' suggestion' + (mres.matches.length === 1 ? '' : 's') + '</p></div>' +
      '<div class="actions"><button class="btn btn-ghost" id="toggleInterests" type="button">' + icon('heart', 16) + 'Edit interests (' + ires.interests.length + ')</button></div></div>' +

    '<div class="card mb-16" id="interestsCard" style="display:none">' +
      '<div class="card-head"><div><h3 class="card-title">Your learning interests</h3><p class="card-sub">Matches are built from these. Add a category or a specific skill name.</p></div></div>' +
      '<div id="interestChips" class="row wrap mb-12">' + (ires.interests.length ? ires.interests.map(i => '<span class="tag violet" style="padding:6px 10px;font-size:.84rem">' + esc(i.category) + (i.skill_name ? ' · ' + esc(i.skill_name) : '') + ' <button class="btn-link" data-del-interest="' + i.id + '" style="color:inherit;margin-left:4px;font-size:1rem;line-height:1" title="Remove">×</button></span>').join('') : '<span class="muted small">No interests yet. Without interests we show you the top rated skills.</span>') + '</div>' +
      '<form id="addInterestForm" class="row wrap" style="align-items:flex-end;gap:10px">' +
        '<div class="field" style="min-width:170px"><label>Category</label><select class="select" name="category_id">' + cats.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('') + '</select></div>' +
        '<div class="field" style="flex:1;min-width:180px"><label>Skill you want to learn <span class="muted">(optional)</span></label><input class="input" name="skill_name" maxlength="60" placeholder="e.g. Public speaking"></div>' +
        '<button class="btn btn-primary" type="submit">' + icon('plus', 16) + 'Add interest</button>' +
      '</form>' +
    '</div>' +

    (mres.matches.length
      ? '<div class="grid g3">' + mres.matches.map(c => skillCard(c, { saved: saved.has(c.teacher.id), favKey: c.teacher.id })).join('') + '</div>'
      : '<div class="card">' + emptyBox('sparkles', 'No matches yet', 'Add a few interests and we will suggest teachers for you.', '<a class="btn btn-primary" href="#/app/explore">Browse all skills</a>') + '</div>');

  const card = qs('#interestsCard', root);
  qs('#toggleInterests', root).addEventListener('click', () => { card.style.display = card.style.display === 'none' ? '' : 'none'; });
  if (!ires.interests.length) card.style.display = '';

  qs('#addInterestForm', root).addEventListener('submit', guard(async (e) => {
    e.preventDefault();
    const v = formValues(e.target);
    await api('POST', '/api/interests', { category_id: Number(v.category_id), skill_name: v.skill_name.trim() });
    toast('Interest added. Updating matches…', 'ok');
    render();
  }));
  on(root, 'click', '[data-del-interest]', guard(async (e, el) => {
    await api('DELETE', '/api/interests/' + el.dataset.delInterest);
    toast('Interest removed');
    render();
  }));
  wireSkillCards(root, () => {});

  mres.matches.forEach(c => {
    const el = qs('[data-book="' + c.id + '"]', root);
    if (!el) return;
    // dismiss sits next to the card footer; appended through the card cache
    const cardEl = el.closest('.skill-card');
    const btn = document.createElement('button');
    btn.className = 'btn btn-ghost btn-sm';
    btn.type = 'button';
    btn.title = 'Dismiss this suggestion';
    btn.innerHTML = icon('x', 14);
    btn.addEventListener('click', guard(async () => {
      await api('POST', '/api/matches/dismiss', { teacher_id: c.teacher.id });
      toast('Suggestion dismissed');
      render();
    }));
    cardEl.querySelector('.sc-foot').appendChild(btn);
  });
}

/* ================================================================== sessions */
function sessionCard(s) {
  const closed = ['completed', 'no_show', 'declined', 'cancelled', 'expired'].includes(s.status);
  const tileCls = s.status === 'completed' ? 'done' : closed ? 'dead' : '';
  let priceNote = '—';
  if (s.role === 'teacher') priceNote = s.status === 'completed' ? '<span class="price-badge">+' + s.price + '</span>' : '<span class="muted small">' + s.price + ' on completion</span>';
  else if (s.status === 'accepted') priceNote = '<span class="muted small">' + s.price + ' reserved</span>';
  else if (s.status === 'completed') priceNote = '<span class="muted small">' + s.price + ' paid</span>';
  else if (s.status === 'requested') priceNote = '<span class="muted small">' + s.price + ' on accept</span>';
  return '<div class="sess-card" data-session="' + s.id + '">' + dateTile(s.date, tileCls) +
    '<div style="min-width:0"><div class="row" style="gap:8px;flex-wrap:wrap"><h3>' + esc(s.skill.title) + '</h3>' + pill(s.status) +
      (needsAction(s) ? '<span class="tag amber">' + icon('alert', 12) + 'Needs action</span>' : '') +
      (s.unread_messages ? '<span class="tag sky">' + icon('message', 12) + s.unread_messages + ' new message' + (s.unread_messages > 1 ? 's' : '') + '</span>' : '') +
      (s.reschedule ? '<span class="tag amber">Reschedule proposed</span>' : '') + '</div>' +
      '<div class="sess-line"><span>' + icon('user', 14) + esc(s.role === 'learner' ? 'Teacher: ' : 'Learner: ') + esc(s.other.name) + '</span>' +
      '<span>' + icon('clock', 14) + esc(fmtDateShort(s.date) + ' · ' + s.start_time + '–' + s.end_time) + '</span>' +
      '<span>' + icon('wallet', 14) + s.price + ' credit' + (s.price > 1 ? 's' : '') + '</span></div></div>' +
    '<div class="sess-side"><span class="role-tag ' + s.role + '">' + (s.role === 'learner' ? 'Learning' : 'Teaching') + '</span>' + priceNote + '</div>' +
  '</div>';
}

async function SessionsView({ root, query }) {
  const res = await api('GET', '/api/sessions');
  const all = res.sessions.slice().sort((a, b) => {
    const aOpen = ['requested', 'accepted'].includes(a.status), bOpen = ['requested', 'accepted'].includes(b.status);
    if (aOpen !== bOpen) return aOpen ? -1 : 1;
    return aOpen ? bySchedule(a, b) : b.id - a.id;
  });
  const tabs = [
    { key: 'all', label: 'All', test: () => true },
    { key: 'action', label: 'Needs action', test: needsAction },
    { key: 'upcoming', label: 'Upcoming', test: s => ['requested', 'accepted'].includes(s.status) },
    { key: 'completed', label: 'Completed', test: s => s.status === 'completed' },
    { key: 'closed', label: 'Declined / cancelled', test: s => ['declined', 'cancelled', 'expired', 'no_show'].includes(s.status) }
  ];
  const active = tabs.find(t => t.key === (query.tab || 'all')) ? (query.tab || 'all') : 'all';
  const cur = tabs.find(t => t.key === active);

  root.innerHTML =
    '<div class="page-head"><div><h2>My sessions</h2><p>Requests, scheduled sessions and history — as a learner and as a teacher.</p></div>' +
      '<div class="actions"><a class="btn btn-ghost" href="#/app/explore">' + icon('search', 16) + 'Find a skill</a><a class="btn btn-primary" href="#/app/skills">' + icon('plus', 16) + 'Offer a skill</a></div></div>' +
    '<div class="tabs">' + tabs.map(t => '<button class="tab' + (t.key === active ? ' active' : '') + '" data-tab="' + t.key + '" type="button">' + esc(t.label) + '<span class="n">' + all.filter(t.test).length + '</span></button>').join('') + '</div>' +
    '<div id="sessList" class="stack" style="gap:12px"></div>';

  const list = all.filter(cur.test);
  const box = qs('#sessList', root);
  if (!list.length) {
    box.innerHTML = '<div class="card">' + emptyBox('calendar', active === 'all' ? 'No sessions yet' : 'Nothing in this tab', active === 'all' ? 'Book a skill you want to learn, or list a skill so others can book you.' : 'Try another tab to see your other sessions.', active === 'all' ? '<a class="btn btn-primary" href="#/app/explore">Explore skills</a>' : '') + '</div>';
  } else {
    box.innerHTML = list.map(sessionCard).join('');
  }
  on(root, 'click', '[data-session]', (e, el) => { location.hash = '#/app/sessions/' + el.dataset.session; });
  qsa('[data-tab]', root).forEach(b => b.addEventListener('click', () => {
    const p = b.dataset.tab === 'all' ? '' : '?tab=' + b.dataset.tab;
    location.hash = '#/app/sessions' + p;
  }));
}

/* ================================================================== session detail */
async function SessionDetailView({ root, params }) {
  const id = Number(params.id);
  let alive = true;
  let pollTimer = null;
  let current = null;
  onLeave(() => { alive = false; if (pollTimer) clearInterval(pollTimer); });

  on(root, 'click', '[data-act]', async (e, btn) => {
    const s = current;
    if (!s) return;
    const other = s.other;
    const act = btn.dataset.act;
    try {
      if (act === 'accept') {
        await withBusy(btn, async () => {
          await api('POST', '/api/sessions/' + id + '/accept', {});
          toast('Request accepted. ' + s.price + ' credit' + (s.price > 1 ? 's were' : ' was') + ' reserved from ' + other.name.split(' ')[0] + '.', 'ok');
          await refreshMe().catch(() => {});
          await load();
        });
      } else if (act === 'decline') {
        openDeclineModal(s);
      } else if (act === 'cancel') {
        const ok = await confirmDialog(s.status === 'requested' ? 'Withdraw request?' : 'Cancel this session?', s.status === 'requested' ? 'The teacher will be notified. No credits were reserved yet.' : 'The ' + s.price + ' reserved credit' + (s.price > 1 ? 's go' : ' goes') + ' back to the learner\'s wallet and ' + other.name + ' is notified.', s.status === 'requested' ? 'Withdraw' : 'Cancel session', true);
        if (!ok) return;
        await api('POST', '/api/sessions/' + id + '/cancel', {});
        toast(s.status === 'requested' ? 'Request withdrawn.' : 'Session cancelled. Credits refunded.', 'ok');
        await refreshMe().catch(() => {});
        await load();
      } else if (act === 'confirm') {
        await withBusy(btn, async () => {
          const r = await api('POST', '/api/sessions/' + id + '/confirm', {});
          if (r.completed) toast('Session completed! ' + (s.role === 'teacher' ? s.price + ' credit' + (s.price > 1 ? 's were' : ' was') + ' added to your wallet.' : 'Credits were released to ' + other.name.split(' ')[0] + '. Now rate the session.'), 'ok');
          else toast('Confirmed. Waiting for ' + other.name.split(' ')[0] + ' to confirm as well.', 'ok');
          await refreshMe().catch(() => {});
          await load();
        });
      } else if (act === 'noshow') {
        const ok = await confirmDialog('Report a no-show?', other.name + ' will be notified and the admins will see the report. Your ' + s.price + ' reserved credit' + (s.price > 1 ? 's are' : ' is') + ' refunded immediately.', 'Report no-show', true);
        if (!ok) return;
        await api('POST', '/api/sessions/' + id + '/noshow', {});
        toast('No-show reported. Credits refunded.', 'ok');
        await refreshMe().catch(() => {});
        await load();
      } else if (act === 'rs-ok' || act === 'rs-no') {
        await api('POST', '/api/sessions/' + id + '/reschedule/respond', { accept: act === 'rs-ok' });
        toast(act === 'rs-ok' ? 'New time accepted.' : 'Original time kept.', 'ok');
        await load();
      } else if (act === 'reschedule') {
        openRescheduleModal(s);
      } else if (act === 'rate') {
        openRateModal(s);
      } else if (act === 'block') {
        const ok = await confirmDialog('Block ' + other.name + '?', 'They will not be able to send you messages in sessions with you. You can unblock them later from Settings.', 'Block', true);
        if (!ok) return;
        await api('POST', '/api/blocks', { user_id: other.id });
        toast(other.name + ' is blocked.', 'ok');
      } else if (act === 'report') {
        openReportModal({ type: 'user', id: other.id, name: other.name });
      }
    } catch (err) { toast(err.message, 'err'); }
  });

  async function load() {
    const { session: s } = await api('GET', '/api/sessions/' + id);
    paint(s);
  }

  function paint(s) {
    current = s;
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    const closed = ['completed', 'no_show', 'declined', 'cancelled', 'expired'].includes(s.status);
    const other = s.other;
    const link = s.meeting_link || '';
    const steps = [
      { label: 'Request sent', sub: fmtDateTime(s.created_at), state: 'done' },
      { label: s.status === 'requested' ? 'Waiting for the teacher to answer' : (s.status === 'declined' ? 'Declined by the teacher' : s.status === 'expired' ? 'Expired without an answer' : s.status === 'cancelled' ? 'Cancelled' : 'Accepted by the teacher'), sub: s.status === 'requested' ? 'Expires ' + fmtDateTime(s.expires_at) : (s.status === 'declined' ? (s.decline_reason || '') : (s.status === 'accepted' || s.status === 'completed' ? s.price + ' credit' + (s.price > 1 ? 's' : '') + ' reserved from the learner' : '')), state: s.status === 'requested' ? 'now' : (s.status === 'declined' || s.status === 'expired' || s.status === 'cancelled' ? '' : 'done') },
      { label: 'Session · ' + fmtDate(s.date) + ' ' + s.start_time + '–' + s.end_time, sub: s.status === 'accepted' ? (s.is_past ? 'Time has passed — confirm it took place' : 'Upcoming') : '', state: s.status === 'accepted' ? (s.is_past ? 'now' : '') : (s.status === 'completed' || s.status === 'no_show' ? 'done' : '') },
      { label: 'Completion confirmed by both sides', sub: 'Learner: ' + (s.confirmed.me && s.role === 'learner' || s.confirmed.other && s.role === 'teacher' ? 'confirmed' : 'not yet') + ' · Teacher: ' + (s.role === 'teacher' ? (s.confirmed.me ? 'confirmed' : 'not yet') : (s.confirmed.other ? 'confirmed' : 'not yet')), state: s.status === 'completed' ? 'done' : '' },
      { label: 'Credits released and ratings open', sub: s.status === 'completed' ? 'Completed ' + fmtDateTime(s.completed_at) : '', state: s.status === 'completed' ? 'done' : '' }
    ];

    const actions = [];
    if (s.can.join) actions.push('<a class="btn btn-success" href="' + esc(s.meeting_link) + '" target="_blank" rel="noopener noreferrer">' + icon('video', 16) + 'Join session</a>');
    else if (s.status === 'accepted' && s.meeting_link && !s.is_past) actions.push('<button class="btn btn-ghost" type="button" disabled title="The Join button opens 10 minutes before the session starts">' + icon('video', 16) + 'Join opens 10 minutes before the start</button>');
    if (s.can.accept) actions.push('<button class="btn btn-success" data-act="accept" type="button">' + icon('check', 16) + 'Accept request</button>');
    if (s.can.decline) actions.push('<button class="btn btn-danger-soft" data-act="decline" type="button">Decline</button>');
    if (s.can.respond_reschedule) actions.push('<button class="btn btn-success" data-act="rs-ok" type="button">' + icon('check', 16) + 'Accept new time</button><button class="btn btn-ghost" data-act="rs-no" type="button">Keep original time</button>');
    if (s.can.confirm) actions.push('<button class="btn btn-primary" data-act="confirm" type="button">' + icon('check', 16) + 'Confirm session took place</button>');
    if (s.can.rate) actions.push('<button class="btn btn-primary" data-act="rate" type="button">' + icon('star', 16) + 'Rate this session</button>');
    if (s.can.noshow) actions.push('<button class="btn btn-danger-soft" data-act="noshow" type="button">' + icon('alert', 16) + 'Report no-show</button>');
    if (s.can.reschedule) actions.push('<button class="btn btn-ghost" data-act="reschedule" type="button">' + icon('calendar', 16) + 'Propose another time</button>');
    if (s.can.cancel) actions.push('<button class="btn btn-danger-soft" data-act="cancel" type="button">Cancel session</button>');
    if (s.can.cancel_request) actions.push('<button class="btn btn-danger-soft" data-act="cancel" type="button">Withdraw request</button>');
    if (s.status === 'accepted' && s.confirmed.me && !s.confirmed.other) actions.push('<span class="tag green" style="padding:8px 12px">' + icon('check', 13) + ' You confirmed — waiting for ' + esc(other.name.split(' ')[0]) + '</span>');

    root.innerHTML =
      '<div class="row mb-16" style="gap:10px"><a class="btn btn-ghost btn-sm" href="#/app/sessions">' + icon('arrowLeft', 15) + 'All sessions</a></div>' +
      '<div class="sd-grid">' +
        '<div class="stack">' +
          '<div class="card">' +
            '<div class="sd-hero">' + avatar(other, 'lg') +
              '<div style="flex:1;min-width:0"><div class="row wrap" style="gap:8px">' + pill(s.status) + '<span class="role-tag ' + s.role + '">' + (s.role === 'learner' ? 'You are learning' : 'You are teaching') + '</span>' + (s.skill.category ? '<span class="tag violet">' + esc(s.skill.category) + '</span>' : '') + '</div>' +
              '<h2 style="margin-top:8px">' + esc(s.skill.title) + '</h2>' +
              '<div class="small muted">' + (s.role === 'learner' ? 'with ' : 'for ') + '<a href="#/app/users/' + other.id + '"><b>' + esc(other.name) + '</b></a> · ' + esc(other.email) + '</div></div>' +
            '</div>' +
            (actions.length ? '<div class="hr"></div><div class="action-bar" id="sdactions">' + actions.join('') + '</div>' : '') +
            (s.can.cancel_too_late ? '<div class="alert alert-warn mt-12">' + icon('info', 17) + '<div>This session starts in less than 12 hours, so it can no longer be cancelled. If the teacher does not show up, you can report a no-show after the end time and get your credits back.</div></div>' : '') +
            (s.reschedule ? '<div class="alert ' + (s.reschedule.by_me ? 'alert-info' : 'alert-warn') + ' mt-12">' + icon('calendar', 17) + '<div>' + (s.reschedule.by_me ? 'You proposed a new time: ' : esc(other.name) + ' proposed a new time: ') + '<b>' + esc(fmtDate(s.reschedule.date) + ' ' + s.reschedule.start_time + '–' + s.reschedule.end_time) + '</b>. ' + (s.reschedule.by_me ? 'Waiting for the answer.' : 'Accept it or keep the original time.') + (s.reschedule.expires_at ? ' The proposal expires ' + esc(fmtDateTime(s.reschedule.expires_at)) + '; after that the original time stays.' : '') + '</div></div>' : '') +
            (s.status === 'declined' && s.decline_reason ? '<div class="alert alert-danger mt-12">' + icon('alert', 17) + '<div><b>Declined:</b> ' + esc(s.decline_reason) + '</div></div>' : '') +
            (s.status === 'no_show' ? '<div class="alert alert-warn mt-12">' + icon('alert', 17) + '<div>Reported as a no-show. The learner\'s ' + s.price + ' credit' + (s.price > 1 ? 's were' : ' was') + ' refunded.</div></div>' : '') +
            (s.status === 'completed' ? '<div class="alert alert-ok mt-12">' + icon('check', 17) + '<div>Session completed' + (s.role === 'teacher' ? '. ' + s.price + ' credit' + (s.price > 1 ? 's were' : ' was') + ' added to your wallet.' : '. The credits were transferred to ' + esc(other.name.split(' ')[0]) + '.') + '</div></div>' : '') +
          '</div>' +

          '<div class="card">' +
            '<div class="card-head"><h3 class="card-title">' + icon('message', 16) + ' Conversation</h3><span class="right small muted">' + (s.can.message ? 'with ' + esc(other.name) : '') + '</span></div>' +
            '<div class="chat">' +
              '<div class="chat-log" id="chatLog"><div class="muted small" style="margin:auto">Loading messages…</div></div>' +
              (s.can.message
                ? '<form class="chat-form" id="chatForm"><input class="input" name="text" maxlength="1000" placeholder="Write a message to ' + esc(other.name.split(' ')[0]) + '…" autocomplete="off"><button class="btn btn-primary" type="submit">' + icon('send', 16) + 'Send</button></form>'
                : '<div class="chat-closed">' + (s.chat && s.chat.closed
                  ? 'This conversation was deleted 90 days after the session.'
                  : (s.chat && s.chat.read_only && (s.status === 'requested' || s.status === 'accepted')
                    ? 'This conversation is read-only 30 days after the session.'
                    : (s.status === 'completed' ? 'This conversation is read-only because the session is completed.' : 'This conversation is closed.'))) + '</div>') +
            '</div>' +
          '</div>' +

          '<div class="card"><div class="card-head"><h3 class="card-title">Session details</h3></div>' +
            '<div class="facts">' +
              '<div class="fact"><div class="k">Date</div><div class="v">' + esc(fmtDate(s.date)) + '</div></div>' +
              '<div class="fact"><div class="k">Time</div><div class="v">' + esc(s.start_time + ' – ' + s.end_time) + '</div></div>' +
              '<div class="fact"><div class="k">Price</div><div class="v">' + s.price + ' credit' + (s.price > 1 ? 's' : '') + (s.role === 'teacher' ? ' (you earn)' : ' (you pay)') + '</div></div>' +
              '<div class="fact"><div class="k">Format</div><div class="v">' + esc(s.skill.format || '—') + '</div></div>' +
              (s.topic ? '<div class="fact" style="grid-column:1/-1"><div class="k">Topic</div><div class="v">' + esc(s.topic) + '</div></div>' : '') +
              (link ? '<div class="fact" style="grid-column:1/-1"><div class="k">Meeting link</div><div class="v"><a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' + esc(link) + '</a></div></div>' : '') +
              (s.location ? '<div class="fact" style="grid-column:1/-1"><div class="k">Location</div><div class="v">' + icon('pin', 14) + ' ' + esc(s.location) + '</div></div>' : '') +
            '</div>' +
            (s.status === 'requested' ? '<p class="small muted mt-12" style="margin-bottom:0">' + icon('clock', 13) + ' This request expires on ' + esc(fmtDateTime(s.expires_at)) + ' if the teacher does not answer. No credits are held until the teacher accepts.</p>' : '') +
          '</div>' +
        '</div>' +

        '<div class="stack">' +
          '<div class="card"><div class="card-head"><h3 class="card-title">Progress</h3></div>' +
            '<div class="timeline">' + steps.map(st => '<div class="tl-item"><div class="tl-ico ' + st.state + '">' + icon(st.state === 'done' ? 'check' : 'clock', 13) + '</div><div class="tl-body"><b>' + esc(st.label) + '</b><span>' + esc(st.sub) + '</span></div></div>').join('') + '</div>' +
            '<div class="hr"></div>' +
            '<div class="small muted">Status history is recorded automatically. Every credit movement appears in your <a href="#/app/wallet">wallet ledger</a>.</div>' +
          '</div>' +
          '<div class="card"><div class="card-head"><h3 class="card-title">' + (s.role === 'learner' ? 'Your teacher' : 'Your learner') + '</h3></div>' +
            '<div class="row">' + avatar(other) + '<div class="who-cell"><b>' + esc(other.name) + '</b><span>' + esc(other.email) + '</span></div></div>' +
            '<div class="row wrap mt-16">' +
              '<a class="btn btn-ghost btn-sm" href="#/app/users/' + other.id + '">' + icon('user', 14) + 'View profile</a>' +
              '<button class="btn btn-ghost btn-sm" data-act="block" type="button">' + icon('ban', 14) + 'Block</button>' +
              '<button class="btn btn-danger-soft btn-sm" data-act="report" type="button">' + icon('flag', 14) + 'Report</button>' +
            '</div>' +
            '<p class="tiny muted mt-12" style="margin-bottom:0">Blocking stops this person from messaging you. Reports go to the platform admins.</p>' +
          '</div>' +
        '</div>' +
      '</div>';

    // ---------------- chat ----------------
    const chatLog = qs('#chatLog', root);
    let lastCount = -1;
    async function loadMessages(scroll) {
      try {
        const r = await api('GET', '/api/sessions/' + id + '/messages');
        if (!alive) return;
        const msgs = r.messages;
        if (msgs.length === lastCount && !scroll) return;
        lastCount = msgs.length;
        chatLog.innerHTML = msgs.length ? msgs.map(m => {
          const mine = m.sender_id === App.user.id;
          return '<div class="msg ' + (mine ? 'me' : '') + '">' + avatar({ name: m.sender_name, color: m.sender_color }, 'sm') + '<div class="bubble">' + esc(m.text) + '<time>' + esc(fmtClock(m.created_at)) + ' · ' + esc(timeAgo(m.created_at)) + '</time></div></div>';
        }).join('') : '<div class="muted small" style="margin:auto;text-align:center">No messages yet.<br>Say hello and agree on the details.</div>';
        chatLog.scrollTop = chatLog.scrollHeight;
      } catch (e) { if (e.status === 403 || e.status === 404) { if (pollTimer) clearInterval(pollTimer); } }
    }
    loadMessages(true);
    async function checkJoin() {
      const c = current;
      if (!c || c.status !== 'accepted' || !c.meeting_link || c.can.join) return;
      try {
        const r = await api('GET', '/api/sessions/' + id);
        if (alive && r.session.can.join) paint(r.session);
      } catch (e) { /* ignore */ }
    }
    pollTimer = setInterval(() => { if (alive && !document.hidden) { loadMessages(false); checkJoin(); } }, 5000);

    const chatForm = qs('#chatForm', root);
    if (chatForm) {
      const input = qs('input[name=text]', chatForm);
      chatForm.addEventListener('submit', guard(async (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        input.value = '';
        await api('POST', '/api/sessions/' + id + '/messages', { text });
        await loadMessages(true);
        if (App.user) { refreshMe().catch(() => {}); }
      }));
    }

  }

  function openDeclineModal(s) {
    const m = openModal({
      title: 'Decline this request',
      sub: 'The learner will see your reason.',
      body: '<form id="declineForm" class="form-grid"><div class="field"><label>Reason <span class="muted">(optional)</span></label><textarea class="textarea" name="reason" maxlength="200" placeholder="e.g. I am out of town that week, sorry!"></textarea></div></form>',
      footer: '<button class="btn btn-ghost" data-cancel type="button">Back</button><button class="btn btn-danger" data-ok type="button">Decline request</button>'
    });
    qs('[data-cancel]', m.el).addEventListener('click', m.close);
    qs('[data-ok]', m.el).addEventListener('click', async (e) => {
      await withBusy(e.currentTarget, async () => {
        try {
          const v = formValues(qs('#declineForm', m.el));
          await api('POST', '/api/sessions/' + s.id + '/decline', { reason: v.reason });
          m.close();
          toast('Request declined.');
          await load();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
  }

  function openRescheduleModal(s) {
    const m = openModal({
      title: 'Propose another time',
      sub: 'The new time must fall inside the slots the teacher offers for this skill. ' + s.other.name.split(' ')[0] + ' has to accept it.',
      body: '<form id="rsForm" class="form-grid" novalidate>' +
        '<div class="form-error" id="rsErr" style="display:none"></div>' +
        '<div class="field"><label>New date</label><input class="input" type="date" name="date" min="' + ymdOf(new Date()) + '" value="' + esc(s.date) + '" required></div>' +
        '<div class="form-row"><div class="field"><label>Start time</label><input class="input" type="time" name="start_time" value="' + esc(s.start_time) + '" required></div>' +
        '<div class="field"><label>End time</label><input class="input" type="time" name="end_time" value="' + esc(s.end_time) + '" required></div></div>' +
        '</form>',
      footer: '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn btn-primary" data-ok type="button">Send proposal</button>'
    });
    qs('[data-cancel]', m.el).addEventListener('click', m.close);
    qs('[data-ok]', m.el).addEventListener('click', async (e) => {
      const errBox = qs('#rsErr', m.el);
      errBox.style.display = 'none';
      await withBusy(e.currentTarget, async () => {
        try {
          const v = formValues(qs('#rsForm', m.el));
          await api('POST', '/api/sessions/' + s.id + '/reschedule', v);
          m.close();
          toast('New time proposed.', 'ok');
          await load();
        } catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
      });
    });
  }

  function openRateModal(s) {
    const isLearner = s.role === 'learner';
    const m = openModal({
      title: 'Rate this session',
      sub: 'How was your experience with ' + s.other.name + '?',
      body: '<form id="rateForm" class="form-grid" novalidate>' +
        '<div class="form-error" id="rateErr" style="display:none"></div>' +
        '<div class="field"><label>' + (isLearner ? 'Teacher rating' : 'Learner rating') + '</label>' + starsPicker('stars', 5) + '</div>' +
        '<div class="field"><label>Review <span class="muted">(optional)</span></label><textarea class="textarea" name="review" maxlength="400" placeholder="What went well? What could be better?"></textarea></div>' +
        '<div class="skeleton" id="rateDraft" style="display:none;height:64px"></div>' +
        '</form>',
      footer: '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn btn-primary" data-ok type="button">' + icon('star', 15) + 'Submit rating</button>'
    });
    wireStarPickers(m.el);
    const draft = qs('#rateDraft', m.el);
    const stars = isLearner
      ? ['', 'Very poor', 'Poor', 'Okay', 'Good', 'Excellent! Explained clearly.']
      : ['', 'Very poor', 'Poor', 'Okay', 'Good', 'Excellent! Prepared and engaged.'];
    const form = qs('#rateForm', m.el);
    const pickBox = qs('[data-star-pick]', m.el);
    pickBox.addEventListener('click', () => setTimeout(() => {
      const v = Number(qs('input[name=stars]', form).value);
      draft.style.display = 'block';
      draft.className = 'form-info small';
      draft.textContent = '“' + stars[v] + '”';
    }, 0));
    qs('[data-cancel]', m.el).addEventListener('click', m.close);
    qs('[data-ok]', m.el).addEventListener('click', async (e) => {
      await withBusy(e.currentTarget, async () => {
        try {
          const v = formValues(form);
          await api('POST', '/api/sessions/' + s.id + '/rate', { stars: Number(v.stars), review: v.review });
          m.close();
          toast('Thanks for your rating!', 'ok');
          await load();
        } catch (err) { const b = qs('#rateErr', m.el); b.textContent = err.message; b.style.display = ''; }
      });
    });
  }

  await load();
}

function openReportModal(target) {
  const REASONS = ['Harassment or rude behaviour', 'No-show', 'Fake profile', 'Spam or scam', 'Inappropriate content', 'Other'];
  const m = openModal({
    title: 'Report ' + target.name,
    sub: 'Admins review every report. False reports can be reported too.',
    body: '<form id="reportForm" class="form-grid" novalidate>' +
      '<div class="form-error" id="repErr" style="display:none"></div>' +
      '<div class="field"><label>Reason</label><select class="select" name="reason">' + REASONS.map(r => '<option>' + esc(r) + '</option>').join('') + '</select></div>' +
      '<div class="field"><label>What happened?</label><textarea class="textarea" name="details" maxlength="500" placeholder="Give the admin enough detail to understand the situation." required></textarea></div>' +
      '</form>',
    footer: '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn btn-danger" data-ok type="button">Submit report</button>'
  });
  qs('[data-cancel]', m.el).addEventListener('click', m.close);
  qs('[data-ok]', m.el).addEventListener('click', async (e) => {
    const errBox = qs('#repErr', m.el);
    errBox.style.display = 'none';
    const v = formValues(qs('#reportForm', m.el));
    if ((v.details || '').trim().length < 5) { errBox.textContent = 'Please describe what happened.'; errBox.style.display = ''; return; }
    await withBusy(e.currentTarget, async () => {
      try {
        await api('POST', '/api/reports', { target_type: target.type, target_id: target.id, reason: v.reason, details: v.details });
        m.close();
        toast('Report submitted. The admins will review it.', 'ok');
      } catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
    });
  });
}

/* ================================================================== wallet */
async function WalletView({ root }) {
  const w = await api('GET', '/api/wallet');
  const t = w.totals;
  root.innerHTML =
    '<div class="page-head"><div><h2>My wallet</h2><p>Credits are earned by teaching and spent on learning. No money is involved anywhere.</p></div></div>' +
    '<div class="grid g-1-2">' +
      '<div class="stack">' +
        '<div class="card" style="background:linear-gradient(135deg,#111827,#312e81);color:#fff;border:none">' +
          '<div class="row"><div class="coin-lg">C</div><div><div style="color:#c7d2fe;font-size:.85rem">Available balance</div><div class="num" style="font-size:2.4rem;font-weight:800;letter-spacing:-.04em;line-height:1.1">' + w.balance + ' <span style="font-size:1rem;font-weight:600;color:#c7d2fe">credit' + (w.balance === 1 ? '' : 's') + '</span></div></div></div>' +
          '<div class="hr" style="background:rgba(255,255,255,.12)"></div>' +
          '<div class="row" style="gap:18px;flex-wrap:wrap"><div><div class="tiny" style="color:#a5b4fc">Reserved in accepted sessions</div><b style="font-size:1.1rem">' + t.reserved + '</b></div><div><div class="tiny" style="color:#a5b4fc">Earned from teaching</div><b style="font-size:1.1rem">' + t.earned + '</b></div><div><div class="tiny" style="color:#a5b4fc">Total in / out</div><b style="font-size:1.1rem">' + t.total_in + ' / ' + t.total_out + '</b></div></div>' +
        '</div>' +
        '<div class="card"><div class="card-head"><h3 class="card-title">How credits move</h3></div>' +
          '<div class="stack" style="gap:10px" class="small">' +
            '<div class="small">' + icon('check', 14) + ' <b>Welcome:</b> ' + (w.policy ? w.policy.starting_credits : 5) + ' credits when your e-mail is verified.</div>' +
            '<div class="small">' + icon('check', 14) + ' <b>Reserve:</b> the price is held from the learner when the teacher accepts — you still see it in your balance while it is reserved.</div>' +
            '<div class="small">' + icon('check', 14) + ' <b>Transfer:</b> after both sides confirm the session, the price moves to the teacher.</div>' +
            '<div class="small">' + icon('check', 14) + ' <b>Refund:</b> cancel at least 12 hours early, or report a no-show, and the reserved credits come back.</div>' +
          '</div>' +
          '<div class="hr"></div>' +
          '<div class="small muted">Current policy v' + w.policy.version + ': prices between <b>' + w.policy.min_price + '</b> and <b>' + w.policy.max_price + '</b> credit' + (w.policy.max_price > 1 ? 's' : '') + ' per hour · new accounts start with <b>' + w.policy.starting_credits + '</b> credits.</div>' +
        '</div>' +
      '</div>' +
      '<div class="card pad-0">' +
        '<div class="card-head" style="padding:20px 20px 0"><div><h3 class="card-title">Ledger</h3><p class="card-sub">Every movement is permanent. Nothing is ever edited or deleted.</p></div></div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Reference</th><th class="num">Amount</th></tr></thead><tbody>' +
        (w.ledger.length ? w.ledger.map(l =>
          '<tr><td class="nowrap small">' + esc(fmtDateTime(l.created_at)) + '</td>' +
          '<td><span class="type-chip ' + esc(l.type) + '">' + esc(l.label) + '</span></td>' +
          '<td class="small">' + esc(l.note || l.label) + '</td>' +
          '<td><code>' + esc(l.idem || l.ref) + '</code></td>' +
          '<td class="num ledger-amt ' + (l.delta > 0 ? 'plus' : 'minus') + '">' + (l.delta > 0 ? '+' : '') + l.delta + '</td></tr>').join('')
          : '<tr><td colspan="5">' + emptyBox('wallet', 'No ledger entries yet', 'Your welcome credits will appear here.') + '</td></tr>') +
        '</tbody></table></div>' +
      '</div>' +
    '</div>';
}

/* ================================================================== my skills */
async function SkillsView({ root }) {
  const [sres, catsRes] = await Promise.all([api('GET', '/api/skills/mine'), api('GET', '/api/categories')]);
  const cats = catsRes.categories;
  const policy = App.user.policy || { min_price: 1, max_price: 3 };
  const skills = sres.skills;

  function skillRow(s) {
    return '<div class="card">' +
      '<div class="row wrap" style="gap:10px;align-items:flex-start">' +
        '<div style="flex:1;min-width:220px"><div class="row wrap" style="gap:8px"><h3 style="font-size:1.08rem">' + esc(s.title) + '</h3>' + pill(s.status) + '<span class="tag violet">' + esc(s.category) + '</span><span class="tag">' + esc(s.level) + '</span><span class="tag sky">' + esc(s.format) + '</span><span class="price-badge">' + s.price + ' credit' + (s.price > 1 ? 's' : '') + '</span></div>' +
        '<p class="small muted" style="margin:6px 0 0">' + esc(s.description || 'No description yet.') + '</p></div>' +
        '<div class="row">' +
          '<button class="btn btn-ghost btn-sm" data-edit="' + s.id + '" type="button">' + icon('edit', 14) + 'Edit</button>' +
          (s.status === 'active'
            ? '<button class="btn btn-danger-soft btn-sm" data-archive="' + s.id + '" type="button">' + icon('archive', 14) + 'Archive</button>'
            : '<button class="btn btn-success btn-sm" data-activate="' + s.id + '" type="button">' + icon('check', 14) + 'Activate</button>') +
        '</div>' +
      '</div>' +
      '<div class="hr"></div>' +
      '<div class="row wrap" style="gap:6px;align-items:center"><span class="small" style="font-weight:600">' + icon('clock', 14) + ' Weekly slots:</span>' +
        (s.slots.length ? s.slots.map(sl => '<span class="tag" style="padding:5px 9px">' + esc(iDayShort(sl.day) + ' ' + timeRange(sl)) + '<button class="btn-link" data-del-slot="' + sl.id + '" style="color:#94a3b8;margin-left:3px;font-size:1rem;line-height:1" title="Remove slot">×</button></span>').join('') : '<span class="small muted">none — learners cannot book until you add at least one slot</span>') +
      '</div>' +
      '<form class="row wrap mt-12" data-slot-form="' + s.id + '" style="gap:8px;align-items:center">' +
        '<select class="select" name="day" style="width:140px">' + dayOptions(1) + '</select>' +
        '<input class="input" type="time" name="start_time" value="17:00" style="width:120px">' +
        '<span class="muted">to</span>' +
        '<input class="input" type="time" name="end_time" value="19:00" style="width:120px">' +
        '<button class="btn btn-soft btn-sm" type="submit">' + icon('plus', 14) + 'Add slot</button>' +
      '</form>' +
    '</div>';
  }

  root.innerHTML =
    '<div class="page-head"><div><h2>My skills</h2><p>What you offer to other students. Prices must be between ' + policy.min_price + ' and ' + policy.max_price + ' credits per hour.</p></div>' +
      '<div class="actions"><button class="btn btn-primary" id="addSkillBtn" type="button">' + icon('plus', 16) + 'Offer a new skill</button></div></div>' +
    (skills.length ? '<div class="stack">' + skills.map(skillRow).join('') + '</div>'
      : '<div class="card">' + emptyBox('book', 'You are not offering any skill yet', 'Think of something you know well: a course you passed, a language, an instrument, a tool. Listing takes two minutes.', '<button class="btn btn-primary" type="button" id="addSkillEmpty">' + icon('plus', 16) + 'Offer your first skill</button>') + '</div>');

  const skillById = {}; skills.forEach(s => skillById[s.id] = s);

  function openSkillModal(existing) {
    const s = existing || { title: '', category_id: cats.length ? cats[0].id : '', description: '', price: policy.min_price, level: 'Beginner', format: 'Online' };
    const m = openModal({
      title: existing ? 'Edit skill' : 'Offer a new skill',
      sub: existing ? '' : 'Students will see this card in Explore and Matches. You can change everything later.',
      wide: true,
      body: '<form id="skillForm" class="form-grid" novalidate>' +
        '<div class="form-error" id="skillErr" style="display:none"></div>' +
        '<div class="field"><label>Skill title</label><input class="input" name="title" maxlength="80" value="' + esc(s.title) + '" placeholder="e.g. Python Programming" required></div>' +
        '<div class="form-row">' +
          '<div class="field"><label>Category</label><select class="select" name="category_id">' + cats.map(c => '<option value="' + c.id + '"' + (c.id === s.category_id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select></div>' +
          '<div class="field"><label>Price (credits per hour)</label><select class="select" name="price">' + Array.from({ length: policy.max_price - policy.min_price + 1 }, (_, i) => policy.min_price + i).map(p => '<option value="' + p + '"' + (p === s.price ? ' selected' : '') + '>' + p + ' credit' + (p > 1 ? 's' : '') + '</option>').join('') + '</select><span class="hint">Policy allows ' + policy.min_price + '–' + policy.max_price + ' credits.</span></div>' +
        '</div>' +
        '<div class="form-row">' +
          '<div class="field"><label>Level</label><select class="select" name="level">' + ['Beginner', 'Intermediate', 'Advanced'].map(l => '<option' + (l === s.level ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
          '<div class="field"><label>Format</label><select class="select" name="format">' + ['Online', 'On campus', 'Either'].map(f => '<option' + (f === s.format ? ' selected' : '') + '>' + f + '</option>').join('') + '</select></div>' +
        '</div>' +
        '<div class="field"><label>Description</label><textarea class="textarea" name="description" maxlength="600" placeholder="What will a student walk away with after one session?">' + esc(s.description) + '</textarea></div>' +
      '</form>',
      footer: '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn btn-primary" data-ok type="button">' + (existing ? 'Save changes' : 'Publish skill') + '</button>'
    });
    qs('[data-cancel]', m.el).addEventListener('click', m.close);
    qs('[data-ok]', m.el).addEventListener('click', async (e) => {
      const errBox = qs('#skillErr', m.el);
      errBox.style.display = 'none';
      const v = formValues(qs('#skillForm', m.el));
      if (v.title.trim().length < 3) { errBox.textContent = 'Give the skill a title of at least 3 characters.'; errBox.style.display = ''; return; }
      await withBusy(e.currentTarget, async () => {
        try {
          const payload = { title: v.title.trim(), category_id: Number(v.category_id), description: v.description, price: Number(v.price), level: v.level, format: v.format };
          if (existing) await api('PATCH', '/api/skills/' + existing.id, payload);
          else await api('POST', '/api/skills', payload);
          m.close();
          toast(existing ? 'Skill updated.' : 'Skill published! Add weekly slots so students can book you.', 'ok');
          render();
        } catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
      });
    });
  }

  const addBtn = qs('#addSkillBtn', root) || qs('#addSkillEmpty', root);
  if (addBtn) addBtn.addEventListener('click', () => openSkillModal(null));

  on(root, 'click', '[data-edit]', (e, el) => openSkillModal(skillById[Number(el.dataset.edit)]));
  on(root, 'click', '[data-archive]', guard(async (e, el) => {
    await api('POST', '/api/skills/' + el.dataset.archive + '/archive', {});
    toast('Skill archived. It is hidden from search and matches.');
    render();
  }));
  on(root, 'click', '[data-activate]', guard(async (e, el) => {
    await api('POST', '/api/skills/' + el.dataset.activate + '/activate', {});
    toast('Skill is active again.', 'ok');
    render();
  }));
  on(root, 'click', '[data-del-slot]', guard(async (e, el) => {
    await api('DELETE', '/api/skills/slots/' + el.dataset.delSlot);
    toast('Slot removed.');
    render();
  }));
  on(root, 'submit', '[data-slot-form]', guard(async (e, form) => {
    e.preventDefault();
    const v = formValues(form);
    if (!v.start_time || !v.end_time) { toast('Pick a start and end time', 'err'); return; }
    if (v.end_time <= v.start_time) { toast('The end time must be after the start time', 'err'); return; }
    await api('POST', '/api/skills/' + form.dataset.slotForm + '/slots', { day: Number(v.day), start_time: v.start_time, end_time: v.end_time });
    toast('Slot added.', 'ok');
    render();
  }));
}

/* ================================================================== interests */
async function InterestsView({ root }) {
  const [ires, catsRes] = await Promise.all([api('GET', '/api/interests'), api('GET', '/api/categories')]);
  const cats = catsRes.categories;
  root.innerHTML =
    '<div class="page-head"><div><h2>Learning interests</h2><p>Tell Swapify what you want to learn. The <a href="#/app/matches">Matches</a> page uses this list to rank teachers.</p></div></div>' +
    '<div class="grid g-1-2">' +
      '<div class="card"><div class="card-head"><h3 class="card-title">Add an interest</h3></div>' +
        '<form id="intForm" class="form-grid" novalidate>' +
          '<div class="form-error" id="intErr" style="display:none"></div>' +
          '<div class="field"><label>Category</label><select class="select" name="category_id">' + cats.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('') + '</select></div>' +
          '<div class="field"><label>Specific skill <span class="muted">(optional)</span></label><input class="input" name="skill_name" maxlength="60" placeholder="e.g. Figma, Calculus, Public speaking"></div>' +
          '<button class="btn btn-primary" type="submit">' + icon('plus', 16) + 'Add interest</button>' +
        '</form>' +
      '</div>' +
      '<div class="card pad-0"><div class="card-head" style="padding:20px 20px 0"><h3 class="card-title">Your list</h3></div>' +
        (ires.interests.length ? '<table class="table"><thead><tr><th>Category</th><th>Skill</th><th>Added</th><th></th></tr></thead><tbody>' +
          ires.interests.map(i => '<tr><td><span class="tag violet">' + esc(i.category) + '</span></td><td>' + (i.skill_name ? esc(i.skill_name) : '<span class="muted small">whole category</span>') + '</td><td class="small muted">' + esc(fmtDateShort(i.created_at.slice(0, 10))) + '</td><td class="num"><button class="btn btn-danger-soft btn-sm" data-del="' + i.id + '" type="button">' + icon('trash', 14) + 'Remove</button></td></tr>').join('') +
          '</tbody></table>'
          : emptyBox('heart', 'No interests yet', 'Add a category or a skill you want to learn — even a vague idea like “public speaking” helps.')) +
      '</div>' +
    '</div>';
  qs('#intForm', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = qs('#intErr', root);
    errBox.style.display = 'none';
    const v = formValues(e.target);
    await withBusy(qs('button[type=submit]', e.target), async () => {
      try {
        await api('POST', '/api/interests', { category_id: Number(v.category_id), skill_name: v.skill_name.trim() });
        toast('Interest added.', 'ok');
        render();
      } catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
    });
  });
  on(root, 'click', '[data-del]', guard(async (e, el) => {
    await api('DELETE', '/api/interests/' + el.dataset.del);
    toast('Interest removed.');
    render();
  }));
}

/* ================================================================== favourites */
async function FavouritesView({ root }) {
  const res = await api('GET', '/api/favourites');
  const favs = res.favourites;
  root.innerHTML =
    '<div class="page-head"><div><h2>Favourite teachers</h2><p>Teachers you saved to book again later.</p></div><div class="actions"><a class="btn btn-ghost" href="#/app/explore">' + icon('search', 16) + 'Find more teachers</a></div></div>' +
    (favs.length ? '<div class="grid g2">' + favs.map(t =>
      '<div class="card">' +
        '<div class="row" style="align-items:flex-start;gap:12px">' + avatar(t, 'lg') +
          '<div style="flex:1;min-width:0"><div class="row wrap" style="gap:8px"><h3 style="font-size:1.08rem">' + esc(t.name) + '</h3>' + repText(t.reputation) + (t.has_free_slot ? '' : '<span class="tag amber">No free slot this week</span>') + '</div>' +
            '<div class="small muted">' + esc(t.faculty || '') + (t.year ? ' · Year ' + t.year : '') + '</div>' +
            '<p class="small muted" style="margin:6px 0 0">' + esc(t.bio || '') + '</p></div>' +
        '</div>' +
        '<div class="hr"></div>' +
        '<div class="stack" style="gap:8px">' + (t.skills.length ? t.skills.map(sk =>
          '<div class="slot-item"><span class="tag violet">' + esc(sk.category) + '</span><b>' + esc(sk.title) + '</b><span class="price-badge">' + sk.price + '</span><span class="small muted right">' + (sk.next_slot ? 'Next: ' + esc(nextSlotText(sk.next_slot)) : 'No free slot this week') + '</span></div>').join('') : '<span class="small muted">No active skills right now.</span>') + '</div>' +
        '<div class="row wrap mt-16">' +
          '<a class="btn btn-primary btn-sm" href="#/app/users/' + t.id + '">' + icon('user', 14) + 'View profile & book</a>' +
          '<button class="btn btn-danger-soft btn-sm" data-unfav="' + t.id + '" type="button">' + icon('trash', 14) + 'Remove</button>' +
        '</div>' +
      '</div>').join('') + '</div>'
      : '<div class="card">' + emptyBox('heart', 'No favourite teachers yet', 'Tap the heart on any skill card to save that teacher here.', '<a class="btn btn-primary" href="#/app/explore">Explore skills</a>') + '</div>');

  on(root, 'click', '[data-unfav]', guard(async (e, el) => {
    await api('DELETE', '/api/favourites/' + el.dataset.unfav);
    toast('Removed from favourites.');
    render();
  }));
}

/* ================================================================== notifications */
const NOTIF_ICON = { session: 'calendar', reminder: 'clock', message: 'message', badge: 'award', wallet: 'wallet', moderation: 'shield', rating: 'star', account: 'user' };

async function NotificationsView({ root, query }) {
  const [res, prefs] = await Promise.all([api('GET', '/api/notifications'), api('GET', '/api/notification-prefs')]);
  const kinds = ['all', 'session', 'reminder', 'message', 'rating', 'wallet', 'badge', 'moderation', 'account'];
  const active = kinds.includes(query.kind) ? query.kind : 'all';
  const list = res.notifications.filter(n => active === 'all' || n.kind === active);

  root.innerHTML =
    '<div class="page-head"><div><h2>Notifications</h2><p>' + (res.unread ? '<b>' + res.unread + '</b> unread' : 'You are all caught up') + ' · updates about your sessions, messages, credits and account.</p></div>' +
      '<div class="actions"><button class="btn btn-ghost" id="readAll" type="button"' + (res.unread ? '' : ' disabled') + '>' + icon('check', 16) + 'Mark all as read</button></div></div>' +
    '<div class="grid g-2-1">' +
      '<div>' +
        '<div class="tabs">' + kinds.map(k => '<button class="tab' + (k === active ? ' active' : '') + '" data-nkind="' + k + '" type="button">' + (k === 'all' ? 'All' : esc(statusLabel(k))) + '</button>').join('') + '</div>' +
        '<div class="card pad-0">' + (list.length ? list.map(n =>
          '<div class="notif ' + (n.read_at ? '' : 'unread') + '" data-notif="' + n.id + '" data-link="' + esc(n.link || '') + '" style="cursor:pointer">' +
            '<span class="n-ico">' + icon(NOTIF_ICON[n.kind] || 'bell', 17) + '</span>' +
            '<div style="flex:1;min-width:0"><b>' + esc(n.title) + '</b><p>' + esc(n.body) + '</p><time>' + esc(timeAgo(n.created_at)) + ' · ' + esc(fmtDateTime(n.created_at)) + '</time></div>' +
            (n.read_at ? '' : '<span class="unread-dot"></span>') +
          '</div>').join('')
          : emptyBox('bell', 'Nothing here', active === 'all' ? 'When something happens on your account you will see it here.' : 'You have no notifications of this type yet.')) +
        '</div>' +
      '</div>' +
      '<div class="card"><div class="card-head"><div><h3 class="card-title">Notification settings</h3><p class="card-sub">Mute a type to stop in-app alerts for it.</p></div></div>' +
        '<div class="stack" style="gap:8px">' + prefs.kinds.map(k =>
          '<div class="row between" style="padding:9px 11px;border:1px solid var(--line-2);border-radius:11px"><span class="row" style="gap:9px"><span class="n-ico" style="width:30px;height:30px;border-radius:9px;background:#f1f4fa;display:grid;place-items:center;color:#475569">' + icon(NOTIF_ICON[k.kind] || 'bell', 15) + '</span><b class="small">' + esc(k.label) + '</b></span>' +
          '<button class="btn btn-sm ' + (k.muted ? 'btn-ghost' : 'btn-soft') + '" data-mute="' + k.kind + '" data-muted="' + (k.muted ? '1' : '0') + '" type="button">' + (k.muted ? 'Muted' : 'On') + '</button></div>').join('') + '</div>' +
      '</div>' +
    '</div>';

  qsa('[data-nkind]', root).forEach(b => b.addEventListener('click', () => {
    location.hash = '#/app/notifications' + (b.dataset.nkind === 'all' ? '' : '?kind=' + b.dataset.nkind);
  }));
  const readAllBtn = qs('#readAll', root);
  if (readAllBtn) readAllBtn.addEventListener('click', guard(async (e) => {
    await withBusy(e.currentTarget, async () => {
      await api('POST', '/api/notifications/read-all', {});
      await refreshMe().catch(() => {});
      toast('All notifications marked as read.', 'ok');
      App.navCounts.notifications = 0; updateNavBadges();
      render();
    });
  }));
  on(root, 'click', '[data-notif]', guard(async (e, el) => {
    const id = el.dataset.notif;
    const link = el.dataset.link;
    if (el.classList.contains('unread')) {
      await api('POST', '/api/notifications/' + id + '/read', {});
      el.classList.remove('unread');
      const dot = qs('.unread-dot', el); if (dot) dot.remove();
      refreshMe().catch(() => {});
    }
    if (link) {
      const target = link.startsWith('#') ? link : '#' + link;
      if (location.hash === target) render(); else location.hash = target;
    }
  }));
  on(root, 'click', '[data-mute]', guard(async (e, el) => {
    const muted = el.dataset.muted === '1';
    await api('POST', '/api/notification-prefs', { kind: el.dataset.mute, muted: !muted });
    el.dataset.muted = muted ? '0' : '1';
    el.textContent = muted ? 'On' : 'Muted';
    el.className = 'btn btn-sm ' + (muted ? 'btn-soft' : 'btn-ghost');
    toast(muted ? 'Notifications turned back on for ' + statusLabel(el.dataset.mute).toLowerCase() : 'Muted ' + statusLabel(el.dataset.mute).toLowerCase() + ' notifications.');
  }));
}

/* ================================================================== my profile */
const COLORS = ['#6366f1', '#0ea5e9', '#f59e0b', '#ec4899', '#10b981', '#8b5cf6', '#ef4444', '#14b8a6', '#64748b', '#d946ef'];

async function ProfileView({ root }) {
  const [me, rres] = await Promise.all([refreshMe(), api('GET', '/api/users/' + App.user.id + '/ratings')]);
  const u = App.user;
  const badges = u.badges || [];
  const levels = [1, 5, 10, 25];
  const repT = u.reputation, repL = u.as_learner_rating;

  root.innerHTML =
    '<div class="profile-hero mb-16">' + avatar(u, 'xl') +
      '<div style="flex:1;min-width:240px"><h2>' + esc(u.name) + '</h2>' +
        '<div class="ph-sub">' + esc(u.faculty || 'Student') + ' · Year ' + u.year + ' · ' + esc(u.email) + '</div>' +
        (u.bio ? '<p class="ph-bio">' + esc(u.bio) + '</p>' : '') +
        '<div class="row wrap mt-12" style="gap:8px">' +
          '<span class="badge-chip">' + icon('star', 14) + 'As teacher: ' + repT.score.toFixed(2) + (repT.count ? ' (' + repT.count + ')' : ' · new') + '</span>' +
          '<span class="badge-chip">' + icon('star', 14) + 'As learner: ' + repL.score.toFixed(2) + (repL.count ? ' (' + repL.count + ')' : ' · new') + '</span>' +
          '<span class="badge-chip">' + icon('wallet', 14) + u.balance + ' credit' + (u.balance === 1 ? '' : 's') + '</span>' +
        '</div></div>' +
      '<a class="btn" style="background:#fff;color:#3730a3" href="#/app/users/' + u.id + '">' + icon('user', 15) + 'View public profile</a>' +
    '</div>' +

    '<div class="grid g-2-1">' +
      '<div class="stack">' +
        '<div class="card"><div class="card-head"><div><h3 class="card-title">Edit profile</h3><p class="card-sub">This is what other students see on your public profile.</p></div></div>' +
          '<form id="profileForm" class="form-grid" novalidate>' +
            '<div class="form-error" id="profErr" style="display:none"></div>' +
            '<div class="form-row"><div class="field"><label>Full name</label><input class="input" name="name" maxlength="60" value="' + esc(u.name) + '" required></div>' +
            '<div class="field"><label>Academic year</label><select class="select" name="year">' + [1, 2, 3, 4, 5].map(y => '<option value="' + y + '"' + (y === u.year ? ' selected' : '') + '>Year ' + y + '</option>').join('') + '</select></div></div>' +
            '<div class="field"><label>Faculty</label><input class="input" name="faculty" maxlength="80" value="' + esc(u.faculty || '') + '"></div>' +
            '<div class="field"><label>Bio</label><textarea class="textarea" name="bio" maxlength="400" placeholder="Tell other students what you study and how you like to teach or learn.">' + esc(u.bio || '') + '</textarea></div>' +
            '<div class="field"><label>Avatar colour</label><div class="row wrap" style="gap:8px">' + COLORS.map(c => '<button type="button" class="avatar" data-color="' + c + '" style="background:' + c + ';border:none;cursor:pointer;outline:' + (u.color === c ? '3px solid #1e1b4b' : 'none') + ';outline-offset:2px">' + esc(initials(u.name)) + '</button>').join('') + '</div><input type="hidden" name="color" value="' + esc(u.color) + '"></div>' +
            '<div><button class="btn btn-primary" type="submit">Save profile</button></div>' +
          '</form>' +
        '</div>' +

        '<div class="card"><div class="card-head"><div><h3 class="card-title">Reviews received</h3><p class="card-sub">' + (rres.ratings.length ? rres.ratings.length + ' review' + (rres.ratings.length > 1 ? 's' : '') + ' · rating moves slowly on purpose (5 neutral 3.5★ priors)' : 'No reviews yet') + '</p></div></div>' +
          (rres.ratings.length ? rres.ratings.map(r =>
            '<div class="review"><div class="row wrap" style="gap:8px">' + avatar({ name: r.rater_name, color: r.rater_color }, 'sm') + '<b class="small">' + esc(r.rater_name) + '</b>' + starsHtml(r.stars) + '<span class="tag ' + (r.rater_role === 'learner' ? 'green' : 'sky') + '">' + (r.rater_role === 'learner' ? 'rated you as teacher' : 'rated you as learner') + '</span><span class="right tiny muted">' + esc(timeAgo(r.created_at)) + '</span></div>' +
            (r.review ? '<p class="small" style="margin:8px 0 0;color:#334155">“' + esc(r.review) + '”</p>' : '') + '</div>').join('')
            : '<p class="small muted" style="margin:0">Complete a session and the other side can rate you. Ratings appear on your public profile.</p>') +
        '</div>' +
      '</div>' +

      '<div class="stack">' +
        '<div class="card"><div class="card-head"><h3 class="card-title">' + icon('award', 16) + ' Teaching badges</h3></div>' +
          '<p class="small muted" style="margin-top:0">Unlocked at 1, 5, 10 and 25 completed sessions as a teacher.</p>' +
          '<div class="row wrap" style="gap:8px">' + levels.map(l => '<span class="' + (badges.includes(l) ? 'badge-chip dark' : 'badge-chip') + (badges.includes(l) ? '' : ' locked') + '">' + icon('award', 14) + badgeLabel(l) + (badges.includes(l) ? '' : ' 🔒') + '</span>').join('') + '</div>' +
          '<div class="hr"></div>' +
          '<div class="small muted">Your profile is <span class="tag green" style="text-transform:capitalize">' + esc(u.status) + '</span> · member since ' + esc(fmtDateShort(u.created_at.slice(0, 10))) + '</div>' +
        '</div>' +
        '<div class="card"><div class="card-head"><h3 class="card-title">Account safety</h3></div>' +
          '<div class="stack" style="gap:8px">' +
            '<a class="btn btn-ghost btn-block" style="justify-content:flex-start" href="#/app/settings">' + icon('settings', 16) + ' Password, e-mail, blocking</a>' +
            '<a class="btn btn-ghost btn-block" style="justify-content:flex-start" href="#/app/wallet">' + icon('wallet', 16) + ' Wallet and ledger</a>' +
            '<button class="btn btn-ghost btn-block" style="justify-content:flex-start" id="exportMine" type="button">' + icon('download', 16) + ' Download my data (JSON)</button>' +
            '<button class="btn btn-ghost btn-block" style="justify-content:flex-start" id="exportMineCsv" type="button">' + icon('download', 16) + ' Download my data (CSV)</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';

  const form = qs('#profileForm', root);
  qsa('[data-color]', root).forEach(b => b.addEventListener('click', () => {
    qs('input[name=color]', form).value = b.dataset.color;
    qsa('[data-color]', root).forEach(x => x.style.outline = x === b ? '3px solid #1e1b4b' : 'none');
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = qs('#profErr', root);
    errBox.style.display = 'none';
    const v = formValues(form);
    await withBusy(qs('button[type=submit]', form), async () => {
      try {
        await api('PATCH', '/api/me/profile', { name: v.name, faculty: v.faculty, year: Number(v.year), bio: v.bio, color: v.color });
        toast('Profile saved.', 'ok');
        render();
      } catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
    });
  });
  qs('#exportMine', root).addEventListener('click', guard(async () => { await downloadExport(); }));
  qs('#exportMineCsv', root).addEventListener('click', guard(async () => { await downloadExportCsv(); }));
}

async function downloadExport() {
  const data = await api('GET', '/api/me/export');
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'swapify-my-data.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Your data export was downloaded.', 'ok');
}

async function downloadExportCsv() {
  let res;
  try { res = await fetch('/api/me/export?format=csv', { headers: { Authorization: 'Bearer ' + App.token } }); }
  catch (e) { throw new ApiErr('Cannot reach the server. Is it running?', 0, 'NETWORK'); }
  if (!res.ok) {
    let data = {};
    try { data = await res.json(); } catch (e) { /* ignore */ }
    if (res.status === 401 && data.code === 'UNAUTHENTICATED') {
      App.token = ''; App.user = null; localStorage.removeItem('swapify_token');
      location.hash = '#/login';
    }
    throw new ApiErr(data.error || 'Request failed', res.status, data.code || null);
  }
  const freshToken = res.headers.get('X-Swapify-Token');
  if (freshToken && App.token) { App.token = freshToken; localStorage.setItem('swapify_token', freshToken); }
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'swapify-my-data.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Your data export was downloaded.', 'ok');
}

/* ================================================================== settings */
async function SettingsView({ root }) {
  const [me, blocksRes] = await Promise.all([refreshMe(), api('GET', '/api/blocks')]);
  const u = me;
  root.innerHTML =
    '<div class="page-head"><div><h2>Account settings</h2><p>Password, e-mail address, blocked users, your data and account deletion.</p></div></div>' +
    '<div class="grid g2">' +

      '<div class="card"><div class="card-head"><div><h3 class="card-title">' + icon('lock', 16) + ' Change password</h3><p class="card-sub">At least 8 characters with letters and numbers.</p></div></div>' +
        '<form id="pwForm" class="form-grid" novalidate>' +
          '<div class="form-error" id="pwErr" style="display:none"></div>' +
          '<div class="field"><label>Current password</label><input class="input" type="password" name="current" autocomplete="current-password" required></div>' +
          '<div class="field"><label>New password</label><input class="input" type="password" name="next" autocomplete="new-password" required></div>' +
          '<div class="field"><label>Confirm new password</label><input class="input" type="password" name="next2" autocomplete="new-password" required></div>' +
          '<div><button class="btn btn-primary" type="submit">Update password</button></div>' +
        '</form>' +
      '</div>' +

      '<div class="card"><div class="card-head"><div><h3 class="card-title">' + icon('mail', 16) + ' Change e-mail</h3><p class="card-sub">Current: <b>' + esc(u.email) + '</b>. Must stay an @aiu.edu.eg address.</p></div></div>' +
        '<form id="emailForm" class="form-grid" novalidate>' +
          '<div class="form-error" id="emErr" style="display:none"></div>' +
          '<div class="field"><label>New university e-mail</label><input class="input" type="email" name="email" placeholder="newname@aiu.edu.eg" required></div>' +
          '<div><button class="btn btn-primary" type="submit">Send confirmation code</button></div>' +
        '</form>' +
        '<div id="emailConfirmWrap"></div>' +
      '</div>' +

      '<div class="card"><div class="card-head"><div><h3 class="card-title">' + icon('ban', 16) + ' Blocked users</h3><p class="card-sub">Blocked users cannot message you in sessions.</p></div></div>' +
        (blocksRes.blocks.length ? '<div class="stack" style="gap:8px">' + blocksRes.blocks.map(b =>
          '<div class="row" style="padding:9px 11px;border:1px solid var(--line-2);border-radius:11px">' + avatar({ name: b.name, color: b.color }, 'sm') + '<b class="small" style="flex:1">' + esc(b.name) + '</b><button class="btn btn-ghost btn-sm" data-unblock="' + b.user_id + '" type="button">Unblock</button></div>').join('') + '</div>'
          : '<p class="small muted" style="margin:0">You have not blocked anyone. You can block someone from a session page.</p>') +
      '</div>' +

      '<div class="stack">' +
        '<div class="card"><div class="card-head"><div><h3 class="card-title">' + icon('download', 16) + ' Your data</h3><p class="card-sub">Profile, skills, sessions, ledger, ratings, messages and notifications as one JSON or CSV file.</p></div></div>' +
          '<div class="row wrap"><button class="btn btn-ghost" id="dlExport" type="button">' + icon('download', 16) + 'Download my data (JSON)</button><button class="btn btn-ghost" id="dlExportCsv" type="button">' + icon('download', 16) + 'Download my data (CSV)</button></div></div>' +
        '<div class="card" style="border-color:' + (u.deletion_requested_at ? '#f9c9d3' : 'var(--line)') + '">' +
          '<div class="card-head"><div><h3 class="card-title">' + icon('alert', 16) + ' Delete account</h3><p class="card-sub">Deletion happens after a 14-day grace period. Log in and cancel any time before that to keep your account.</p></div></div>' +
          (u.deletion_requested_at
            ? '<div class="alert alert-danger mb-12">' + icon('alert', 17) + '<div>Deletion requested on <b>' + esc(fmtDateTime(u.deletion_requested_at)) + '</b>. Your account is scheduled for deletion.</div></div><button class="btn btn-success" id="cancelDeletion" type="button">Cancel deletion and keep my account</button>'
            : '<button class="btn btn-danger-soft" id="askDeletion" type="button">' + icon('trash', 15) + 'Request account deletion</button>') +
        '</div>' +
      '</div>' +
    '</div>';

  // password
  const pwForm = qs('#pwForm', root);
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = qs('#pwErr', root); errBox.style.display = 'none';
    const v = formValues(pwForm);
    const fail = (m) => { errBox.textContent = m; errBox.style.display = ''; };
    if (!v.current || !v.next) return fail('Fill in all password fields.');
    if (v.next !== v.next2) return fail('The new passwords do not match.');
    await withBusy(qs('button[type=submit]', pwForm), async () => {
      try {
        const r = await api('POST', '/api/me/password', { current: v.current, next: v.next });
        if (r.token) setSession(r.token, App.user);
        pwForm.reset();
        toast('Password updated.', 'ok');
      } catch (err) { fail(err.message); }
    });
  });

  // email
  const emForm = qs('#emailForm', root);
  emForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = qs('#emErr', root); errBox.style.display = 'none';
    const v = formValues(emForm);
    await withBusy(qs('button[type=submit]', emForm), async () => {
      try {
        const r = await api('POST', '/api/me/email', { email: v.email.trim() });
        toast('Confirmation code sent.', 'ok');
        qs('#emailConfirmWrap', root).innerHTML =
          '<div class="hr"></div><form id="emConfirm" class="form-grid" novalidate>' +
          '<div class="code-preview">Demo e-mail preview — your code is <b>' + esc(r.dev_code || '') + '</b> <span class="tiny">(in production this is e-mailed)</span></div>' +
          '<div class="field"><label>Enter the code sent to ' + esc(v.email.trim()) + '</label><input class="input" name="code" inputmode="numeric" maxlength="6" placeholder="000000" required></div>' +
          '<div><button class="btn btn-success" type="submit">Confirm new e-mail</button></div></form>';
        qs('#emConfirm', root).addEventListener('submit', guard(async (ev) => {
          ev.preventDefault();
          const cv = formValues(ev.target);
          await api('POST', '/api/me/email/confirm', { code: cv.code });
          toast('E-mail updated.', 'ok');
          render();
        }));
      } catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
    });
  });

  on(root, 'click', '[data-unblock]', guard(async (e, el) => {
    await api('DELETE', '/api/blocks/' + el.dataset.unblock);
    toast('User unblocked.');
    render();
  }));
  qs('#dlExport', root).addEventListener('click', guard(async () => downloadExport()));
  qs('#dlExportCsv', root).addEventListener('click', guard(async () => downloadExportCsv()));

  const askBtn = qs('#askDeletion', root);
  if (askBtn) askBtn.addEventListener('click', guard(async () => {
    const ok = await confirmDialog('Delete your account?', 'Your account will be scheduled for deletion after a 14-day grace period. Until then you can log in and cancel the deletion from Settings. Your credits and sessions are kept during the grace period.', 'Request deletion', true);
    if (!ok) return;
    await api('POST', '/api/me/deletion', {});
    toast('Deletion requested. You have 14 days to change your mind.');
    render();
  }));
  const cancelBtn = qs('#cancelDeletion', root);
  if (cancelBtn) cancelBtn.addEventListener('click', guard(async () => {
    await api('POST', '/api/me/deletion/cancel', {});
    toast('Deletion cancelled. Welcome back!', 'ok');
    render();
  }));
}

/* ================================================================== public profile */
async function PublicProfileView({ root, params }) {
  const id = Number(params.id);
  const [res, favRes] = await Promise.all([api('GET', '/api/users/' + id), api('GET', '/api/favourites')]);
  const u = res.user;
  const isMe = u.id === App.user.id;
  const fav = favRes.favourites.some(f => f.id === u.id);
  const cards = res.skills.map(sk => {
    const card = { ...sk, teacher: { id: u.id, name: u.name, color: u.color, faculty: u.faculty, year: u.year, bio: u.bio, reputation: u.reputation } };
    skillCache[card.id] = card;
    return card;
  });

  root.innerHTML =
    '<div class="row mb-16"><a class="btn btn-ghost btn-sm" href="javascript:history.back()">' + icon('arrowLeft', 15) + 'Back</a></div>' +
    '<div class="profile-hero mb-16">' + avatar(u, 'xl') +
      '<div style="flex:1;min-width:240px"><h2>' + esc(u.name) + '</h2>' +
        '<div class="ph-sub">' + esc(u.faculty || 'Student') + ' · Year ' + u.year + ' · Member since ' + esc(fmtDateShort(u.created_at.slice(0, 10))) + '</div>' +
        (u.bio ? '<p class="ph-bio">' + esc(u.bio) + '</p>' : '') +
        '<div class="row wrap mt-12" style="gap:8px">' +
          '<span class="badge-chip">' + icon('star', 14) + 'Rating ' + u.reputation.score.toFixed(2) + (u.reputation.count ? ' · ' + u.reputation.count + ' review' + (u.reputation.count > 1 ? 's' : '') : ' · new teacher') + '</span>' +
          '<span class="badge-chip">' + icon('check', 14) + u.completed_as_teacher + ' session' + (u.completed_as_teacher === 1 ? '' : 's') + ' taught</span>' +
          (u.badges || []).map(b => '<span class="badge-chip">' + icon('award', 14) + badgeLabel(b.badge) + '</span>').join('') +
        '</div></div>' +
      (isMe ? '<a class="btn" style="background:#fff;color:#3730a3" href="#/app/profile">Edit my profile</a>' :
        '<div class="row">' +
          '<button class="btn" style="background:#fff;color:#3730a3" id="favBtn" type="button">' + icon('heart', 15) + (fav ? 'Saved' : 'Save') + '</button>' +
          '<button class="btn" style="background:rgba(255,255,255,.15);color:#fff;border-color:rgba(255,255,255,.3)" id="repBtn" type="button">' + icon('flag', 15) + 'Report</button>' +
        '</div>') +
    '</div>' +

    '<div class="grid g-2-1">' +
      '<div><div class="card-head"><h3 class="card-title">Skills offered (' + cards.length + ')</h3></div>' +
        (cards.length ? '<div class="grid g2">' + cards.map(c => skillCard(c)).join('') + '</div>'
          : '<div class="card">' + emptyBox('book', 'No active skills right now', esc(u.name.split(' ')[0]) + ' is not offering any skill at the moment.') + '</div>') +
      '</div>' +
      '<div><div class="card"><div class="card-head"><h3 class="card-title">Reviews as a teacher</h3></div>' +
        (res.ratings.length ? res.ratings.map(r =>
          '<div class="review"><div class="row wrap" style="gap:8px">' + avatar({ name: r.rater_name, color: r.rater_color }, 'sm') + '<b class="small">' + esc(r.rater_name) + '</b>' + starsHtml(r.stars) + '<span class="right tiny muted">' + esc(timeAgo(r.created_at)) + '</span></div>' +
          (r.review ? '<p class="small" style="margin:8px 0 0;color:#334155">“' + esc(r.review) + '”</p>' : '') + '</div>').join('')
          : '<p class="small muted" style="margin:0">No reviews yet. Reputation starts at a neutral 3.50.</p>') +
      '</div></div>' +
    '</div>';

  wireSkillCards(root);
  if (!isMe) {
    const favBtn = qs('#favBtn', root);
    favBtn.addEventListener('click', guard(async () => {
      if (favBtn.dataset.saved === '1') {
        await api('DELETE', '/api/favourites/' + u.id);
        favBtn.dataset.saved = '0';
        favBtn.innerHTML = icon('heart', 15) + 'Save';
        toast('Removed from favourites');
      } else {
        await api('POST', '/api/favourites', { teacher_id: u.id });
        favBtn.dataset.saved = '1';
        favBtn.innerHTML = icon('heart', 15) + 'Saved';
        toast('Saved to favourites', 'ok');
      }
    }));
    favBtn.dataset.saved = fav ? '1' : '0';
    qs('#repBtn', root).addEventListener('click', () => openReportModal({ type: 'user', id: u.id, name: u.name }));
  }
}

/* ================================================================== routes */
view('/app', DashboardView);
view('/app/explore', ExploreView);
view('/app/matches', MatchesView);
view('/app/sessions', SessionsView);
view('/app/sessions/:id', SessionDetailView);
view('/app/wallet', WalletView);
view('/app/skills', SkillsView);
view('/app/interests', InterestsView);
view('/app/favourites', FavouritesView);
view('/app/notifications', NotificationsView);
view('/app/profile', ProfileView);
view('/app/settings', SettingsView);
view('/app/users/:id', PublicProfileView);
