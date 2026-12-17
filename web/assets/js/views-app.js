/* Swapify - student application views (part 1: home, discovery, skills) */

async function getCategories() {
  if (!App.categories) App.categories = (await API.get('/api/categories')).categories;
  return App.categories;
}

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

function pageHead(title, subtitle, actions = '', crumbs = '') {
  return `<div class="page-head">
    <div>${crumbs}${crumbs ? '<div style="height:6px"></div>' : ''}<h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>
    ${actions ? `<div class="row wrap">${actions}</div>` : ''}
  </div>`;
}

function skillCard(s) {
  return `<div class="skill-card" data-skill="${s.id}">
    <div class="top">
      <span class="badge badge-brand">${esc(s.category)}</span>
      <span class="badge">${esc(s.level)}</span>
    </div>
    <h3>${esc(s.title)}</h3>
    <div class="desc">${esc(s.description || 'No description provided yet.')}</div>
    <div class="row" style="margin-top:10px;gap:8px">
      ${starsHTML(s.teacher_rating || (s.teacher ? s.teacher.reputation : 0), s.teacher_rating_count || 0)}
    </div>
    <div class="foot">
      <div class="teacher">
        ${avatarHTML(s.teacher, 'sm')}
        <div style="min-width:0"><div class="n">${esc(s.teacher ? s.teacher.name : '')}</div>
          <div class="s">${s.next_slot ? 'Next: ' + fmtDateTime(s.next_slot) : 'No slots yet'}</div></div>
      </div>
      <span class="price-tag">${icon('wallet')}${s.credit_cost} cr</span>
    </div>
  </div>`;
}

/* =====================================================================
   Home / dashboard
   ===================================================================== */
async function HomePage() {
  const [meRes, sessionsRes, matchesRes] = await Promise.all([
    API.get('/api/me'),
    API.get('/api/sessions'),
    API.get('/api/matches').catch(() => ({ matches: [] }))
  ]);
  const me = meRes.user;
  App.user = me;
  const sessions = sessionsRes.sessions || [];
  const counts = sessionsRes.counts || {};
  const upcoming = sessions.filter(s => s.status === 'accepted' && parseDate(s.starts_at) > new Date())
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  const next = upcoming[0];
  const requestsToAnswer = sessions.filter(s => s.status === 'requested' && s.role === 'teacher');
  const toRate = sessions.filter(s => s.status === 'completed' && !s.rated && s.role === 'learner');
  const matches = (matchesRes.matches || []).slice(0, 3);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const html = `
    ${pageHead(`${greeting}, ${esc(me.name.split(' ')[0])}`, 'Here is what is happening with your skills and sessions.', `
      <a class="btn btn-ghost" href="#/search">${icon('search')} Browse skills</a>
      <a class="btn" href="#/my-skills">${icon('plus')} Offer a skill</a>`)}

    <div class="grid g4 mb-3">
      <div class="stat-card">
        <div class="k">${icon('wallet')} Available credits</div>
        <div class="v">${me.credits_available}</div>
        <div class="d">${me.credits_reserved} reserved in bookings</div>
      </div>
      <div class="stat-card">
        <div class="k">${icon('calendar')} Upcoming sessions</div>
        <div class="v">${counts.upcoming || 0}</div>
        <div class="d">${next ? 'Next ' + fmtDate(next.starts_at) : 'Nothing scheduled yet'}</div>
      </div>
      <div class="stat-card">
        <div class="k">${icon('star')} Reputation</div>
        <div class="v">${me.rating_count ? me.reputation.toFixed(1) : '—'}</div>
        <div class="d">${me.rating_count} rating${me.rating_count === 1 ? '' : 's'} · ${me.taught_count} taught</div>
      </div>
      <div class="stat-card">
        <div class="k">${icon('bell')} Notifications</div>
        <div class="v">${me.unread_notifications || 0}</div>
        <div class="d">${me.unread_messages || 0} unread message${me.unread_messages === 1 ? '' : 's'}</div>
      </div>
    </div>

    <div class="grid" style="grid-template-columns:1.6fr 1fr;gap:18px" id="home-columns">
      <div class="col" style="gap:18px">
        ${requestsToAnswer.length ? `
        <div class="card">
          <div class="card-head"><h3>${icon('bell')} Requests waiting for your answer</h3>
            <a class="small" href="#/sessions?tab=requests">View all</a></div>
          ${requestsToAnswer.slice(0, 3).map(s => `
            <div class="session-row" style="border:0;border-bottom:1px solid var(--line);border-radius:0" data-session="${s.id}">
              <div class="session-date"><div class="d">${dayNum(s.starts_at)}</div><div class="m">${monthShort(s.starts_at)}</div></div>
              <div style="min-width:0">
                <div class="title">${esc(s.learner.name)} wants ${esc(s.skill_title)}</div>
                <div class="meta"><span>${icon('clock')} ${fmtDateTime(s.starts_at)}</span>
                  <span>${icon('wallet')} ${s.credit_cost} credits</span></div>
              </div>
              <div class="actions"><span class="badge badge-warn">Reply within 48h</span></div>
            </div>`).join('')}
        </div>` : ''}

        ${next ? `
        <div class="card">
          <div class="card-head"><h3>${icon('calendar')} Your next session</h3>
            <a class="small" href="#/sessions">All sessions</a></div>
          <div class="card-body">
            <div class="row between wrap" style="gap:16px">
              <div class="row" style="gap:14px">
                <div class="session-date" style="width:64px"><div class="d">${dayNum(next.starts_at)}</div>
                  <div class="m">${monthShort(next.starts_at)}</div></div>
                <div>
                  <h3 style="font-size:16px">${esc(next.skill_title)}</h3>
                  <div class="muted small mt-1">${fmtDateTime(next.starts_at)} · ${next.duration} min ·
                    ${next.role === 'teacher' ? 'you teach' : 'you learn'}</div>
                  <div class="row mt-2" style="gap:8px">${avatarHTML(next.role === 'teacher' ? next.learner : next.teacher, 'sm')}
                    <span class="small">${esc(next.role === 'teacher' ? next.learner.name : next.teacher.name)}</span>
                    ${statusPill(next.status)}</div>
                </div>
              </div>
              <div class="col" style="gap:8px;min-width:150px">
                <a class="btn btn-sm" href="#/sessions/${next.id}">Open session ${icon('arrowRight')}</a>
                ${next.meeting_link ? `<button class="btn btn-ghost btn-sm" data-copy="${esc(next.meeting_link)}">
                  ${icon('video')} Copy meeting link</button>` : ''}
              </div>
            </div>
          </div>
        </div>` : `
        <div class="card"><div class="card-body">
          ${emptyState('calendar', 'No session booked yet', 'Find a teacher for something you want to learn, or open your availability so students can book you.',
            `<a class="btn btn-sm" href="#/search">Find a skill</a>`)}
        </div></div>`}

        ${toRate.length ? `
        <div class="card">
          <div class="card-head"><h3>${icon('star')} Rate your recent sessions</h3></div>
          ${toRate.slice(0, 3).map(s => `
            <div class="session-row" style="border:0;border-bottom:1px solid var(--line);border-radius:0" data-session="${s.id}">
              <div class="session-date"><div class="d">${dayNum(s.starts_at)}</div><div class="m">${monthShort(s.starts_at)}</div></div>
              <div style="min-width:0"><div class="title">${esc(s.skill_title)}</div>
                <div class="meta"><span>${esc(s.teacher.name)}</span><span>${fmtDateTime(s.starts_at)}</span></div></div>
              <div class="actions"><a class="btn btn-sm btn-soft" href="#/sessions/${s.id}">Rate now</a></div>
            </div>`).join('')}
        </div>` : ''}

        <div class="card">
          <div class="card-head"><h3>${icon('zap')} Recommended for you</h3>
            <a class="small" href="#/matching">Smart matching</a></div>
          <div class="card-body">
            ${matches.length ? `<div class="grid g2" style="gap:12px">${matches.map(m => `
              <div class="card card-pad card-hover" style="box-shadow:none" data-skill="${m.skill_id}">
                <div class="row between"><span class="badge badge-brand">${esc(m.category)}</span>
                  <span class="badge badge-accent">${m.credit_cost} cr</span></div>
                <div class="strong mt-2" style="font-size:14px">${esc(m.title)}</div>
                <div class="row mt-2" style="gap:8px">${avatarHTML(m.teacher, 'sm')}
                  <div style="min-width:0"><div class="small strong">${esc(m.teacher.name)}</div>
                    <div class="tiny muted">${starsHTML(m.teacher.reputation, m.teacher.rating_count)}</div></div></div>
              </div>`).join('')}</div>`
              : emptyState('sparkles', 'No matches yet', 'Add the skills you want to learn and we will rank teachers for you.',
                `<a class="btn btn-sm" href="#/interests">Add interests</a>`)}
          </div>
        </div>
      </div>

      <div class="col" style="gap:18px">
        <div class="card">
          <div class="card-head"><h3>Quick actions</h3></div>
          <div class="card-body col" style="gap:8px">
            <a class="nav-item" href="#/search" style="background:var(--surface-2)">${icon('search')} Find a skill to learn</a>
            <a class="nav-item" href="#/my-skills" style="background:var(--surface-2)">${icon('plus')} Add a skill you teach</a>
            <a class="nav-item" href="#/wallet" style="background:var(--surface-2)">${icon('wallet')} Open my wallet</a>
            <a class="nav-item" href="#/messages" style="background:var(--surface-2)">${icon('message')} Check messages</a>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>${icon('award')} Achievements</h3></div>
          <div class="card-body">
            ${(me.badges && me.badges.length) ? `<div class="badge-strip">${me.badges.map(b =>
              `<span class="badge-pill">${icon('award')} ${esc(b.name)}</span>`).join('')}</div>`
              : `<p class="small muted">Teach your first session to earn the <b>First Session</b> badge. More badges at 5 and 10 sessions.</p>`}
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>How credits work</h3></div>
          <div class="card-body col" style="gap:10px">
            <div class="row" style="gap:10px"><span class="tx-ico in">${icon('check')}</span>
              <span class="small">Teach → credits are added after both sides confirm.</span></div>
            <div class="row" style="gap:10px"><span class="tx-ico out">${icon('lock')}</span>
              <span class="small">Book → credits are reserved, not spent.</span></div>
            <div class="row" style="gap:10px"><span class="tx-ico neutral">${icon('refresh')}</span>
              <span class="small">Cancel 12h before → reserved credits come back.</span></div>
          </div>
        </div>
      </div>
    </div>`;

  return {
    html,
    mount(root) {
      root.querySelectorAll('[data-session]').forEach(el => el.onclick = () => go(`/sessions/${el.dataset.session}`));
      root.querySelectorAll('[data-skill]').forEach(el => el.onclick = () => go(`/skills/${el.dataset.skill}`));
      root.querySelectorAll('[data-copy]').forEach(el => el.onclick = (e) => { e.stopPropagation(); copyText(el.dataset.copy); });
      const cols = root.querySelector('#home-columns');
      if (cols && window.innerWidth < 900) cols.style.gridTemplateColumns = '1fr';
    }
  };
}

/* =====================================================================
   Search
   ===================================================================== */
async function SearchPage(params, query) {
  const cats = await getCategories();
  const state = {
    q: query.q || '',
    category: query.category || '',
    min_rating: query.min_rating || '',
    day: query.day || '',
    sort: query.sort || 'rating'
  };
  const html = `
    ${pageHead('Find a skill', 'Search every skill offered by verified students on campus.')}
    <div class="filters-bar">
      <div class="input-group">${icon('search', 'ig-icon')}
        <input class="input" id="q" placeholder="Try “Python”, “guitar”, “calculus”…" value="${esc(state.q)}" />
      </div>
      <select class="select" id="category">
        <option value="">All categories</option>
        ${cats.map(c => `<option value="${c.id}" ${String(state.category) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select>
      <select class="select" id="min_rating">
        <option value="">Any rating</option>
        ${[4.5, 4, 3.5, 3].map(r => `<option value="${r}" ${String(state.min_rating) === String(r) ? 'selected' : ''}>${r}+ stars</option>`).join('')}
      </select>
      <select class="select" id="day">
        <option value="">Any day</option>
        ${DAY_NAMES.map((d, i) => `<option value="${i}" ${String(state.day) === String(i) ? 'selected' : ''}>${d}</option>`).join('')}
      </select>
      <select class="select" id="sort">
        <option value="rating" ${state.sort === 'rating' ? 'selected' : ''}>Top rated</option>
        <option value="price" ${state.sort === 'price' ? 'selected' : ''}>Lowest credits</option>
        <option value="new" ${state.sort === 'new' ? 'selected' : ''}>Newest</option>
      </select>
      <button class="btn btn-ghost btn-sm" id="reset">${icon('refresh')} Reset</button>
    </div>
    <div class="row between mb-2">
      <span class="small muted" id="result-count">Searching…</span>
      <span class="small muted">Credits are reserved only when a teacher accepts</span>
    </div>
    <div id="results">${skeletonCards(6)}</div>`;

  let current = null;

  async function run() {
    const params2 = new URLSearchParams();
    Object.entries(state).forEach(([k, v]) => { if (v !== '' && v !== null) params2.set(k, v); });
    history.replaceState(null, '', `#/search${params2.toString() ? '?' + params2.toString() : ''}`);
    const box = document.getElementById('results');
    const countEl = document.getElementById('result-count');
    if (!box) return;
    box.innerHTML = skeletonCards(6);
    try {
      const res = await API.get(`/api/search?${params2.toString()}`);
      current = res;
      countEl.textContent = `${res.count} skill${res.count === 1 ? '' : 's'} found`;
      box.innerHTML = res.results.length
        ? `<div class="grid g3">${res.results.map(skillCard).join('')}</div>`
        : `<div class="card"><div class="card-body">
            ${emptyState('search', res.message || 'No skills matched', 'Try a broader keyword, remove a filter, or explore the related skills below.')}
            ${(res.related && res.related.length) ? `<div class="divider"></div>
              <h3 class="mb-2">Related skills you might like</h3>
              <div class="grid g3">${res.related.map(skillCard).join('')}</div>` : ''}
          </div></div>`;
      box.querySelectorAll('[data-skill]').forEach(el => el.onclick = () => go(`/skills/${el.dataset.skill}`));
    } catch (err) {
      box.innerHTML = `<div class="card"><div class="card-body">${emptyState('alert', 'Search failed', err.message)}</div></div>`;
    }
  }

  return {
    html,
    async mount(root) {
      const bind = (id, key) => {
        const el = root.querySelector('#' + id);
        el.onchange = () => { state[key] = el.value; run(); };
      };
      root.querySelector('#q').oninput = debounce((e) => { state.q = e.target.value; run(); }, 350);
      bind('category', 'category'); bind('min_rating', 'min_rating'); bind('day', 'day'); bind('sort', 'sort');
      root.querySelector('#reset').onclick = () => {
        Object.keys(state).forEach(k => state[k] = '');
        state.sort = 'rating';
        go('/search'); rerender();
      };
      await run();
    }
  };
}

/* =====================================================================
   Skill detail + booking
   ===================================================================== */
async function SkillDetailPage(params) {
  const [{ skill }, meRes] = await Promise.all([API.get(`/api/skills/${params.id}`), API.get('/api/me')]);
  const me = meRes.user;
  App.user = me;
  const isOwner = skill.teacher && skill.teacher.id === me.id;
  const slotsByDay = {};
  (skill.slots || []).forEach(s => {
    const key = s.starts_at.slice(0, 10);
    (slotsByDay[key] = slotsByDay[key] || []).push(s);
  });

  const html = `
    <div class="breadcrumbs"><a href="#/search">Skills</a> ${icon('chevron')} <span>${esc(skill.title)}</span></div>
    <div class="grid" style="grid-template-columns:1.55fr 1fr;gap:20px" id="detail-grid">
      <div class="col" style="gap:18px">
        <div class="detail-hero">
          <div class="row wrap" style="gap:8px;position:relative">
            <span class="badge">${esc(skill.category)}</span>
            <span class="badge">${esc(skill.level)}</span>
            <span class="badge">${icon('wallet')} ${skill.credit_cost} credits / hour</span>
          </div>
          <h1 class="mt-2">${esc(skill.title)}</h1>
          <p class="muted mt-2" style="max-width:560px;font-size:14.5px;line-height:1.65">${esc(skill.description || 'No description yet.')}</p>
          <div class="row mt-3" style="gap:10px;position:relative">${avatarHTML(skill.teacher, 'sm')}
            <div><div class="small strong" style="color:#fff">${esc(skill.teacher.name)}</div>
              <div class="tiny" style="color:rgba(255,255,255,.7)">${esc(skill.teacher.faculty || 'Student')} ·
                ${skill.teacher_rating_count} rating${skill.teacher_rating_count === 1 ? '' : 's'}</div></div>
            <div class="spacer"></div>${starsHTML(skill.teacher_rating, skill.teacher_rating_count)}
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>About this skill</h3>
            <span class="badge badge-ok">${icon('check')} Offered by a verified student</span></div>
          <div class="card-body col" style="gap:14px">
            <p style="font-size:14.5px;line-height:1.68">${esc(skill.description || 'The teacher has not written a description yet.')}</p>
            <div class="grid g3" style="gap:10px">
              <div class="card card-pad" style="box-shadow:none;background:var(--surface-2)">
                <div class="tiny muted">Session length</div><div class="strong">60 minutes</div></div>
              <div class="card card-pad" style="box-shadow:none;background:var(--surface-2)">
                <div class="tiny muted">Level</div><div class="strong">${esc(skill.level)}</div></div>
              <div class="card card-pad" style="box-shadow:none;background:var(--surface-2)">
                <div class="tiny muted">Cost</div><div class="strong">${skill.credit_cost} credits</div></div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>What students say (${skill.reviews.length})</h3>
            ${skill.reviews.length ? starsHTML(skill.teacher_rating, skill.teacher_rating_count) : ''}</div>
          <div class="card-body col" style="gap:14px">
            ${skill.reviews.length ? skill.reviews.map(r => `
              <div class="row" style="gap:12px;align-items:flex-start">
                ${avatarHTML({ initials: r.initials, color: r.color, name: r.author }, 'sm')}
                <div style="min-width:0">
                  <div class="row" style="gap:8px"><span class="small strong">${esc(r.author)}</span>
                    <span class="tiny muted">${timeAgo(r.created_at)}</span></div>
                  <div class="stars" style="margin:2px 0 4px">${Array.from({ length: 5 }).map((_, i) => icon('star', i < r.stars ? '' : 'off')).join('')}</div>
                  <div class="small" style="color:var(--ink-2);line-height:1.55">${esc(r.review || 'No written review.')}</div>
                </div>
              </div>`).join('<div class="divider" style="margin:0"></div>')
              : `<p class="small muted">No reviews for this teacher yet. Be the first to book and rate.</p>`}
          </div>
        </div>
      </div>

      <div class="col" style="gap:16px">
        <div class="card" style="position:sticky;top:84px">
          <div class="card-head"><h3>Book a session</h3>
            <span class="badge badge-accent">${icon('wallet')} ${skill.credit_cost} cr</span></div>
          <div class="card-body">
            ${isOwner ? `<p class="small muted">This is your own skill. Manage the slots from <a href="#/my-skills">My skills</a>.</p>`
              : (skill.slots.length ? `
              <div class="field mb-2">
                <label>Pick a free slot</label>
                <div class="col" style="gap:12px">
                  ${Object.entries(slotsByDay).slice(0, 4).map(([day, slots]) => `
                    <div>
                      <div class="tiny muted mb-1" style="text-transform:uppercase;letter-spacing:.06em;font-weight:700">${fmtDate(day)}</div>
                      <div class="slot-grid">
                        ${slots.map(s => `<div class="slot" data-slot="${s.starts_at}"><div class="d">${fmtTime(s.starts_at)}</div>
                          <div class="t">${s.duration} min</div></div>`).join('')}
                      </div>
                    </div>`).join('')}
                </div>
              </div>
              <div class="field mb-2"><label for="topic">What do you want to cover?</label>
                <textarea class="textarea" id="topic" placeholder="e.g. I want to understand loops and write a small script."></textarea></div>
              <div class="row between mb-2">
                <span class="small muted">Your balance</span>
                <span class="small strong">${me.credits_available} credits</span>
              </div>
              <div id="book-error" class="error-text hide mb-2"></div>
              <button class="btn btn-block" id="book-btn">${icon('calendar')} Request this session</button>
              <p class="hint mt-2">The teacher has 48 hours to answer. Credits are reserved only after acceptance.</p>` :
              `<div class="empty" style="padding:24px 0">${`<div class="empty-icon">${icon('clock')}</div>`}
                <h4>No open slots</h4><p>${esc(skill.teacher.name.split(' ')[0])} has no free slot in the next two weeks.
                Save the teacher to your favourites to come back later.</p>
                <button class="btn btn-soft btn-sm" id="fav-btn">${icon('heart')} Save teacher</button></div>`)}
          </div>
          <div class="card-foot row between">
            <button class="btn btn-ghost btn-sm" id="fav-btn2">${icon('heart')} Favourite</button>
            <a class="btn btn-ghost btn-sm" href="#/report?user=${skill.teacher.id}">${icon('flag')} Report</a>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>${esc(skill.teacher.name.split(' ')[0])} also teaches</h3></div>
          <div class="card-body col" style="gap:8px">
            ${(skill.other_skills && skill.other_skills.length) ? skill.other_skills.map(s => `
              <a class="row between" href="#/skills/${s.id}" style="padding:9px 11px;border:1px solid var(--line);border-radius:11px">
                <span class="small strong">${esc(s.title)}</span>
                <span class="badge badge-accent">${s.credit_cost} cr</span></a>`).join('')
              : `<p class="small muted">No other skills right now.</p>`}
            <a class="btn btn-ghost btn-sm mt-2" href="#/profile/${skill.teacher.id}">View full profile</a>
          </div>
        </div>
      </div>
    </div>`;

  return {
    html,
    mount(root) {
      const grid = root.querySelector('#detail-grid');
      if (grid && window.innerWidth < 900) grid.style.gridTemplateColumns = '1fr';

      let selected = null;
      root.querySelectorAll('[data-slot]').forEach(el => {
        el.onclick = () => {
          root.querySelectorAll('[data-slot]').forEach(x => x.classList.remove('is-active'));
          el.classList.add('is-active');
          selected = el.dataset.slot;
        };
      });

      const bookBtn = root.querySelector('#book-btn');
      if (bookBtn) {
        bookBtn.onclick = async () => {
          const err = root.querySelector('#book-error');
          err.classList.add('hide');
          if (!selected) { err.textContent = 'Choose a time slot first.'; err.classList.remove('hide'); return; }
          busy(bookBtn, true, 'Sending request');
          try {
            const res = await API.post('/api/sessions', {
              skill_id: skill.id, starts_at: selected, topic: root.querySelector('#topic').value.trim()
            });
            toast(res.message);
            go(`/sessions/${res.id}`);
          } catch (e) {
            err.textContent = e.message; err.classList.remove('hide');
          } finally { busy(bookBtn, false); }
        };
      }

      const fav = async (btn) => {
        try {
          await API.post(`/api/favorites/${skill.teacher.id}`);
          toast('Teacher saved to favourites.');
          if (btn) { btn.innerHTML = `${icon('check')} Saved`; btn.disabled = true; }
        } catch (e) { toast(e.message, 'err'); }
      };
      ['#fav-btn', '#fav-btn2'].forEach(sel => {
        const btn = root.querySelector(sel);
        if (btn) btn.onclick = () => fav(btn);
      });
    }
  };
}

/* =====================================================================
   Matching
   ===================================================================== */
async function MatchingPage() {
  const res = await API.get('/api/matches');
  const matches = res.matches || [];
  const interests = res.interests || [];
  const html = `
    ${pageHead('Smart matching', 'We rank teachers for the skills on your learning list — rating first, then availability overlap.',
      `<a class="btn btn-ghost" href="#/interests">${icon('settings')} Edit interests</a>`)}
    ${interests.length ? `<div class="row wrap mb-3" style="gap:8px">
        <span class="small muted">Matching on:</span>
        ${interests.map(i => `<span class="badge badge-brand">${esc(i)}</span>`).join('')}
      </div>` : ''}
    ${matches.length ? `<div class="grid g3">${matches.map(m => `
      <div class="skill-card">
        <div class="row between"><span class="badge badge-brand">${esc(m.category)}</span>
          <span class="badge ${m.source === 'title' ? 'badge-ok' : 'badge'}">${m.source === 'title' ? 'Exact interest' : 'Same category'}</span></div>
        <h3 class="mt-2">${esc(m.title)}</h3>
        <div class="row mt-2" style="gap:9px">${avatarHTML(m.teacher, 'sm')}
          <div style="min-width:0"><div class="small strong">${esc(m.teacher.name)}</div>
            <div class="tiny muted">${starsHTML(m.teacher.reputation, m.teacher.rating_count)}</div></div></div>
        <div class="small muted mt-2">Matched by <b>${esc(m.matched_interest)}</b> · ${m.overlap_slots} weekly slot${m.overlap_slots === 1 ? '' : 's'}</div>
        <div class="foot">
          <span class="price-tag">${icon('wallet')} ${m.credit_cost} cr</span>
          <div class="row" style="gap:6px">
            <button class="btn btn-ghost btn-sm" data-dismiss="${m.teacher.id}">Dismiss</button>
            <a class="btn btn-sm" href="#/skills/${m.skill_id}">View</a>
          </div>
        </div>
      </div>`).join('')}</div>`
      : `<div class="card"><div class="card-body">${emptyState('sparkles',
          interests.length ? 'No teacher left to match' : 'Tell us what you want to learn',
          interests.length
            ? 'You dismissed every match for these interests. Add another interest or search manually.'
            : 'Add a few skills to your learning list and matching will rank the best teachers for you.',
          `<a class="btn btn-sm" href="#/interests">Add interests</a> <a class="btn btn-ghost btn-sm" href="#/search">Search manually</a>`)}
        </div></div>`}`;

  return {
    html,
    mount(root) {
      root.querySelectorAll('[data-dismiss]').forEach(btn => {
        btn.onclick = async () => {
          try {
            await API.post(`/api/matches/${btn.dataset.dismiss}/dismiss`);
            toast('Match dismissed.');
            rerender();
          } catch (e) { toast(e.message, 'err'); }
        };
      });
    }
  };
}

/* =====================================================================
   My skills + availability
   ===================================================================== */
async function MySkillsPage() {
  const [skillsRes, cats] = await Promise.all([API.get('/api/skills/mine'), getCategories()]);
  const skills = skillsRes.skills || [];

  const availabilityGrid = (skill) => `
    <div class="day-grid mt-2">
      ${DAY_NAMES.map((day, i) => {
        const slots = skill.availability.filter(s => s.weekday === i);
        return `<div class="day-col"><div class="dh">${day.slice(0, 3)}</div>
          ${slots.length ? slots.map(s => `<div class="day-slot">${s.start_time}
            <button data-del-slot="${s.id}" title="Remove slot">${icon('x')}</button></div>`).join('')
            : '<div class="tiny muted center" style="padding-top:6px">—</div>'}
        </div>`;
      }).join('')}
    </div>`;

  const html = `
    ${pageHead('My skills', 'Everything you teach, its price in credits and your weekly availability.',
      `<button class="btn" id="add-skill">${icon('plus')} Add a skill</button>`)}
    ${skills.length ? skills.map(s => `
      <div class="card mb-3" data-skill-card="${s.id}">
        <div class="card-head">
          <div>
            <div class="row" style="gap:8px"><h3>${esc(s.title)}</h3>
              <span class="badge badge-brand">${esc(s.category)}</span>
              <span class="badge">${esc(s.level)}</span>
              <span class="badge badge-accent">${icon('wallet')} ${s.credit_cost} cr / hour</span></div>
            <p class="small muted mt-1">${esc(s.description || 'No description yet.')}</p>
          </div>
          <div class="row" style="gap:8px">
            <button class="btn btn-ghost btn-sm" data-edit="${s.id}">${icon('pen')} Edit</button>
            <button class="btn btn-danger-soft btn-sm" data-delete="${s.id}">${icon('trash')} Delete</button>
          </div>
        </div>
        <div class="card-body">
          <div class="row between wrap" style="gap:10px">
            <div class="row" style="gap:16px">
              <span class="small muted">${icon('calendar')} ${s.availability.length} weekly slot${s.availability.length === 1 ? '' : 's'}</span>
              <span class="small muted">${icon('clock')} ${s.pending_count} pending / booked</span>
              <span class="small muted">${icon('checkCircle')} ${s.completed_count} completed</span>
            </div>
            <button class="btn btn-soft btn-sm" data-add-slot="${s.id}">${icon('plus')} Add availability</button>
          </div>
          ${availabilityGrid(s)}
        </div>
      </div>`).join('')
      : `<div class="card"><div class="card-body">${emptyState('book', 'You are not teaching yet',
          'Add the first skill you feel comfortable teaching. You earn credits every time a classmate books you.',
          `<button class="btn btn-sm" id="add-skill-2">Add your first skill</button>`)}</div></div>`}`;

  function skillFormModal(skill) {
    const isEdit = !!skill;
    openModal({
      title: isEdit ? 'Edit skill' : 'Add a skill you teach',
      subtitle: isEdit ? 'Changes apply to new bookings immediately.' : 'Students will see this on your profile and in search.',
      wide: true,
      body: `<form id="skill-form" class="col" style="gap:14px">
        <div class="field"><label for="title">Skill name</label>
          <input class="input" id="title" name="title" placeholder="e.g. Python from Zero" value="${esc(skill ? skill.title : '')}" required /></div>
        <div class="grid g2" style="gap:12px">
          <div class="field"><label for="category_id">Category</label>
            <select class="select" id="category_id" name="category_id">
              ${cats.map(c => `<option value="${c.id}" ${skill && skill.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select></div>
          <div class="field"><label for="level">Level</label>
            <select class="select" id="level" name="level">
              ${LEVELS.map(l => `<option ${skill && skill.level === l ? 'selected' : ''}>${l}</option>`).join('')}
            </select></div>
        </div>
        <div class="field"><label for="credit_cost">Credit cost per hour</label>
          <input class="input" id="credit_cost" name="credit_cost" type="number" min="1" max="10" value="${skill ? skill.credit_cost : 2}" />
          <div class="hint">Admin policy allows 1–10 credits per hour.</div></div>
        <div class="field"><label for="description">What will you teach?</label>
          <textarea class="textarea" id="description" name="description" placeholder="Topics covered, what the student should bring, how the session runs.">${esc(skill ? skill.description : '')}</textarea></div>
        <div id="skill-error" class="error-text hide"></div>
      </form>`,
      footer: `<button class="btn btn-ghost" data-cancel>Cancel</button>
        <button class="btn" data-save>${isEdit ? 'Save changes' : 'Add skill'}</button>`,
      onMount(el, close) {
        el.querySelector('[data-cancel]').onclick = close;
        el.querySelector('[data-save]').onclick = async () => {
          const form = el.querySelector('#skill-form');
          const err = el.querySelector('#skill-error');
          const payload = {
            title: form.title.value.trim(),
            category_id: Number(form.category_id.value),
            level: form.level.value,
            credit_cost: Number(form.credit_cost.value),
            description: form.description.value.trim()
          };
          const btn = el.querySelector('[data-save]');
          busy(btn, true, 'Saving');
          try {
            if (isEdit) await API.patch(`/api/skills/${skill.id}`, payload);
            else await API.post('/api/skills', payload);
            toast(isEdit ? 'Skill updated.' : 'Skill added to your profile.');
            close(); rerender();
          } catch (e) {
            err.textContent = e.message; err.classList.remove('hide');
          } finally { busy(btn, false); }
        };
      }
    });
  }

  function slotModal(skill) {
    openModal({
      title: 'Add availability',
      subtitle: `Weekly slot for ${skill.title}`,
      body: `<form id="slot-form" class="col" style="gap:14px">
        <div class="grid g2" style="gap:12px">
          <div class="field"><label for="weekday">Day</label>
            <select class="select" id="weekday">${DAY_NAMES.map((d, i) => `<option value="${i}">${d}</option>`).join('')}</select></div>
          <div class="field"><label for="start_time">Start time</label>
            <input class="input" id="start_time" type="time" value="18:00" /></div>
        </div>
        <div class="field"><label for="duration">Duration</label>
          <select class="select" id="duration">
            <option value="60">60 minutes</option><option value="30">30 minutes</option>
            <option value="90">90 minutes</option><option value="120">120 minutes</option></select></div>
        <div class="hint">Students can book any matching date in the next 14 days.</div>
        <div id="slot-error" class="error-text hide"></div>
      </form>`,
      footer: `<button class="btn btn-ghost" data-cancel>Cancel</button><button class="btn" data-save>Add slot</button>`,
      onMount(el, close) {
        el.querySelector('[data-cancel]').onclick = close;
        el.querySelector('[data-save]').onclick = async () => {
          const err = el.querySelector('#slot-error');
          const btn = el.querySelector('[data-save]');
          busy(btn, true, 'Adding');
          try {
            const res = await API.post(`/api/skills/${skill.id}/slots`, {
              weekday: Number(el.querySelector('#weekday').value),
              start_time: el.querySelector('#start_time').value,
              duration: Number(el.querySelector('#duration').value)
            });
            toast(res.message); close(); rerender();
          } catch (e) {
            err.textContent = e.message; err.classList.remove('hide');
          } finally { busy(btn, false); }
        };
      }
    });
  }

  return {
    html,
    mount(root) {
      root.querySelector('#add-skill')?.addEventListener('click', () => skillFormModal(null));
      root.querySelector('#add-skill-2')?.addEventListener('click', () => skillFormModal(null));
      root.querySelectorAll('[data-edit]').forEach(btn => {
        btn.onclick = () => skillFormModal(skills.find(s => String(s.id) === btn.dataset.edit));
      });
      root.querySelectorAll('[data-add-slot]').forEach(btn => {
        btn.onclick = () => slotModal(skills.find(s => String(s.id) === btn.dataset.addSlot));
      });
      root.querySelectorAll('[data-del-slot]').forEach(btn => {
        btn.onclick = async (e) => {
          e.stopPropagation();
          try { await API.del(`/api/slots/${btn.dataset.delSlot}`); toast('Slot removed.'); rerender(); }
          catch (err) { toast(err.message, 'err'); }
        };
      });
      root.querySelectorAll('[data-delete]').forEach(btn => {
        btn.onclick = async () => {
          const skill = skills.find(s => String(s.id) === btn.dataset.delete);
          const ok = await confirmDialog({
            title: `Delete ${skill.title}?`,
            message: 'Students will no longer find this skill. Skills with pending or booked sessions cannot be deleted.',
            confirmText: 'Delete skill', danger: true
          });
          if (!ok) return;
          try { const res = await API.del(`/api/skills/${skill.id}`); toast(res.message); rerender(); }
          catch (e) { toast(e.message, 'err'); }
        };
      });
    }
  };
}

/* =====================================================================
   Learning interests
   ===================================================================== */
async function InterestsPage() {
  const [{ interests }, cats] = await Promise.all([API.get('/api/interests'), getCategories()]);
  const html = `
    ${pageHead('Learning interests', 'These are the skills matching uses to recommend teachers.',
      `<a class="btn btn-ghost" href="#/matching">${icon('zap')} See my matches</a>`)}
    <div class="grid" style="grid-template-columns:1.4fr 1fr;gap:18px" id="int-grid">
      <div class="card">
        <div class="card-head"><h3>Skills I want to learn</h3><span class="badge">${interests.length}</span></div>
        <div class="card-body">
          ${interests.length ? interests.map(i => `
            <div class="row between" style="padding:11px 0;border-bottom:1px solid var(--line)" data-interest-row>
              <div class="row" style="gap:10px"><span class="cat-ico" style="width:32px;height:32px;border-radius:9px">${icon('sparkles')}</span>
                <div><div class="small strong">${esc(i.title)}</div>
                  <div class="tiny muted">${esc(i.category || 'Any category')} · added ${timeAgo(i.created_at)}</div></div></div>
              <button class="btn btn-ghost btn-sm" data-remove="${i.id}">${icon('x')} Remove</button>
            </div>`).join('')
            : emptyState('sparkles', 'Your list is empty', 'Add the skills you are curious about and matching will find teachers for you.')}
        </div>
      </div>
      <div class="card" style="height:fit-content">
        <div class="card-head"><h3>Add an interest</h3></div>
        <div class="card-body">
          <form id="interest-form" class="col" style="gap:12px">
            <div class="field"><label for="title">Skill name</label>
              <input class="input" id="title" placeholder="e.g. Violin Basics" required />
              <div class="hint">Tip: use the exact skill name for an exact match, or pick a category for related teachers.</div></div>
            <div class="field"><label for="category_id">Category (optional)</label>
              <select class="select" id="category_id"><option value="">Any category</option>
                ${cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
            <div id="interest-error" class="error-text hide"></div>
            <button class="btn" type="submit">${icon('plus')} Add interest</button>
          </form>
        </div>
      </div>
    </div>`;

  return {
    html,
    mount(root) {
      const grid = root.querySelector('#int-grid');
      if (grid && window.innerWidth < 900) grid.style.gridTemplateColumns = '1fr';
      const form = root.querySelector('#interest-form');
      form.onsubmit = async (e) => {
        e.preventDefault();
        const err = root.querySelector('#interest-error');
        const btn = form.querySelector('button');
        busy(btn, true, 'Adding');
        try {
          const res = await API.post('/api/interests', {
            title: form.title.value.trim(),
            category_id: form.category_id.value ? Number(form.category_id.value) : null
          });
          toast(res.message); rerender();
        } catch (e2) { err.textContent = e2.message; err.classList.remove('hide'); }
        finally { busy(btn, false); }
      };
      root.querySelectorAll('[data-remove]').forEach(btn => {
        btn.onclick = async () => {
          try { await API.del(`/api/interests/${btn.dataset.remove}`); toast('Interest removed.'); rerender(); }
          catch (e) { toast(e.message, 'err'); }
        };
      });
    }
  };
}

/* =====================================================================
   Sessions list
   ===================================================================== */
async function SessionsPage(params, query) {
  const tab = query.tab || 'upcoming';
  const [{ sessions, counts }, meRes] = await Promise.all([API.get('/api/sessions'), API.get('/api/me')]);
  App.user = meRes.user;

  const sets = {
    upcoming: sessions.filter(s => ['requested', 'accepted'].includes(s.status)),
    requests: sessions.filter(s => s.status === 'requested' && s.role === 'teacher'),
    past: sessions.filter(s => !['requested', 'accepted'].includes(s.status))
  };
  const list = (sets[tab] || sets.upcoming).sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at));

  const row = (s) => `
    <div class="session-row" data-session="${s.id}">
      <div class="session-date"><div class="d">${dayNum(s.starts_at)}</div><div class="m">${monthShort(s.starts_at)}</div></div>
      <div style="min-width:0;flex:1">
        <div class="row" style="gap:8px"><div class="title">${esc(s.skill_title)}</div>${statusPill(s.status)}</div>
        <div class="meta">
          <span>${icon('clock')} ${fmtDateTime(s.starts_at)} · ${s.duration}m</span>
          <span>${s.role === 'teacher' ? 'Learner: ' : 'Teacher: '}${esc(s.role === 'teacher' ? s.learner.name : s.teacher.name)}</span>
          <span>${icon('wallet')} ${s.credit_cost} cr</span>
          ${s.unread_messages ? `<span class="badge badge-brand">${s.unread_messages} new message${s.unread_messages === 1 ? '' : 's'}</span>` : ''}
        </div>
      </div>
      <div class="actions">
        ${s.status === 'requested' && s.role === 'teacher'
          ? `<button class="btn btn-sm btn-ok" data-accept="${s.id}">Accept</button>
             <button class="btn btn-ghost btn-sm" data-decline="${s.id}">Decline</button>` : ''}
        ${s.status === 'completed' && !s.rated && s.role === 'learner'
          ? `<a class="btn btn-sm btn-soft" href="#/sessions/${s.id}">Rate</a>` : ''}
        <a class="btn btn-ghost btn-sm" href="#/sessions/${s.id}">Open</a>
      </div>
    </div>`;

  const html = `
    ${pageHead('My sessions', 'Everything you booked, requested or taught.',
      `<a class="btn btn-ghost" href="#/search">${icon('search')} Find a skill</a>`)}
    <div class="tabs">
      <button class="tab ${tab === 'upcoming' ? 'is-active' : ''}" data-tab="upcoming">Upcoming
        <span class="count">${sets.upcoming.length}</span></button>
      <button class="tab ${tab === 'requests' ? 'is-active' : ''}" data-tab="requests">Requests to answer
        <span class="count">${sets.requests.length}</span></button>
      <button class="tab ${tab === 'past' ? 'is-active' : ''}" data-tab="past">History
        <span class="count">${sets.past.length}</span></button>
    </div>
    ${list.length ? `<div class="col" style="gap:10px">${list.map(row).join('')}</div>`
      : `<div class="card"><div class="card-body">${emptyState('calendar',
          tab === 'requests' ? 'No requests waiting' : tab === 'past' ? 'No past sessions yet' : 'Nothing scheduled',
          tab === 'requests' ? 'When a student requests one of your skills, it appears here and you have 48 hours to answer.'
            : 'Book a skill you want to learn, or add availability so students can book you.',
          `<a class="btn btn-sm" href="#/search">Browse skills</a>`)}</div></div>`}`;

  return {
    html,
    mount(root) {
      root.querySelectorAll('[data-tab]').forEach(t => t.onclick = () => go(`/sessions?tab=${t.dataset.tab}`));
      root.querySelectorAll('[data-session]').forEach(el => el.onclick = (e) => {
        if (e.target.closest('button')) return;
        go(`/sessions/${el.dataset.session}`);
      });
      root.querySelectorAll('[data-accept]').forEach(btn => {
        btn.onclick = async () => {
          try { const r = await API.post(`/api/sessions/${btn.dataset.accept}/accept`); toast(r.message); rerender(); }
          catch (e) { toast(e.message, 'err'); }
        };
      });
      root.querySelectorAll('[data-decline]').forEach(btn => {
        btn.onclick = async () => {
          const ok = await confirmDialog({ title: 'Decline this request?', message: 'The learner is told and no credits are taken.', confirmText: 'Decline', danger: true });
          if (!ok) return;
          try { const r = await API.post(`/api/sessions/${btn.dataset.decline}/decline`, {}); toast(r.message); rerender(); }
          catch (e) { toast(e.message, 'err'); }
        };
      });
    }
  };
}

/* =====================================================================
   Session detail
   ===================================================================== */
async function SessionDetailPage(params) {
  const [{ session: s }, meRes] = await Promise.all([API.get(`/api/sessions/${params.id}`), API.get('/api/me')]);
  const me = meRes.user;
  App.user = me;
  const other = s.role === 'teacher' ? s.learner : s.teacher;
  const isTeacher = s.role === 'teacher';
  const end = parseDate(s.starts_at) ? new Date(parseDate(s.starts_at).getTime() + s.duration * 60000) : null;
  const started = parseDate(s.starts_at) <= new Date();

  const steps = [
    { key: 'requested', label: 'Requested', done: true, at: s.created_at },
    { key: 'accepted', label: 'Confirmed', done: ['accepted', 'completed'].includes(s.status), at: s.status === 'accepted' ? s.created_at : null },
    { key: 'completed', label: 'Completed', done: s.status === 'completed', at: null }
  ];

  const actionPanel = () => {
    if (s.status === 'requested' && isTeacher) {
      return `<p class="small muted mb-2">${esc(other.name)} asked for this slot. Accepting reserves their credits — nothing is
        transferred until you both confirm the session happened.</p>
        <div class="col" style="gap:8px">
          <button class="btn btn-ok btn-block" id="act-accept">${icon('check')} Accept request</button>
          <button class="btn btn-ghost btn-block" id="act-decline">Decline</button>
        </div>`;
    }
    if (s.status === 'requested') {
      return `<p class="small muted mb-2">Waiting for ${esc(other.name.split(' ')[0])} to answer. The request expires
        automatically after 48 hours and no credits are taken.</p>
        <button class="btn btn-ghost btn-block" id="act-cancel">${icon('x')} Cancel request</button>`;
    }
    if (s.status === 'accepted') {
      const mine = isTeacher ? s.teacher_confirmed : s.learner_confirmed;
      const theirs = isTeacher ? s.learner_confirmed : s.teacher_confirmed;
      return `
        ${s.can_complete ? `
          <p class="small muted mb-2">The session end time has passed. Confirm it happened — ${esc(other.name.split(' ')[0])}
            must confirm too before ${s.credit_cost} credits are released.</p>
          <div class="col" style="gap:8px">
            ${mine ? `<button class="btn btn-ghost btn-block" disabled>${icon('check')} You confirmed</button>`
                   : `<button class="btn btn-ok btn-block" id="act-confirm">${icon('checkCircle')} Confirm completion</button>`}
            ${isTeacher ? '' : `<button class="btn btn-ghost btn-block" id="act-noshow">${icon('alert')} Teacher did not attend</button>`}
          </div>
          ${theirs ? `<p class="hint mt-2">${esc(other.name.split(' ')[0])} already confirmed.</p>` : ''}`
        : `<p class="small muted mb-2">This session is confirmed for ${fmtDateTime(s.starts_at)}. Confirmation opens after the
            session ends.</p>`}
        ${s.can_cancel ? `<button class="btn btn-ghost btn-block mt-2" id="act-cancel">${icon('x')} Cancel session</button>` : ''}`;
    }
    if (s.status === 'completed' && !s.rated && !isTeacher) {
      return `<p class="small muted mb-2">How was your session with ${esc(other.name)}?</p>
        <div class="stars lg" id="rate-stars" style="cursor:pointer;margin-bottom:10px">
          ${Array.from({ length: 5 }).map((_, i) => `<span data-star="${i + 1}">${icon('star', 'off')}</span>`).join('')}
        </div>
        <textarea class="textarea" id="rate-review" maxlength="300" placeholder="Optional review (max 300 characters)"></textarea>
        <button class="btn btn-block mt-2" id="act-rate">${icon('star')} Submit rating</button>`;
    }
    if (s.status === 'completed') {
      return `<p class="small muted">This session is complete. ${s.rated ? 'A rating was submitted.' : 'No rating was submitted.'}</p>`;
    }
    return `<p class="small muted">This session is ${esc(s.status)}. No further actions are available.</p>`;
  };

  const html = `
    <div class="breadcrumbs"><a href="#/sessions">Sessions</a> ${icon('chevron')} <span>${esc(s.skill_title)}</span></div>
    <div class="page-head">
      <div>
        <div class="row" style="gap:10px"><h1>${esc(s.skill_title)}</h1>${statusPill(s.status)}</div>
        <p>${fmtDateTime(s.starts_at)} · ${s.duration} minutes ·
          ${isTeacher ? 'you are teaching' : 'you are learning'} · ${s.credit_cost} credits</p>
      </div>
      <div class="row">
        <a class="btn btn-ghost btn-sm" href="#/skills/${s.skill_id}">Skill page</a>
        <a class="btn btn-ghost btn-sm" href="#/profile/${other.id}">${avatarHTML(other, 'sm')} ${esc(other.name.split(' ')[0])}</a>
      </div>
    </div>

    <div class="grid" style="grid-template-columns:1.55fr 1fr;gap:18px" id="session-grid">
      <div class="col" style="gap:16px">
        <div class="card">
          <div class="card-head"><h3>Progress</h3><span class="badge">${esc(s.status)}</span></div>
          <div class="card-body">
            <div class="timeline">
              ${steps.map(st => `<div class="tl-item">
                <div class="tl-dot ${st.done ? 'ok' : ''}">${icon(st.done ? 'check' : 'clock')}</div>
                <div class="tl-body"><div class="t">${st.label}</div>
                  <div class="d">${st.done ? (st.at ? fmtDateTime(st.at) : 'done') : 'pending'}</div></div>
              </div>`).join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Session details</h3>
            ${isTeacher && s.status === 'accepted' ? `<button class="btn btn-ghost btn-sm" id="edit-details">${icon('pen')} Edit</button>` : ''}</div>
          <div class="card-body col" style="gap:14px">
            <div>
              <div class="tiny muted">Topic</div>
              <div class="small mt-1">${esc(s.topic || 'No topic agreed yet.')}</div>
              ${(!isTeacher && ['requested', 'accepted'].includes(s.status)) ? `
                <form class="row mt-2" id="topic-form" style="gap:8px">
                  <input class="input" name="topic" placeholder="Add or update the topic" value="${esc(s.topic)}" />
                  <button class="btn btn-sm" type="submit">Save</button></form>` : ''}
            </div>
            <div>
              <div class="tiny muted">How to join</div>
              ${s.meeting_link ? `<div class="row mt-1" style="gap:8px">
                  ${icon('video')}<a href="${esc(s.meeting_link)}" target="_blank" rel="noopener" class="small">${esc(s.meeting_link)}</a>
                  <button class="btn btn-ghost btn-sm" data-copy="${esc(s.meeting_link)}">${icon('copy')}</button></div>` : ''}
              ${s.location ? `<div class="row mt-1" style="gap:8px">${icon('pin')}<span class="small">${esc(s.location)}</span></div>` : ''}
              ${!s.meeting_link && !s.location ? `<p class="small muted mt-1">Not added yet${isTeacher ? ' — add a link or a location so the student knows where to go.' : '. Your teacher will add it soon.'}</p>` : ''}
            </div>
            ${s.request_note ? `<div><div class="tiny muted">Note from the learner</div>
              <div class="small mt-1">${esc(s.request_note)}</div></div>` : ''}
            ${s.cancel_reason ? `<div><div class="tiny muted">Reason</div>
              <div class="small mt-1">${esc(s.cancel_reason)}</div></div>` : ''}
          </div>
        </div>

        ${['requested', 'accepted', 'completed'].includes(s.status) ? `
        <div class="card">
          <div class="card-head"><h3>${icon('message')} Messages</h3>
            <span class="small muted">${esc(other.name)}</span></div>
          <div class="chat">
            <div class="chat-body" id="chat-body">
              ${s.messages.length ? s.messages.map(m => `
                <div class="msg ${m.mine ? 'mine' : ''}">
                  ${avatarHTML({ initials: m.initials, color: m.color, name: m.author }, 'sm')}
                  <div><div class="bubble">${esc(m.body)}<div class="at">${timeAgo(m.created_at)}</div></div></div>
                </div>`).join('')
                : `<div class="center" style="margin:auto;color:var(--muted);font-size:13px">
                    No messages yet. Say hello and agree on the details.</div>`}
            </div>
            <form class="chat-input" id="chat-form">
              <input class="input" id="chat-input" placeholder="Write a message…" autocomplete="off" />
              <button class="btn" type="submit">${icon('send')}</button>
            </form>
          </div>
        </div>` : ''}
      </div>

      <div class="col" style="gap:16px">
        <div class="card">
          <div class="card-head"><h3>${isTeacher ? 'Your learner' : 'Your teacher'}</h3>
            <button class="icon-btn" id="block-btn" title="${isTeacher ? 'Block learner' : 'Block teacher'}">${icon('ban')}</button></div>
          <div class="card-body">
            <div class="row" style="gap:12px">${avatarHTML(other, 'lg')}
              <div><div class="strong">${esc(other.name)}</div>
                <div class="tiny muted">${esc(other.faculty || 'Student')} · ${esc(other.year || '')}</div>
                <div class="mt-1">${starsHTML(other.reputation, other.rating_count)}</div></div></div>
            <a class="btn btn-ghost btn-sm btn-block mt-2" href="#/profile/${other.id}">View profile</a>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Credits</h3><span class="badge badge-accent">${s.credit_cost} total</span></div>
          <div class="card-body col" style="gap:9px">
            <div class="row between"><span class="small muted">Status</span>
              <span class="small strong">${
                s.status === 'accepted' ? 'Reserved from learner' :
                s.status === 'completed' ? 'Transferred to teacher' :
                s.status === 'cancelled' ? 'Released' :
                s.status === 'no_show' ? 'Refunded' : 'Not reserved yet'}</span></div>
            <div class="row between"><span class="small muted">Session cost</span><span class="small strong">${s.credit_cost} credits</span></div>
            <a class="btn btn-ghost btn-sm mt-1" href="#/wallet">Open wallet</a>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Actions</h3></div>
          <div class="card-body" id="action-body">${actionPanel()}</div>
          <div class="card-foot row between">
            <a class="btn btn-ghost btn-sm" href="#/report?session=${s.id}">${icon('flag')} Report an issue</a>
            ${s.status === 'accepted' || s.status === 'requested'
              ? `<button class="btn btn-ghost btn-sm" id="act-cancel-2">${icon('x')} Cancel</button>` : ''}
          </div>
        </div>
      </div>
    </div>`;

  return {
    html,
    mount(root) {
      const grid = root.querySelector('#session-grid');
      if (grid && window.innerWidth < 900) grid.style.gridTemplateColumns = '1fr';
      const chatBody = root.querySelector('#chat-body');
      if (chatBody) chatBody.scrollTop = chatBody.scrollHeight;

      const act = async (fn, confirmOpts) => {
        if (confirmOpts) { const ok = await confirmDialog(confirmOpts); if (!ok) return; }
        try { const r = await fn(); if (r && r.message) toast(r.message); rerender(); }
        catch (e) { toast(e.message, 'err'); }
      };

      root.querySelector('#act-accept')?.addEventListener('click', () => act(() => API.post(`/api/sessions/${s.id}/accept`)));
      root.querySelector('#act-decline')?.addEventListener('click', () => act(() => API.post(`/api/sessions/${s.id}/decline`, {}),
        { title: 'Decline this request?', message: 'The learner is notified and no credits are taken.', confirmText: 'Decline', danger: true }));
      ['#act-cancel', '#act-cancel-2'].forEach(sel => root.querySelector(sel)?.addEventListener('click', () =>
        act(() => API.post(`/api/sessions/${s.id}/cancel`, { reason: 'Cancelled by participant' }),
          { title: 'Cancel this session?', message: 'Cancelling at least 12 hours before the start releases any reserved credits.', confirmText: 'Cancel session', danger: true })));
      root.querySelector('#act-confirm')?.addEventListener('click', () => act(() => API.post(`/api/sessions/${s.id}/confirm`)));
      root.querySelector('#act-noshow')?.addEventListener('click', () => act(() => API.post(`/api/sessions/${s.id}/no-show`),
        { title: 'Report a no-show?', message: 'Use this only if the teacher did not attend. Your reserved credits are refunded immediately and the teacher is flagged.', confirmText: 'Report no-show', danger: true }));

      let starsPicked = 0;
      root.querySelectorAll('#rate-stars [data-star]').forEach(el => {
        el.onclick = () => {
          starsPicked = Number(el.dataset.star);
          root.querySelectorAll('#rate-stars [data-star]').forEach(x => {
            x.innerHTML = icon('star', Number(x.dataset.star) <= starsPicked ? '' : 'off');
          });
        };
        el.onmouseenter = () => {
          root.querySelectorAll('#rate-stars [data-star]').forEach(x => {
            x.innerHTML = icon('star', Number(x.dataset.star) <= Number(el.dataset.star) ? '' : 'off');
          });
        };
      });
      root.querySelector('#act-rate')?.addEventListener('click', async () => {
        if (!starsPicked) { toast('Choose a star rating first.', 'warn'); return; }
        try {
          const r = await API.post(`/api/sessions/${s.id}/rate`, { stars: starsPicked, review: root.querySelector('#rate-review').value.trim() });
          toast(r.message); rerender();
        } catch (e) { toast(e.message, 'err'); }
      });

      root.querySelector('#edit-details')?.addEventListener('click', () => {
        openModal({
          title: 'Session logistics', subtitle: 'Both participants see this on the session page.',
          body: `<form id="details-form" class="col" style="gap:14px">
            <div class="field"><label for="meeting_link">Meeting link</label>
              <input class="input" id="meeting_link" placeholder="https://meet.jit.si/…" value="${esc(s.meeting_link)}" /></div>
            <div class="field"><label for="location">Or a physical location</label>
              <input class="input" id="location" placeholder="Library, room 2B" value="${esc(s.location)}" /></div>
            <div id="details-error" class="error-text hide"></div>
          </form>`,
          footer: `<button class="btn btn-ghost" data-cancel>Cancel</button><button class="btn" data-save>Save</button>`,
          onMount(el, close) {
            el.querySelector('[data-cancel]').onclick = close;
            el.querySelector('[data-save]').onclick = async () => {
              try {
                await API.patch(`/api/sessions/${s.id}/details`, {
                  meeting_link: el.querySelector('#meeting_link').value.trim(),
                  location: el.querySelector('#location').value.trim()
                });
                toast('Session details saved.'); close(); rerender();
              } catch (e) {
                const err = el.querySelector('#details-error');
                err.textContent = e.message; err.classList.remove('hide');
              }
            };
          }
        });
      });

      root.querySelector('#topic-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await API.patch(`/api/sessions/${s.id}/details`, { topic: e.target.topic.value.trim() });
          toast('Topic updated.'); rerender();
        } catch (err) { toast(err.message, 'err'); }
      });

      root.querySelector('#chat-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = root.querySelector('#chat-input');
        if (!input.value.trim()) return;
        try {
          await API.post(`/api/messages/${s.id}`, { body: input.value.trim() });
          input.value = '';
          rerender();
        } catch (err) { toast(err.message, 'err'); }
      });

      root.querySelector('#block-btn')?.addEventListener('click', () => act(
        () => API.post(`/api/users/${other.id}/block`),
        { title: `Block ${other.name}?`, message: 'They will no longer be able to message you on Swapify.', confirmText: 'Block user', danger: true }));

      root.querySelectorAll('[data-copy]').forEach(el => el.onclick = () => copyText(el.dataset.copy));
    }
  };
}

/* =====================================================================
   Wallet
   ===================================================================== */
async function WalletPage() {
  const w = await API.get('/api/wallet');
  const labels = {
    grant: ['Your starting credits', 'in', 'sparkles'],
    reserve: ['Reserved for a session', 'out', 'lock'],
    refund: ['Refund from a cancelled session', 'in', 'refresh'],
    earn: ['Earned from teaching', 'in', 'checkCircle'],
    adjust: ['Admin credit adjustment', 'neutral', 'shield']
  };
  const html = `
    ${pageHead('Wallet', 'Your credits, what is reserved and every transaction.')}
    <div class="wallet-hero mb-3">
      <div class="row between wrap" style="gap:20px;position:relative">
        <div>
          <div class="k">Available balance</div>
          <div class="wallet-balance mt-1">${w.balance} <span style="font-size:18px;font-weight:600;opacity:.7">credits</span></div>
          <div class="sub-stat mt-2">${w.reserved} reserved in upcoming sessions · policy ${w.policy.min_credit_cost}–${w.policy.max_credit_cost} cr/hour</div>
        </div>
        <div class="row" style="gap:26px;position:relative">
          <div><div class="k">Earned teaching</div><div style="font-size:24px;font-weight:750">+${w.earned}</div></div>
          <div><div class="k">Spent learning</div><div style="font-size:24px;font-weight:750">-${w.spent}</div></div>
        </div>
      </div>
      <div class="row mt-3" style="gap:8px;position:relative">
        <a class="btn btn-white btn-sm" href="#/my-skills">${icon('plus')} Offer a skill</a>
        <a class="btn btn-ghost btn-sm" style="--btn-fg:#fff;border-color:rgba(255,255,255,.35)" href="#/search">Spend credits</a>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Transaction history</h3><span class="badge">${w.transactions.length}</span></div>
      ${w.transactions.length ? w.transactions.map(t => {
        const [label, dir, ic] = labels[t.type] || ['Credit movement', t.amount > 0 ? 'in' : 'out', 'dot'];
        return `<div class="tx-row">
          <div class="tx-ico ${dir}">${icon(ic)}</div>
          <div style="min-width:0;flex:1">
            <div class="small strong">${esc(label)}</div>
            <div class="tiny muted">${t.skill_title ? esc(t.skill_title) + ' · ' : ''}${timeAgo(t.created_at)}${t.note ? ' · ' + esc(t.note) : ''}</div>
          </div>
          <div class="tx-amt ${t.amount > 0 ? 'in' : 'out'}">${t.amount > 0 ? '+' : ''}${t.amount}</div>
        </div>`;
      }).join('')
      : `<div class="card-body">${emptyState('wallet', 'No transactions yet', 'Book or teach a session and every credit movement will show up here.')}</div>`}
    </div>`;

  return { html, mount() {} };
}

/* =====================================================================
   Notifications
   ===================================================================== */
async function NotificationsPage() {
  const res = await API.get('/api/notifications');
  const typeIcon = {
    request: 'calendar', session: 'calendar', reminder: 'clock', badge: 'award', rating: 'star',
    account: 'shield', admin: 'shield', message: 'message', report: 'flag', warning: 'alert', details: 'info'
  };
  const html = `
    ${pageHead('Notifications', 'Session updates, reminders and account messages.',
      `<button class="btn btn-ghost" id="read-all">${icon('check')} Mark all read</button>`)}
    <div class="card">
      ${res.notifications.length ? res.notifications.map(n => `
        <div class="notif-item ${n.is_read ? '' : 'unread'}" data-link="${esc(n.link || '')}">
          <span class="notif-dot"></span>
          <div class="notif-ico">${icon(typeIcon[n.type] || 'bell')}</div>
          <div style="min-width:0;flex:1">
            <div class="t">${esc(n.title)}</div>
            <div class="b">${esc(n.body)}</div>
            <div class="at">${timeAgo(n.created_at)}</div>
          </div>
          ${n.link ? `<a class="btn btn-ghost btn-sm" href="${esc(n.link)}">Open</a>` : ''}
        </div>`).join('')
        : `<div class="card-body">${emptyState('bell', 'Nothing yet', 'Notifications about your sessions, ratings and badges will appear here.')}</div>`}
    </div>`;

  return {
    html,
    mount(root) {
      root.querySelector('#read-all').onclick = async () => {
        try { await API.post('/api/notifications/read', {}); toast('All notifications marked as read.'); rerender(); }
        catch (e) { toast(e.message, 'err'); }
      };
      root.querySelectorAll('[data-link]').forEach(el => {
        if (!el.dataset.link) return;
        el.style.cursor = 'pointer';
        el.onclick = (e) => { if (!e.target.closest('a')) go(el.dataset.link.replace('#', '')); };
      });
    }
  };
}

/* =====================================================================
   Messages
   ===================================================================== */
async function MessagesPage(params, query) {
  const { threads } = await API.get('/api/messages/threads');
  const activeId = query.thread || (threads[0] && threads[0].session_id);
  let convo = null;
  if (activeId) {
    try { convo = await API.get(`/api/messages/${activeId}`); } catch (e) { convo = null; }
  }

  const html = `
    ${pageHead('Messages', 'Conversations are tied to a session, so nothing is sent to strangers.')}
    ${threads.length ? `<div class="grid" style="grid-template-columns:340px 1fr;gap:16px" id="msg-grid">
      <div class="card" style="height:fit-content">
        <div class="card-head"><h3>Conversations</h3><span class="badge">${threads.length}</span></div>
        <div>
          ${threads.map(t => `
            <div class="notif-item ${String(t.session_id) === String(activeId) ? 'unread' : ''}"
                 data-thread="${t.session_id}" style="cursor:pointer">
              ${avatarHTML(t.other, 'sm')}
              <div style="min-width:0;flex:1">
                <div class="row between"><span class="t">${esc(t.other.name)}</span>
                  ${t.unread ? `<span class="badge badge-brand">${t.unread}</span>` : ''}</div>
                <div class="b" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                  ${esc(t.last_message || t.skill_title)}</div>
                <div class="at">${esc(t.skill_title)} · session ${fmtDate(t.starts_at)}</div>
              </div>
            </div>`).join('')}
        </div>
      </div>
      <div class="card">
        ${convo ? `
          <div class="card-head">
            <div class="row" style="gap:10px">${avatarHTML(convo.other, 'sm')}
              <div><h3>${esc(convo.other.name)}</h3>
                <div class="tiny muted">${esc(convo.other.faculty || 'Student')}</div></div></div>
            <a class="btn btn-ghost btn-sm" href="#/sessions/${convo.session_id}">Open session</a>
          </div>
          <div class="chat">
            <div class="chat-body">
              ${convo.messages.length ? convo.messages.map(m => `
                <div class="msg ${m.mine ? 'mine' : ''}">
                  ${avatarHTML({ initials: m.initials, color: m.color, name: m.author }, 'sm')}
                  <div><div class="bubble">${esc(m.body)}<div class="at">${timeAgo(m.created_at)}</div></div></div>
                </div>`).join('') : `<div class="center" style="margin:auto;color:var(--muted);font-size:13px">Start the conversation.</div>`}
            </div>
            <form class="chat-input" id="thread-form">
              <input class="input" id="thread-input" placeholder="Write a message…" autocomplete="off" ${convo.you_blocked ? 'disabled' : ''} />
              <button class="btn" type="submit" ${convo.you_blocked ? 'disabled' : ''}>${icon('send')}</button>
            </form>
          </div>`
          : `<div class="card-body">${emptyState('message', 'Select a conversation', 'Choose a thread on the left to read and reply.')}</div>`}
      </div>
    </div>`
    : `<div class="card"><div class="card-body">${emptyState('message', 'No conversations yet',
        'Messaging opens when you request or book a session with someone.',
        `<a class="btn btn-sm" href="#/search">Find a skill</a>`)}</div></div>`}`;

  return {
    html,
    mount(root) {
      const grid = root.querySelector('#msg-grid');
      if (grid && window.innerWidth < 900) grid.style.gridTemplateColumns = '1fr';
      root.querySelectorAll('[data-thread]').forEach(el => {
        el.onclick = () => go(`/messages?thread=${el.dataset.thread}`);
      });
      const form = root.querySelector('#thread-form');
      if (form) form.onsubmit = async (e) => {
        e.preventDefault();
        const input = root.querySelector('#thread-input');
        if (!input.value.trim()) return;
        try { await API.post(`/api/messages/${convo.session_id}`, { body: input.value.trim() }); rerender(); }
        catch (err) { toast(err.message, 'err'); }
      };
    }
  };
}

/* =====================================================================
   Favorites
   ===================================================================== */
async function FavoritesPage() {
  const { favorites } = await API.get('/api/favorites');
  const html = `
    ${pageHead('Favourites', 'Teachers you saved to book again.')}
    ${favorites.length ? `<div class="grid g3">${favorites.map(f => `
      <div class="card card-pad card-hover">
        <div class="row between"><div class="row" style="gap:10px">${avatarHTML(f.teacher, 'sm')}
          <div><div class="small strong">${esc(f.teacher.name)}</div>
            <div class="tiny muted">${starsHTML(f.teacher.reputation, f.teacher.rating_count)}</div></div></div>
          <button class="icon-btn" data-remove="${f.teacher.id}" title="Remove">${icon('x')}</button></div>
        <div class="small muted mt-2">${f.skills.map(s => esc(s.title)).join(' · ') || 'No active skills'}</div>
        <div class="row between mt-3" style="padding-top:12px;border-top:1px solid var(--line)">
          <div class="tiny muted">${f.next_slot ? 'Next slot ' + fmtDateTime(f.next_slot) : 'No open slot'}</div>
          <a class="btn btn-sm btn-soft" href="#/profile/${f.teacher.id}">View</a>
        </div>
      </div>`).join('')}</div>`
      : `<div class="card"><div class="card-body">${emptyState('heart', 'No favourites yet',
          'Tap the heart on a teacher profile or skill page to keep them one click away.',
          `<a class="btn btn-sm" href="#/search">Browse skills</a>`)}</div></div>`}`;

  return {
    html,
    mount(root) {
      root.querySelectorAll('[data-remove]').forEach(btn => {
        btn.onclick = async () => {
          try { await API.del(`/api/favorites/${btn.dataset.remove}`); toast('Removed from favourites.'); rerender(); }
          catch (e) { toast(e.message, 'err'); }
        };
      });
    }
  };
}

/* =====================================================================
   Profile (own + public)
   ===================================================================== */
async function ProfilePage(params) {
  const targetId = params.id === 'me' ? (App.user && App.user.id) : params.id;
  if (!targetId) { const me = await API.get('/api/me'); App.user = me.user; return go('/profile/me'); }
  const [{ profile }, meRes] = await Promise.all([API.get(`/api/users/${targetId}`), API.get('/api/me')]);
  const me = meRes.user;
  App.user = me;
  const isMe = profile.user.id === me.id;

  const html = `
    <div class="breadcrumbs"><a href="#/search">Students</a> ${icon('chevron')} <span>${esc(profile.user.name)}</span></div>
    <div class="profile-hero mb-3">
      ${avatarHTML(profile.user, 'xl')}
      <div class="info">
        <div class="row between wrap" style="gap:12px">
          <div>
            <h1>${esc(profile.user.name)}</h1>
            <div class="muted small mt-1">${esc(profile.user.faculty || 'Student')} · ${esc(profile.user.year || '')} ·
              joined ${esc(profile.joined)}</div>
          </div>
          <div class="row" style="gap:8px">
            ${isMe ? `<a class="btn btn-ghost btn-sm" href="#/settings">${icon('settings')} Edit profile</a>`
              : `<button class="btn ${profile.is_favorite ? 'btn-soft' : ''} btn-sm" id="fav-btn">
                   ${icon('heart')} ${profile.is_favorite ? 'Saved' : 'Favourite'}</button>
                 <a class="btn btn-ghost btn-sm" href="#/report?user=${profile.user.id}">${icon('flag')} Report</a>`}
          </div>
        </div>
        <p class="small mt-2" style="max-width:560px;line-height:1.6">${esc(profile.bio || 'No bio yet.')}</p>
        <div class="row wrap mt-3" style="gap:18px">
          <span class="small">${starsHTML(profile.user.reputation, profile.user.rating_count)}</span>
          <span class="small muted">${icon('checkCircle')} ${profile.completed_sessions} sessions taught</span>
          <span class="small muted">${icon('book')} ${profile.skills.length} skills offered</span>
        </div>
        ${profile.badges.length ? `<div class="badge-strip">${profile.badges.map(b =>
          `<span class="badge-pill">${icon('award')} ${esc(b.name)}</span>`).join('')}</div>` : ''}
      </div>
    </div>

    <div class="grid" style="grid-template-columns:1.5fr 1fr;gap:18px" id="profile-grid">
      <div class="col" style="gap:16px">
        <div class="card">
          <div class="card-head"><h3>Skills offered</h3><span class="badge">${profile.skills.length}</span></div>
          <div class="card-body">
            ${profile.skills.length ? `<div class="col" style="gap:10px">${profile.skills.map(s => `
              <div class="row between" style="padding:12px;border:1px solid var(--line);border-radius:12px">
                <div style="min-width:0">
                  <div class="row" style="gap:8px"><span class="small strong">${esc(s.title)}</span>
                    <span class="badge">${esc(s.category)}</span><span class="badge">${esc(s.level)}</span></div>
                  <div class="tiny muted mt-1" style="max-width:440px">${esc(s.description || '')}</div>
                  <div class="tiny muted mt-1">${s.next_slot ? 'Next slot: ' + fmtDateTime(s.next_slot) : 'No open slot yet'}</div>
                </div>
                <div class="row" style="gap:8px"><span class="price-tag">${s.credit_cost} cr</span>
                  ${isMe ? `<a class="btn btn-sm btn-ghost" href="#/my-skills">Manage</a>`
                          : `<a class="btn btn-sm" href="#/skills/${s.id}">Book</a>`}</div>
              </div>`).join('')}</div>`
              : `<p class="small muted">${isMe ? 'You have not added a skill yet.' : 'This student does not teach yet.'}
                 ${isMe ? '<a href="#/my-skills">Add one</a>' : ''}</p>`}
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Reviews (${profile.reviews.length})</h3>
            ${profile.user.rating_count ? starsHTML(profile.user.reputation, profile.user.rating_count) : ''}</div>
          <div class="card-body">
            ${profile.reviews.length ? profile.reviews.map(r => `
              <div class="row" style="gap:12px;align-items:flex-start;margin-bottom:14px">
                ${avatarHTML({ initials: r.initials, color: r.color, name: r.author }, 'sm')}
                <div style="min-width:0">
                  <div class="row" style="gap:8px"><span class="small strong">${esc(r.author)}</span>
                    <span class="tiny muted">${timeAgo(r.created_at)}</span></div>
                  <div class="stars" style="margin:2px 0 4px">${Array.from({ length: 5 }).map((_, i) => icon('star', i < r.stars ? '' : 'off')).join('')}</div>
                  <div class="small" style="color:var(--ink-2);line-height:1.55">${esc(r.review || 'No written review.')}</div>
                </div>
              </div>`).join('')
              : `<p class="small muted">No reviews yet.</p>`}
          </div>
        </div>
      </div>

      <div class="col" style="gap:16px">
        <div class="card">
          <div class="card-head"><h3>Trust &amp; reputation</h3></div>
          <div class="card-body col" style="gap:12px">
            <div class="row between"><span class="small muted">Average rating</span>
              <span class="strong">${profile.user.rating_count ? profile.user.reputation.toFixed(2) : '—'}</span></div>
            <div class="row between"><span class="small muted">Ratings received</span>
              <span class="strong">${profile.user.rating_count}</span></div>
            <div class="row between"><span class="small muted">Sessions taught</span>
              <span class="strong">${profile.completed_sessions}</span></div>
            <div class="row between"><span class="small muted">Email</span>
              <span class="small">${profile.user.email ? esc(profile.user.email) : 'hidden'}</span></div>
            ${(profile.user.rating_count > 0 && profile.user.reputation < 2.5) ? `
              <div class="badge badge-danger">${icon('alert')} Flagged for admin review</div>` : ''}
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Badges</h3></div>
          <div class="card-body">
            ${profile.badges.length ? `<div class="badge-strip">${profile.badges.map(b =>
              `<span class="badge-pill">${icon('award')} ${esc(b.name)}</span>`).join('')}</div>`
              : `<p class="small muted">Badges are awarded after 1, 5 and 10 completed teaching sessions.</p>`}
          </div>
        </div>
      </div>
    </div>`;

  return {
    html,
    mount(root) {
      const grid = root.querySelector('#profile-grid');
      if (grid && window.innerWidth < 900) grid.style.gridTemplateColumns = '1fr';
      root.querySelector('#fav-btn')?.addEventListener('click', async () => {
        try {
          if (profile.is_favorite) await API.del(`/api/favorites/${profile.user.id}`);
          else await API.post(`/api/favorites/${profile.user.id}`);
          toast(profile.is_favorite ? 'Removed from favourites.' : 'Saved to favourites.');
          rerender();
        } catch (e) { toast(e.message, 'err'); }
      });
    }
  };
}

/* =====================================================================
   Settings
   ===================================================================== */
async function SettingsPage() {
  const { user } = await API.get('/api/me');
  App.user = user;
  const html = `
    ${pageHead('Account settings', 'Your profile, password and notification preferences.')}
    <div class="grid" style="grid-template-columns:1.4fr 1fr;gap:18px" id="settings-grid">
      <div class="col" style="gap:16px">
        <div class="card">
          <div class="card-head"><h3>Profile</h3><span class="badge badge-brand">visible to students</span></div>
          <div class="card-body">
            <form id="profile-form" class="col" style="gap:14px">
              <div class="grid g2" style="gap:12px">
                <div class="field"><label for="full_name">Full name</label>
                  <input class="input" id="full_name" value="${esc(user.name)}" /></div>
                <div class="field"><label for="faculty">Faculty</label>
                  <input class="input" id="faculty" value="${esc(user.faculty)}" placeholder="Computer Science" /></div>
              </div>
              <div class="field"><label for="year">Year</label>
                <input class="input" id="year" value="${esc(user.year)}" placeholder="Year 3" /></div>
              <div class="field"><label for="bio">Bio</label>
                <textarea class="textarea" id="bio" maxlength="400" placeholder="Tell other students what you teach and how you teach it.">${esc(user.bio)}</textarea></div>
              <button class="btn" type="submit">${icon('check')} Save profile</button>
            </form>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Change password</h3></div>
          <div class="card-body">
            <form id="password-form" class="col" style="gap:14px">
              <div class="field"><label for="current_password">Current password</label>
                <input class="input" id="current_password" type="password" autocomplete="current-password" /></div>
              <div class="field"><label for="new_password">New password</label>
                <input class="input" id="new_password" type="password" autocomplete="new-password" />
                <div class="hint">At least 8 characters with letters and numbers.</div></div>
              <button class="btn" type="submit">${icon('lock')} Update password</button>
            </form>
          </div>
        </div>
      </div>

      <div class="col" style="gap:16px">
        <div class="card">
          <div class="card-head"><h3>Notifications</h3></div>
          <div class="card-body col" style="gap:14px">
            <div class="row between"><div><div class="small strong">Email notifications</div>
              <div class="tiny muted">Session requests, confirmations and reminders by email.</div></div>
              <label class="switch"><input type="checkbox" id="email-toggle" ${user.email_notifications ? 'checked' : ''} /><span></span></label></div>
            <div class="row between"><div><div class="small strong">In-app notifications</div>
              <div class="tiny muted">Always on — this is how session events reach you.</div></div>
              <label class="switch"><input type="checkbox" checked disabled /><span></span></label></div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Account</h3></div>
          <div class="card-body col" style="gap:12px">
            <div class="row between"><span class="small muted">Email</span><span class="small">${esc(user.email)}</span></div>
            <div class="row between"><span class="small muted">Status</span>${statusPill(user.status)}</div>
            <div class="row between"><span class="small muted">Role</span><span class="small">${esc(user.role)}</span></div>
            <div class="row between"><span class="small muted">Member since</span><span class="small">${esc((user.created_at || '').slice(0, 10))}</span></div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3 style="color:var(--danger)">Danger zone</h3></div>
          <div class="card-body">
            <p class="small muted mb-2">Deleting your account removes your profile, skills and history. You must have no
              pending or booked sessions.</p>
            <button class="btn btn-danger-soft btn-block" id="delete-account">${icon('trash')} Delete my account</button>
          </div>
        </div>
      </div>
    </div>`;

  return {
    html,
    mount(root) {
      const grid = root.querySelector('#settings-grid');
      if (grid && window.innerWidth < 900) grid.style.gridTemplateColumns = '1fr';

      root.querySelector('#profile-form').onsubmit = async (e) => {
        e.preventDefault();
        const btn = e.target.querySelector('button');
        busy(btn, true, 'Saving');
        try {
          await API.patch('/api/me/profile', {
            full_name: root.querySelector('#full_name').value.trim(),
            faculty: root.querySelector('#faculty').value.trim(),
            year: root.querySelector('#year').value.trim(),
            bio: root.querySelector('#bio').value.trim()
          });
          toast('Profile saved.'); await App.refreshUser(); rerender();
        } catch (err) { toast(err.message, 'err'); } finally { busy(btn, false); }
      };

      root.querySelector('#password-form').onsubmit = async (e) => {
        e.preventDefault();
        const btn = e.target.querySelector('button');
        busy(btn, true, 'Updating');
        try {
          const r = await API.post('/api/me/password', {
            current_password: root.querySelector('#current_password').value,
            new_password: root.querySelector('#new_password').value
          });
          toast(r.message);
          e.target.reset();
        } catch (err) { toast(err.message, 'err'); } finally { busy(btn, false); }
      };

      root.querySelector('#email-toggle').onchange = async (e) => {
        try {
          await API.patch('/api/me/settings', { email_notifications: e.target.checked });
          toast(`Email notifications ${e.target.checked ? 'on' : 'off'}.`);
        } catch (err) { toast(err.message, 'err'); }
      };

      root.querySelector('#delete-account').onclick = async () => {
        const ok = await confirmDialog({
          title: 'Delete your account?', message: 'This cannot be undone. Your profile, skills and ratings will be removed.',
          confirmText: 'Delete account', danger: true
        });
        if (!ok) return;
        try { await API.del('/api/me'); App.user = null; toast('Your account was deleted.'); go('/'); }
        catch (e) { toast(e.message, 'err'); }
      };
    }
  };
}

/* =====================================================================
   Report form
   ===================================================================== */
async function ReportPage(params, query) {
  const [{ sessions }, meRes] = await Promise.all([API.get('/api/sessions'), API.get('/api/me')]);
  App.user = meRes.user;
  const preUser = query.user || '';
  const preSession = query.session || '';
  const people = {};
  sessions.forEach(s => { people[s.learner.id] = s.learner; people[s.teacher.id] = s.teacher; });
  delete people[App.user.id];

  const html = `
    ${pageHead('Report a problem', 'Reports go to the admin team. You will be notified of the outcome.')}
    <div class="grid" style="grid-template-columns:1.3fr 1fr;gap:18px" id="report-grid">
      <div class="card">
        <div class="card-head"><h3>What happened?</h3></div>
        <div class="card-body">
          <form id="report-form" class="col" style="gap:14px">
            <div class="field"><label for="target_type">Report against</label>
              <select class="select" id="target_type">
                <option value="user" ${preSession ? '' : 'selected'}>A student</option>
                <option value="session" ${preSession ? 'selected' : ''}>A session</option>
              </select></div>
            <div class="field" id="user-field">
              <label for="target_user_id">Student</label>
              <select class="select" id="target_user_id">
                ${Object.values(people).map(u => `<option value="${u.id}" ${String(preUser) === String(u.id) ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}
              </select></div>
            <div class="field hide" id="session-field">
              <label for="session_id">Session</label>
              <select class="select" id="session_id">
                ${sessions.map(s => `<option value="${s.id}" ${String(preSession) === String(s.id) ? 'selected' : ''}>
                  ${esc(s.skill_title)} · ${fmtDate(s.starts_at)} · ${esc(s.role === 'teacher' ? s.learner.name : s.teacher.name)}</option>`).join('')}
              </select></div>
            <div class="field"><label for="reason">Reason</label>
              <select class="select" id="reason">
                <option>Teacher did not attend</option>
                <option>Rude or unprofessional behaviour</option>
                <option>Session did not match the description</option>
                <option>Late cancellation</option>
                <option>Spam or fake account</option>
                <option>Other</option>
              </select></div>
            <div class="field"><label for="details">Details</label>
              <textarea class="textarea" id="details" maxlength="600" placeholder="What happened? Include times and anything the admin should check."></textarea></div>
            <div id="report-error" class="error-text hide"></div>
            <button class="btn" type="submit">${icon('flag')} Submit report</button>
          </form>
        </div>
      </div>
      <div class="card" style="height:fit-content">
        <div class="card-head"><h3>Before you report</h3></div>
        <div class="card-body col" style="gap:12px">
          <div class="row" style="gap:10px;align-items:flex-start"><span class="tx-ico neutral">${icon('info')}</span>
            <span class="small">If a teacher did not attend, use <b>“Teacher did not attend”</b> on the session page —
              your credits are refunded immediately without waiting for the admin.</span></div>
          <div class="row" style="gap:10px;align-items:flex-start"><span class="tx-ico neutral">${icon('clock')}</span>
            <span class="small">No-shows must be reported within 24 hours of the session start.</span></div>
          <div class="row" style="gap:10px;align-items:flex-start"><span class="tx-ico neutral">${icon('shield')}</span>
            <span class="small">The admin can adjust credits when resolving a dispute; every adjustment is logged.</span></div>
        </div>
      </div>
    </div>`;

  return {
    html,
    mount(root) {
      const grid = root.querySelector('#report-grid');
      if (grid && window.innerWidth < 900) grid.style.gridTemplateColumns = '1fr';
      const typeSel = root.querySelector('#target_type');
      const sync = () => {
        const isSession = typeSel.value === 'session';
        root.querySelector('#session-field').classList.toggle('hide', !isSession);
        root.querySelector('#user-field').classList.toggle('hide', isSession);
      };
      typeSel.onchange = sync; sync();

      root.querySelector('#report-form').onsubmit = async (e) => {
        e.preventDefault();
        const err = root.querySelector('#report-error');
        const btn = e.target.querySelector('button');
        busy(btn, true, 'Sending');
        try {
          const res = await API.post('/api/reports', {
            target_type: typeSel.value,
            target_user_id: typeSel.value === 'user' ? Number(root.querySelector('#target_user_id').value) : null,
            session_id: typeSel.value === 'session' ? Number(root.querySelector('#session_id').value) : null,
            reason: root.querySelector('#reason').value,
            details: root.querySelector('#details').value.trim()
          });
          toast(res.message);
          go('/notifications');
        } catch (e2) {
          err.textContent = e2.message; err.classList.remove('hide');
        } finally { busy(btn, false); }
      };
    }
  };
}
