'use strict';

/* ================================================================== admin overview */
async function AdminOverviewView({ root }) {
  const o = await api('GET', '/api/admin/overview');
  const st = o.sessions || {};
  const statuses = ['requested', 'accepted', 'completed', 'declined', 'cancelled', 'expired', 'no_show'];
  const maxCount = Math.max(1, ...statuses.map(s => st[s] || 0));

  root.innerHTML =
    '<div class="page-head"><div><h2>Admin overview</h2><p>Everything happening on Swapify right now.</p></div>' +
      '<div class="actions"><a class="btn btn-ghost" href="#/app/admin/analytics">' + icon('chart', 16) + 'Analytics & export</a><a class="btn btn-primary" href="#/app/admin/verify">' + icon('shield', 16) + 'Verification queue</a></div></div>' +

    '<div class="grid g4 mb-16">' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#eef2ff;color:#4338ca">' + icon('users', 17) + '</span>Students</div><div class="s-val">' + o.users.total + '</div><div class="s-sub">' + o.users.active + ' active · ' + o.users.suspended + ' suspended</div></div>' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#fff7e6;color:#d97706">' + icon('shield', 17) + '</span>Pending approval</div><div class="s-val">' + o.users.pending + '</div><div class="s-sub">' + (o.users.pending ? '<a href="#/app/admin/verify">Review the queue →</a>' : 'Queue is empty') + '</div></div>' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#fdecee;color:#be123c">' + icon('flag', 17) + '</span>Open reports</div><div class="s-val">' + o.open_reports + '</div><div class="s-sub">' + o.appeals + ' open appeal' + (o.appeals === 1 ? '' : 's') + '</div></div>' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#e7f9f2;color:#047857">' + icon('wallet', 17) + '</span>Credits in circulation</div><div class="s-val">' + o.credits_in_circulation + '</div><div class="s-sub">welcome + transfers + refunds + adjustments</div></div>' +
    '</div>' +

    '<div class="grid g-2-1">' +
      '<div class="stack">' +
        '<div class="card"><div class="card-head"><h3 class="card-title">Sessions by status</h3><span class="right small muted">' + Object.values(st).reduce((a, b) => a + b, 0) + ' total</span></div>' +
          '<div class="stack" style="gap:10px">' + statuses.map(k =>
            '<div class="bar-row"><span class="small" style="width:82px">' + pill(k) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + Math.round(((st[k] || 0) / maxCount) * 100) + '%"></div></div><b class="num small" style="width:28px;text-align:right">' + (st[k] || 0) + '</b></div>').join('') + '</div>' +
        '</div>' +
        '<div class="card pad-0"><div class="card-head" style="padding:20px 20px 0"><h3 class="card-title">Recent admin activity</h3><a class="right small" href="#/app/admin/audit">Full audit log →</a></div>' +
          '<div class="table-wrap"><table class="table"><thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Detail</th></tr></thead><tbody>' +
          (o.recent_audit.length ? o.recent_audit.map(a =>
            '<tr><td class="small muted nowrap">' + esc(timeAgo(a.created_at)) + '</td><td class="small">' + esc(a.actor_name || 'system') + '</td><td><code>' + esc(a.action) + '</code></td><td class="small">' + esc(a.detail || '') + '</td></tr>').join('')
            : '<tr><td colspan="4" class="muted small">No admin actions recorded yet.</td></tr>') +
          '</tbody></table></div>' +
        '</div>' +
      '</div>' +

      '<div class="stack">' +
        '<div class="card"><div class="card-head"><h3 class="card-title">Quick actions</h3></div>' +
          '<div class="stack" style="gap:8px">' +
            '<a class="btn btn-soft btn-block" style="justify-content:space-between" href="#/app/admin/verify">' + icon('shield', 16) + 'Verify new accounts <span class="side-count' + (o.pending_verification ? ' hot' : '') + '">' + o.pending_verification + '</span></a>' +
            '<a class="btn btn-ghost btn-block" style="justify-content:space-between" href="#/app/admin/reports">' + icon('flag', 16) + 'Review reports <span class="side-count' + (o.open_reports ? ' hot' : '') + '">' + o.open_reports + '</span></a>' +
            '<a class="btn btn-ghost btn-block" style="justify-content:space-between" href="#/app/admin/appeals">' + icon('scales', 16) + 'Decide appeals <span class="side-count' + (o.appeals ? ' hot' : '') + '">' + o.appeals + '</span></a>' +
            '<a class="btn btn-ghost btn-block" style="justify-content:flex-start" href="#/app/admin/users">' + icon('users', 16) + 'Manage users & credits</a>' +
            '<a class="btn btn-ghost btn-block" style="justify-content:flex-start" href="#/app/admin/policy">' + icon('wallet', 16) + 'Credit policy</a>' +
            '<a class="btn btn-ghost btn-block" style="justify-content:flex-start" href="#/app/admin/categories">' + icon('list', 16) + 'Skill categories</a>' +
          '</div>' +
        '</div>' +
        '<div class="card"><div class="card-head"><h3 class="card-title">Admin duties</h3></div>' +
          '<div class="stack" style="gap:10px" class="small">' +
            '<div class="small">' + icon('check', 14) + ' Approve or reject new accounts after e-mail verification.</div>' +
            '<div class="small">' + icon('check', 14) + ' Resolve reports; you can suspend the reported user in the same step.</div>' +
            '<div class="small">' + icon('check', 14) + ' Decide appeals (one appeal per suspended or rejected user).</div>' +
            '<div class="small">' + icon('check', 14) + ' Keep categories tidy — deactivated categories hide their skills from search.</div>' +
            '<div class="small">' + icon('check', 14) + ' Publish a new credit policy when prices or starting credits must change.</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
}

/* ================================================================== verification */
async function AdminVerifyView({ root }) {
  const data = await api('GET', '/api/admin/verification');
  root.innerHTML =
    '<div class="page-head"><div><h2>Verification queue</h2><p>Students who verified their university e-mail and are waiting for approval.</p></div><span class="tag amber" style="padding:8px 12px">' + data.queue.length + ' waiting</span></div>' +
    '<div class="grid g-2-1">' +
      '<div class="stack">' +
        (data.queue.length ? data.queue.map(u =>
          '<div class="card"><div class="row wrap" style="gap:12px;align-items:flex-start">' + avatar(u, 'lg') +
            '<div style="flex:1;min-width:200px"><div class="row wrap" style="gap:8px"><h3 style="font-size:1.08rem">' + esc(u.name) + '</h3>' + pill(u.status) + '</div>' +
              (u.status === 'expired' ? '<div class="small" style="color:#be123c;margin-top:4px">Request expired after 7 days without a decision. The student can send it again.</div>' : '') +
              '<div class="small muted">' + esc(u.email) + ' · ' + esc(u.faculty || 'Faculty not set') + ' · Year ' + u.year + '</div>' +
              (u.bio ? '<p class="small" style="margin:8px 0 0;color:#334155">“' + esc(u.bio) + '”</p>' : '') +
              '<div class="tiny muted mt-8">E-mail verified ' + esc(timeAgo(u.verified_at)) + ' · registered ' + esc(timeAgo(u.created_at)) + '</div></div>' +
            '<div class="row"><button class="btn btn-success btn-sm" data-approve="' + u.id + '" data-name="' + esc(u.name) + '" type="button">' + icon('check', 15) + 'Approve</button>' +
            '<button class="btn btn-danger-soft btn-sm" data-reject="' + u.id + '" data-name="' + esc(u.name) + '" type="button">' + icon('x', 15) + 'Reject</button></div>' +
          '</div></div>').join('')
          : '<div class="card">' + emptyBox('shield', 'Queue is empty', 'Every account that verified its e-mail has been reviewed. New registrations will show up here.', '<a class="btn btn-ghost" href="#/app/admin">Back to overview</a>') + '</div>') +
      '</div>' +
      '<div class="card pad-0"><div class="card-head" style="padding:20px 20px 0"><h3 class="card-title">Recent decisions</h3></div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Student</th><th>Decision</th><th>When</th></tr></thead><tbody>' +
        (data.recent.length ? data.recent.map(u =>
          '<tr><td><b class="small">' + esc(u.name) + '</b><div class="tiny muted">' + esc(u.email) + '</div>' + (u.status === 'rejected' && u.reject_reason ? '<div class="tiny" style="color:#be123c">' + esc(u.reject_reason) + '</div>' : '') + '</td><td>' + pill(u.status) + '</td><td class="small muted nowrap">' + esc(timeAgo(u.approved_at || u.verified_at)) + '</td></tr>').join('')
          : '<tr><td colspan="3" class="muted small">No decisions yet.</td></tr>') +
        '</tbody></table></div>' +
        '<div style="padding:0 20px 20px"><div class="alert alert-info">' + icon('info', 17) + '<div>Approved students can search, book and list skills right away. Rejected students can submit one appeal; they see the reason you pick.</div></div></div>' +
      '</div>' +
    '</div>';

  on(root, 'click', '[data-approve]', async (e, btn) => {
    const ok = await confirmDialog('Approve ' + btn.dataset.name + '?', 'They will become an active student and can start booking and offering skills.', 'Approve');
    if (!ok) return;
    await withBusy(btn, async () => {
      try {
        await api('POST', '/api/admin/verification/' + btn.dataset.approve + '/approve', {});
        toast(btn.dataset.name + ' approved.', 'ok');
        render();
      } catch (err) { toast(err.message, 'err'); }
    });
  });

  on(root, 'click', '[data-reject]', (e, btn) => {
    const m = openModal({
      title: 'Reject ' + btn.dataset.name,
      sub: 'Pick one of the standard reasons. The student will see it and may appeal once.',
      body: '<form id="rejForm" class="form-grid" novalidate>' +
        '<div class="field"><label>Reason</label><select class="select" name="code">' + data.reason_codes.map(c => '<option>' + esc(c) + '</option>').join('') + '</select></div>' +
        '<div class="field"><label>Note <span class="muted">(optional)</span></label><textarea class="textarea" name="note" maxlength="300" placeholder="Extra detail shown to the student after the reason."></textarea></div>' +
        '</form>',
      footer: '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn btn-danger" data-ok type="button">Reject account</button>'
    });
    qs('[data-cancel]', m.el).addEventListener('click', m.close);
    qs('[data-ok]', m.el).addEventListener('click', async (ev) => {
      await withBusy(ev.currentTarget, async () => {
        try {
          const v = formValues(qs('#rejForm', m.el));
          await api('POST', '/api/admin/verification/' + btn.dataset.reject + '/reject', { code: v.code, note: v.note });
          m.close();
          toast(btn.dataset.name + ' was rejected.', 'ok');
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
  });
}

/* ================================================================== users */
async function AdminUsersView({ root, query }) {
  const q = (query.q || '').trim();
  const data = await api('GET', '/api/admin/users' + (q ? '?q=' + encodeURIComponent(q) : ''));
  const users = data.users;

  root.innerHTML =
    '<div class="page-head"><div><h2>User management</h2><p>Search students, adjust their credits, suspend or reactivate accounts.</p></div></div>' +
    '<form class="card mb-16" id="userSearch" style="padding:14px 16px"><div class="row wrap" style="gap:10px;align-items:flex-end">' +
      '<div class="field" style="flex:1;min-width:220px"><label>Search by name or e-mail</label><input class="input" name="q" value="' + esc(q) + '" placeholder="e.g. Omar or @aiu.edu.eg"></div>' +
      '<button class="btn btn-primary" type="submit">' + icon('search', 16) + 'Search</button>' +
      (q ? '<a class="btn btn-ghost" href="#/app/admin/users">Clear</a>' : '') +
    '</div></form>' +
    '<div class="card pad-0"><div class="card-head" style="padding:20px 20px 0"><h3 class="card-title">' + (q ? 'Results for “' + esc(q) + '”' : 'All students') + '</h3><span class="right small muted">' + users.length + ' shown' + (users.length >= 60 ? ' (first 60)' : '') + '</span></div>' +
      (users.length ? '<div class="table-wrap"><table class="table"><thead><tr><th>Student</th><th>Status</th><th>Faculty / Year</th><th class="num">Balance</th><th class="num">Taught</th><th class="num">Learned</th><th>Rating</th><th></th></tr></thead><tbody>' +
        users.map(u =>
          '<tr><td><div class="row" style="gap:9px">' + avatar(u, 'sm') + '<div><b class="small">' + esc(u.name) + '</b><div class="tiny muted">' + esc(u.email) + '</div></div></div></td>' +
          '<td>' + pill(u.status) + '</td>' +
          '<td class="small">' + esc(u.faculty || '—') + '<div class="tiny muted">Year ' + u.year + '</div></td>' +
          '<td class="num"><b>' + u.balance + '</b></td>' +
          '<td class="num small">' + u.completed_teaching + '</td>' +
          '<td class="num small">' + u.completed_learning + '</td>' +
          '<td>' + repText(u.reputation) + '</td>' +
          '<td class="num"><div class="row" style="justify-content:flex-end;gap:6px">' +
            (u.status === 'suspended'
              ? '<button class="btn btn-success btn-sm" data-reactivate="' + u.id + '" data-name="' + esc(u.name) + '" type="button">' + icon('check', 14) + 'Reactivate</button>'
              : u.status === 'active' ? '<button class="btn btn-danger-soft btn-sm" data-suspend="' + u.id + '" data-name="' + esc(u.name) + '" type="button">' + icon('ban', 14) + 'Suspend</button>' : '') +
            '<button class="btn btn-ghost btn-sm" data-credit="' + u.id + '" data-name="' + esc(u.name) + '" data-balance="' + u.balance + '" type="button">' + icon('wallet', 14) + 'Credits</button>' +
          '</div></td></tr>').join('') +
        '</tbody></table></div>'
        : emptyBox('users', 'No students found', q ? 'Nobody matches “' + q + '”. Try a different name or e-mail.' : 'No student accounts yet.')) +
    '</div>';

  qs('#userSearch', root).addEventListener('submit', (e) => {
    e.preventDefault();
    const v = formValues(e.target).q.trim();
    const href = '#/app/admin/users' + (v ? '?q=' + encodeURIComponent(v) : '');
    if (location.hash === href) render(); else location.hash = href;
  });

  on(root, 'click', '[data-reactivate]', async (e, btn) => {
    const ok = await confirmDialog('Reactivate ' + btn.dataset.name + '?', 'The account becomes active again and the suspension reason is cleared.', 'Reactivate');
    if (!ok) return;
    await withBusy(btn, async () => {
      try {
        await api('POST', '/api/admin/users/' + btn.dataset.reactivate + '/reactivate', {});
        toast(btn.dataset.name + ' is active again.', 'ok');
        render();
      } catch (err) { toast(err.message, 'err'); }
    });
  });

  on(root, 'click', '[data-suspend]', (e, btn) => {
    const m = openModal({
      title: 'Suspend ' + btn.dataset.name,
      sub: 'The student is logged out on all devices and can only submit an appeal.',
      body: '<form id="suspForm" class="form-grid" novalidate>' +
        '<div class="form-error" id="suspErr" style="display:none"></div>' +
        '<div class="field"><label>Reason</label><textarea class="textarea" name="reason" maxlength="200" placeholder="Shown to the student. Be clear and factual."></textarea></div>' +
        '</form>',
      footer: '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn btn-danger" data-ok type="button">Suspend account</button>'
    });
    qs('[data-cancel]', m.el).addEventListener('click', m.close);
    qs('[data-ok]', m.el).addEventListener('click', async (ev) => {
      const errBox = qs('#suspErr', m.el); errBox.style.display = 'none';
      const v = formValues(qs('#suspForm', m.el));
      if ((v.reason || '').trim().length < 3) { errBox.textContent = 'Write a short reason (at least 3 characters).'; errBox.style.display = ''; return; }
      await withBusy(ev.currentTarget, async () => {
        try {
          await api('POST', '/api/admin/users/' + btn.dataset.suspend + '/suspend', { reason: v.reason.trim() });
          m.close();
          toast(btn.dataset.name + ' was suspended.', 'ok');
          render();
        } catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
      });
    });
  });

  on(root, 'click', '[data-credit]', (e, btn) => {
    const m = openModal({
      title: 'Adjust credits — ' + btn.dataset.name,
      sub: 'Current balance: ' + btn.dataset.balance + ' credits. Adjustments are permanent ledger entries and are audited.',
      body: '<form id="adjForm" class="form-grid" novalidate>' +
        '<div class="form-error" id="adjErr" style="display:none"></div>' +
        '<div class="form-row">' +
          '<div class="field"><label>Amount</label><input class="input" type="number" name="delta" min="-50" max="50" step="1" value="1" required><span class="hint">Positive adds credits, negative removes them (−50 to +50).</span></div>' +
          '<div class="field"><label>Quick pick</label><div class="row wrap" style="gap:6px">' + [-5, -1, 1, 5, 10].map(n => '<button type="button" class="btn btn-ghost btn-sm" data-quick="' + n + '">' + (n > 0 ? '+' : '') + n + '</button>').join('') + '</div></div>' +
        '</div>' +
        '<div class="field"><label>Reason</label><textarea class="textarea" name="reason" maxlength="200" placeholder="Why is this adjustment needed? The student sees this."></textarea></div>' +
        '</form>',
      footer: '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn btn-primary" data-ok type="button">Apply adjustment</button>'
    });
    qs('[data-cancel]', m.el).addEventListener('click', m.close);
    qsa('[data-quick]', m.el).forEach(qb => qb.addEventListener('click', () => { qs('input[name=delta]', m.el).value = qb.dataset.quick; }));
    qs('[data-ok]', m.el).addEventListener('click', async (ev) => {
      const errBox = qs('#adjErr', m.el); errBox.style.display = 'none';
      const v = formValues(qs('#adjForm', m.el));
      const delta = Number(v.delta);
      if (!Number.isInteger(delta) || delta === 0) { errBox.textContent = 'Enter a non-zero whole number.'; errBox.style.display = ''; return; }
      if ((v.reason || '').trim().length < 3) { errBox.textContent = 'Write a short reason (at least 3 characters).'; errBox.style.display = ''; return; }
      await withBusy(ev.currentTarget, async () => {
        try {
          const r = await api('POST', '/api/admin/credits/adjust', { user_id: Number(btn.dataset.credit), delta, reason: v.reason.trim() });
          m.close();
          toast('Adjustment applied. New balance: ' + r.balance + ' credits.', 'ok');
          render();
        } catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
      });
    });
  });
}

/* ================================================================== reports */
async function AdminReportsView({ root }) {
  const data = await api('GET', '/api/admin/reports');
  const open = data.reports.filter(r => r.status === 'open');
  const resolved = data.reports.filter(r => r.status !== 'open');

  function reportCard(r) {
    let targetHtml = '';
    const t = r.target;
    if (t && t.type === 'user' && t.user) {
      targetHtml = '<div class="row" style="gap:9px">' + avatar(t.user, 'sm') + '<div><b class="small">' + esc(t.user.name) + '</b> <span class="tiny muted">' + esc(t.user.email) + '</span></div>' + pill(t.user.status) + '<span class="tag plain">reported user</span></div>';
    } else if (t && t.type === 'session') {
      targetHtml = '<div class="small"><span class="tag plain">reported session #' + t.id + '</span> <b>' + esc(t.skill_title) + '</b> · ' + pill(t.status) + ' · ' + esc(fmtDate(t.date) + ' ' + t.start_time) + ' · ' + esc((t.teacher ? t.teacher.name : '?') + ' → ' + (t.learner ? t.learner.name : '?')) + '</div>';
    }
    return '<div class="card">' +
      '<div class="row wrap" style="gap:8px"><span class="tag plain">Report #' + r.id + '</span>' + (r.status === 'open' ? pill('pending') : pill('active')) + '<span class="tag amber">' + esc(r.reason) + '</span><span class="right tiny muted">' + esc(timeAgo(r.created_at)) + ' · ' + esc(fmtDateTime(r.created_at)) + '</span></div>' +
      '<p class="small" style="margin:10px 0 8px;color:#334155">' + esc(r.details || 'No extra details given.') + '</p>' +
      '<div class="row wrap" style="gap:8px"><span class="tiny muted">Reported by</span>' + avatar({ name: r.reporter_name, color: r.reporter_color || '#64748b' }, 'sm') + '<b class="small">' + esc(r.reporter_name) + '</b><span class="tiny muted">' + esc(r.reporter_email) + '</span></div>' +
      '<div class="mt-8">' + targetHtml + '</div>' +
      (r.status === 'open'
        ? '<div class="row wrap mt-12"><button class="btn btn-primary btn-sm" data-resolve="' + r.id + '" type="button">' + icon('check', 15) + 'Resolve report</button></div>'
        : '<div class="alert alert-ok mt-12">' + icon('check', 17) + '<div><b>Decision:</b> ' + esc(r.decision || '') + '<div class="tiny muted">Resolved ' + esc(fmtDateTime(r.resolved_at)) + '</div></div></div>') +
    '</div>';
  }

  root.innerHTML =
    '<div class="page-head"><div><h2>Reports</h2><p>Reports from students about users or sessions. Resolve each one with a written decision.</p></div><span class="tag amber" style="padding:8px 12px">' + open.length + ' open</span></div>' +
    '<div class="tabs"><button class="tab active" data-rtab="open" type="button">Open<span class="n">' + open.length + '</span></button><button class="tab" data-rtab="resolved" type="button">Resolved<span class="n">' + resolved.length + '</span></button></div>' +
    '<div id="openBox" class="stack">' + (open.length ? open.map(reportCard).join('') : '<div class="card">' + emptyBox('flag', 'No open reports', 'When a student reports someone, it will show up here for review.') + '</div>') + '</div>' +
    '<div id="resolvedBox" class="stack" style="display:none">' + (resolved.length ? resolved.map(reportCard).join('') : '<div class="card">' + emptyBox('check', 'Nothing resolved yet', 'Resolved reports stay here as a record.') + '</div>') + '</div>';

  qsa('[data-rtab]', root).forEach(b => b.addEventListener('click', () => {
    qsa('[data-rtab]', root).forEach(x => x.classList.toggle('active', x === b));
    qs('#openBox', root).style.display = b.dataset.rtab === 'open' ? '' : 'none';
    qs('#resolvedBox', root).style.display = b.dataset.rtab === 'resolved' ? '' : 'none';
  }));

  on(root, 'click', '[data-resolve]', (e, btn) => {
    const r = data.reports.find(x => x.id === Number(btn.dataset.resolve));
    if (!r) return;
    const t = r.target;
    let suspendHtml = '';
    let targetUserId = null;
    if (t && t.type === 'user' && t.user) {
      if (t.user.role !== 'admin' && t.user.status === 'active') {
        suspendHtml = '<label class="row" style="gap:9px;cursor:pointer;align-items:flex-start;padding:11px 13px;border:1px solid #f9c9d3;border-radius:11px;background:#fff7f8"><input type="checkbox" name="suspend" style="margin-top:3px"><span><b class="small">Also suspend ' + esc(t.user.name) + '</b><div class="tiny muted">They are logged out and may submit one appeal.</div></span></label>';
        targetUserId = t.user.id;
      } else if (t.user.status === 'suspended') {
        suspendHtml = '<div class="alert alert-info">' + icon('info', 17) + '<div>' + esc(t.user.name) + ' is already suspended.</div></div>';
      }
    } else if (t && t.type === 'session') {
      const people = [t.teacher, t.learner].filter(Boolean);
      suspendHtml = '<div class="field"><label>Suspend a participant <span class="muted">(optional)</span></label><select class="select" name="suspend_id"><option value="">No — just record the decision</option>' + people.map(p => '<option value="' + p.id + '">' + esc(p.name) + (p.status !== 'active' ? ' (' + esc(p.status) + ')' : '') + '</option>').join('') + '</select></div>';
    }
    const m = openModal({
      title: 'Resolve report #' + r.id,
      sub: r.reason + ' · reported by ' + r.reporter_name,
      wide: true,
      body: '<form id="resForm" class="form-grid" novalidate>' +
        '<div class="form-error" id="resErr" style="display:none"></div>' +
        '<div class="field"><label>Decision</label><textarea class="textarea" name="decision" maxlength="300" placeholder="e.g. Confirmed no-show. Learner refunded; teacher warned. No further action for now."></textarea></div>' +
        suspendHtml +
        '<div class="skeleton" style="display:none"></div>' +
        '</form>',
      footer: '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn btn-primary" data-ok type="button">Save decision</button>'
    });
    qs('[data-cancel]', m.el).addEventListener('click', m.close);
    qs('[data-ok]', m.el).addEventListener('click', async (ev) => {
      const errBox = qs('#resErr', m.el); errBox.style.display = 'none';
      const form = qs('#resForm', m.el);
      const v = formValues(form);
      if ((v.decision || '').trim().length < 3) { errBox.textContent = 'Write the decision (at least 3 characters).'; errBox.style.display = ''; return; }
      const body = { decision: v.decision.trim() };
      if (v.suspend && targetUserId) body.suspend_user_id = targetUserId;
      else if (v.suspend_id) body.suspend_user_id = Number(v.suspend_id);
      await withBusy(ev.currentTarget, async () => {
        try {
          const res = await api('POST', '/api/admin/reports/' + r.id + '/resolve', body);
          m.close();
          toast(res.suspended_user_id ? 'Report resolved and the user was suspended.' : 'Report resolved.', 'ok');
          render();
        } catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
      });
    });
  });
}

/* ================================================================== appeals */
async function AdminAppealsView({ root }) {
  const data = await api('GET', '/api/admin/appeals');
  const open = data.appeals.filter(a => a.status === 'open');
  const done = data.appeals.filter(a => a.status !== 'open');

  function card(a) {
    return '<div class="card">' +
      '<div class="row wrap" style="gap:8px"><span class="tag plain">Appeal #' + a.id + '</span>' + (a.status === 'open' ? '<span class="tag amber">Open</span>' : '<span class="tag ' + (a.status === 'accepted' ? 'green' : '') + '">' + esc(statusLabel(a.status)) + '</span>') + '<span class="right tiny muted">' + esc(timeAgo(a.created_at)) + ' · ' + esc(fmtDateTime(a.created_at)) + '</span></div>' +
      '<div class="row mt-12" style="gap:10px">' + avatar({ name: a.user_name, color: a.user_color || '#94a3b8' }) + '<div style="flex:1;min-width:0"><b>' + esc(a.user_name) + '</b> <span class="small muted">' + esc(a.user_email) + '</span><div class="row wrap" style="gap:6px;margin-top:3px">' + pill(a.user_status) + (a.reject_reason ? '<span class="tag">' + esc(a.reject_reason) + '</span>' : '') + '</div></div></div>' +
      '<div class="mt-12" style="padding:12px 14px;background:#f8f9fd;border-radius:11px;font-size:.9rem;color:#334155">“' + esc(a.message) + '”</div>' +
      (a.status === 'open'
        ? '<div class="row wrap mt-12"><button class="btn btn-success btn-sm" data-decide="' + a.id + '" data-accept="1" data-name="' + esc(a.user_name) + '" type="button">' + icon('check', 15) + 'Accept appeal</button><button class="btn btn-danger-soft btn-sm" data-decide="' + a.id + '" data-accept="0" data-name="' + esc(a.user_name) + '" type="button">' + icon('x', 15) + 'Reject appeal</button></div>'
        : '<div class="alert ' + (a.status === 'accepted' ? 'alert-ok' : 'alert-warn') + ' mt-12">' + icon(a.status === 'accepted' ? 'check' : 'info', 17) + '<div><b>' + (a.status === 'accepted' ? 'Appeal accepted — account reactivated.' : 'Appeal rejected.') + '</b>' + (a.decision_note ? ' ' + esc(a.decision_note) : '') + '<div class="tiny muted">Decided ' + esc(fmtDateTime(a.decided_at)) + '</div></div></div>') +
    '</div>';
  }

  root.innerHTML =
    '<div class="page-head"><div><h2>Appeals</h2><p>Each suspended or rejected student can submit one appeal. Accepting reactivates the account.</p></div><span class="tag amber" style="padding:8px 12px">' + open.length + ' open</span></div>' +
    '<div class="card-head"><h3 class="card-title">Open appeals</h3></div>' +
    '<div class="stack">' + (open.length ? open.map(card).join('') : '<div class="card">' + emptyBox('scales', 'No open appeals', 'Appeals from suspended or rejected students appear here.') + '</div>') + '</div>' +
    '<div class="card-head" style="margin-top:22px"><h3 class="card-title">Decided appeals</h3></div>' +
    '<div class="stack">' + (done.length ? done.map(card).join('') : '<div class="card"><p class="small muted" style="margin:0">No decided appeals yet.</p></div>') + '</div>';

  on(root, 'click', '[data-decide]', (e, btn) => {
    const accept = btn.dataset.accept === '1';
    const m = openModal({
      title: (accept ? 'Accept' : 'Reject') + ' appeal of ' + btn.dataset.name,
      sub: accept ? 'The account becomes active again and the reason is cleared.' : 'The account stays ' + 'as it is. The student sees your note when they try to log in.',
      body: '<form id="apForm" class="form-grid"><div class="field"><label>Note <span class="muted">(optional)</span></label><textarea class="textarea" name="note" maxlength="300" placeholder="' + (accept ? 'e.g. Documents checked at the student affairs office.' : 'e.g. The name still does not match student records.') + '"></textarea></div></form>',
      footer: '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn ' + (accept ? 'btn-success' : 'btn-danger') + '" data-ok type="button">' + (accept ? 'Accept and reactivate' : 'Reject appeal') + '</button>'
    });
    qs('[data-cancel]', m.el).addEventListener('click', m.close);
    qs('[data-ok]', m.el).addEventListener('click', async (ev) => {
      await withBusy(ev.currentTarget, async () => {
        try {
          const v = formValues(qs('#apForm', m.el));
          await api('POST', '/api/admin/appeals/' + btn.dataset.decide + '/decide', { accept, note: v.note });
          m.close();
          toast(accept ? 'Appeal accepted. ' + btn.dataset.name + ' can log in again.' : 'Appeal rejected.', 'ok');
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
  });
}

/* ================================================================== categories */
async function AdminCategoriesView({ root }) {
  const data = await api('GET', '/api/admin/categories');
  root.innerHTML =
    '<div class="page-head"><div><h2>Skill categories</h2><p>Categories group the skills in Explore. Deactivating a category hides its skills from search and blocks new listings in it.</p></div></div>' +
    '<div class="grid g-1-2">' +
      '<div class="card"><div class="card-head"><h3 class="card-title">' + icon('plus', 16) + ' Add category</h3></div>' +
        '<form id="catForm" class="form-grid" novalidate><div class="form-error" id="catErr" style="display:none"></div>' +
          '<div class="field"><label>Name</label><input class="input" name="name" maxlength="40" placeholder="e.g. Photography" required><span class="hint">Names are unique (case-insensitive).</span></div>' +
          '<div><button class="btn btn-primary" type="submit">Add category</button></div>' +
        '</form>' +
      '</div>' +
      '<div class="card pad-0"><div class="card-head" style="padding:20px 20px 0"><h3 class="card-title">All categories</h3><span class="right small muted">' + data.categories.length + ' total</span></div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th class="num">Skills</th><th>Status</th><th></th></tr></thead><tbody>' +
        data.categories.map(c =>
          '<tr><td><b>' + esc(c.name) + '</b><div class="tiny muted">Created ' + esc(fmtDateShort(c.created_at.slice(0, 10))) + '</div></td>' +
          '<td class="num">' + c.skills + '</td>' +
          '<td>' + (c.active ? '<span class="pill pill-active">Active</span>' : '<span class="pill pill-suspended">Inactive</span>') + '</td>' +
          '<td class="num"><div class="row" style="justify-content:flex-end;gap:6px">' +
            '<button class="btn btn-ghost btn-sm" data-rename="' + c.id + '" data-name="' + esc(c.name) + '" type="button">' + icon('edit', 14) + 'Rename</button>' +
            '<button class="btn btn-sm ' + (c.active ? 'btn-danger-soft' : 'btn-success') + '" data-toggle="' + c.id + '" data-active="' + (c.active ? '1' : '0') + '" data-name="' + esc(c.name) + '" type="button">' + (c.active ? 'Deactivate' : 'Activate') + '</button>' +
          '</div></td></tr>').join('') +
        '</tbody></table></div>' +
      '</div>' +
    '</div>';

  qs('#catForm', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = qs('#catErr', root); errBox.style.display = 'none';
    const v = formValues(e.target);
    if (v.name.trim().length < 2) { errBox.textContent = 'Name must be at least 2 characters.'; errBox.style.display = ''; return; }
    await withBusy(qs('button[type=submit]', e.target), async () => {
      try {
        await api('POST', '/api/admin/categories', { name: v.name.trim() });
        toast('Category added.', 'ok');
        render();
      } catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
    });
  });

  on(root, 'click', '[data-rename]', (e, btn) => {
    const m = openModal({
      title: 'Rename category',
      body: '<form id="renForm" class="form-grid"><div class="field"><label>New name</label><input class="input" name="name" maxlength="40" value="' + esc(btn.dataset.name) + '"></div></form>',
      footer: '<button class="btn btn-ghost" data-cancel type="button">Cancel</button><button class="btn btn-primary" data-ok type="button">Save</button>'
    });
    qs('[data-cancel]', m.el).addEventListener('click', m.close);
    qs('[data-ok]', m.el).addEventListener('click', async (ev) => {
      await withBusy(ev.currentTarget, async () => {
        try {
          const v = formValues(qs('#renForm', m.el));
          await api('PATCH', '/api/admin/categories/' + btn.dataset.rename, { name: v.name.trim() });
          m.close();
          toast('Category renamed.', 'ok');
          render();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
  });

  on(root, 'click', '[data-toggle]', async (e, btn) => {
    const active = btn.dataset.active === '1';
    if (active) {
      const ok = await confirmDialog('Deactivate “' + btn.dataset.name + '”?', 'Skills in this category will no longer appear in Explore or Matches, and teachers cannot add new skills to it until it is activated again. Existing sessions are not affected.', 'Deactivate', true);
      if (!ok) return;
    }
    await withBusy(btn, async () => {
      try {
        await api('PATCH', '/api/admin/categories/' + btn.dataset.toggle, { active: !active });
        toast(active ? 'Category deactivated.' : 'Category activated.', 'ok');
        render();
      } catch (err) { toast(err.message, 'err'); }
    });
  });
}

/* ================================================================== credit policy */
async function AdminPolicyView({ root }) {
  const data = await api('GET', '/api/admin/policy');
  const p = data.policy;
  root.innerHTML =
    '<div class="page-head"><div><h2>Credit policy</h2><p>Prices are fixed when a skill is created. Publishing a new version never changes existing skills or sessions.</p></div></div>' +
    '<div class="grid g-1-2">' +
      '<div class="stack">' +
        '<div class="card" style="background:linear-gradient(135deg,#111827,#312e81);color:#fff;border:none">' +
          '<div class="tiny" style="color:#a5b4fc">Current policy</div><h2 style="font-size:1.5rem">Version ' + p.version + '</h2>' +
          '<div class="row" style="gap:26px;margin-top:14px;flex-wrap:wrap">' +
            '<div><div class="tiny" style="color:#a5b4fc">Starting credits</div><b style="font-size:1.5rem">' + p.starting_credits + '</b></div>' +
            '<div><div class="tiny" style="color:#a5b4fc">Min price / hour</div><b style="font-size:1.5rem">' + p.min_price + '</b></div>' +
            '<div><div class="tiny" style="color:#a5b4fc">Max price / hour</div><b style="font-size:1.5rem">' + p.max_price + '</b></div>' +
          '</div>' +
        '</div>' +
        '<div class="card"><div class="card-head"><h3 class="card-title">' + icon('edit', 16) + ' Publish a new version</h3></div>' +
          '<form id="polForm" class="form-grid" novalidate>' +
            '<div class="form-error" id="polErr" style="display:none"></div>' +
            '<div class="form-row-3">' +
              '<div class="field"><label>Starting credits</label><input class="input" type="number" name="starting_credits" min="1" max="20" value="' + p.starting_credits + '"></div>' +
              '<div class="field"><label>Min price</label><input class="input" type="number" name="min_price" min="1" max="5" value="' + p.min_price + '"></div>' +
              '<div class="field"><label>Max price</label><input class="input" type="number" name="max_price" min="1" max="10" value="' + p.max_price + '"></div>' +
            '</div>' +
            '<div class="alert alert-info">' + icon('info', 17) + '<div>New accounts get the new starting credits from now on. New or edited skills must price between Min and Max. Max must be ≥ Min.</div></div>' +
            '<div><button class="btn btn-primary" type="submit">Publish version ' + (p.version + 1) + '</button></div>' +
          '</form>' +
        '</div>' +
      '</div>' +
      '<div class="card pad-0"><div class="card-head" style="padding:20px 20px 0"><h3 class="card-title">Policy history</h3><p class="card-sub">Every published version is kept.</p></div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Version</th><th class="num">Starting</th><th class="num">Min</th><th class="num">Max</th><th>Published by</th><th>When</th></tr></thead><tbody>' +
        data.versions.map(v =>
          '<tr><td><b>v' + v.version + '</b>' + (v.version === p.version ? ' <span class="tag green">current</span>' : '') + '</td><td class="num">' + v.starting_credits + '</td><td class="num">' + v.min_price + '</td><td class="num">' + v.max_price + '</td><td class="small">' + esc(v.author_name || '—') + '</td><td class="small muted">' + esc(fmtDateTime(v.created_at)) + '</td></tr>').join('') +
        '</tbody></table></div>' +
      '</div>' +
    '</div>';

  const form = qs('#polForm', root);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = qs('#polErr', root); errBox.style.display = 'none';
    const v = formValues(form);
    await withBusy(qs('button[type=submit]', form), async () => {
      try {
        const r = await api('POST', '/api/admin/policy', { starting_credits: Number(v.starting_credits), min_price: Number(v.min_price), max_price: Number(v.max_price) });
        toast('Policy v' + r.policy.version + ' published.', 'ok');
        render();
      } catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
    });
  });
}

/* ================================================================== analytics & export */
async function AdminAnalyticsView({ root }) {
  const a = await api('GET', '/api/admin/analytics');
  const st = a.sessions.by_status || {};
  const statuses = ['requested', 'accepted', 'completed', 'declined', 'cancelled', 'expired', 'no_show'];
  const maxSt = Math.max(1, ...statuses.map(k => st[k] || 0));
  const maxCat = Math.max(1, ...a.top_categories.map(c => c.sessions));
  const maxDay = Math.max(1, ...a.signups_last_7_days.map(d => d.signups));
  const typeLabel = { welcome: 'Welcome credits', reserve: 'Reserve', refund: 'Refund', transfer: 'Transfer', adjustment: 'Admin adjustment' };

  root.innerHTML =
    '<div class="page-head"><div><h2>Analytics & reporting</h2><p>Live numbers from the database, plus a private CSV export link for the whole platform.</p></div></div>' +
    '<div class="grid g4 mb-16">' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#eef2ff;color:#4338ca">' + icon('chart', 17) + '</span>Completion rate</div><div class="s-val">' + a.sessions.completion_rate + '%</div><div class="s-sub">completed ÷ decided sessions</div></div>' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#e3f4fd;color:#0369a1">' + icon('calendar', 17) + '</span>Total sessions</div><div class="s-val">' + a.sessions.total + '</div><div class="s-sub">all statuses, all time</div></div>' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#e7f9f2;color:#047857">' + icon('wallet', 17) + '</span>Credits in circulation</div><div class="s-val">' + a.credits_in_circulation + '</div><div class="s-sub">held by all students</div></div>' +
      '<div class="stat"><div class="s-top"><span class="s-ico" style="background:#fff7e6;color:#d97706">' + icon('users', 17) + '</span>Students</div><div class="s-val">' + a.users.total + '</div><div class="s-sub">' + a.users.active + ' active · ' + a.users.pending + ' pending · ' + a.users.suspended + ' suspended</div></div>' +
    '</div>' +

    '<div class="grid g2 mb-16">' +
      '<div class="card"><div class="card-head"><h3 class="card-title">Sessions by status</h3></div>' +
        '<div class="stack" style="gap:10px">' + statuses.map(k =>
          '<div class="bar-row"><span style="width:92px">' + pill(k) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + Math.round(((st[k] || 0) / maxSt) * 100) + '%"></div></div><b class="num small" style="width:28px;text-align:right">' + (st[k] || 0) + '</b></div>').join('') + '</div>' +
      '</div>' +
      '<div class="card"><div class="card-head"><h3 class="card-title">Top categories</h3><span class="right tiny muted">by completed sessions</span></div>' +
        (a.top_categories.length ? '<div class="stack" style="gap:10px">' + a.top_categories.map(c =>
          '<div class="bar-row"><span class="small" style="width:110px;font-weight:600">' + esc(c.category) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + Math.round((c.sessions / maxCat) * 100) + '%"></div></div><b class="num small" style="width:28px;text-align:right">' + c.sessions + '</b></div>').join('') + '</div>'
          : '<p class="small muted" style="margin:0">No completed sessions yet.</p>') +
      '</div>' +
    '</div>' +

    '<div class="grid g2 mb-16">' +
      '<div class="card"><div class="card-head"><h3 class="card-title">Top teachers</h3><span class="right tiny muted">by completed sessions</span></div>' +
        (a.top_teachers.length ? '<div class="table-wrap"><table class="table"><thead><tr><th>Teacher</th><th class="num">Completed</th><th>Rating</th></tr></thead><tbody>' +
          a.top_teachers.map(t => '<tr><td><div class="row" style="gap:9px">' + avatar(t, 'sm') + '<b class="small">' + esc(t.name) + '</b></div></td><td class="num">' + t.completed + '</td><td>' + repText(t.reputation) + '</td></tr>').join('') +
          '</tbody></table></div>' : '<p class="small muted" style="margin:0">No completed sessions yet.</p>') +
      '</div>' +
      '<div class="card"><div class="card-head"><h3 class="card-title">New sign-ups · last 7 days</h3></div>' +
        '<div class="stack" style="gap:10px">' + a.signups_last_7_days.map(d =>
          '<div class="bar-row"><span class="small" style="width:70px">' + esc(fmtDateShort(d.day)) + '</span><div class="bar-track"><div class="bar-fill' + (d.signups ? '' : ' zero') + '" style="width:' + Math.max(4, Math.round((d.signups / maxDay) * 100)) + '%"></div></div><b class="num small" style="width:28px;text-align:right">' + d.signups + '</b></div>').join('') + '</div>' +
      '</div>' +
    '</div>' +

    '<div class="grid g2">' +
      '<div class="card pad-0"><div class="card-head" style="padding:20px 20px 0"><h3 class="card-title">Ledger totals</h3><p class="card-sub">Volume of every credit movement type.</p></div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Type</th><th class="num">Entries</th><th class="num">Volume (credits)</th></tr></thead><tbody>' +
        a.ledger_totals.map(l => '<tr><td><span class="type-chip ' + esc(l.type) + '">' + esc(typeLabel[l.type] || l.type) + '</span></td><td class="num">' + l.n + '</td><td class="num">' + l.volume + '</td></tr>').join('') +
        '</tbody></table></div>' +
      '</div>' +
      '<div class="card"><div class="card-head"><div><h3 class="card-title">' + icon('download', 16) + ' Export platform data (CSV)</h3><p class="card-sub">Private link, valid for 15 minutes. Contains users, sessions, ledger and ratings.</p></div></div>' +
        '<div id="exportBox"><button class="btn btn-primary" id="makeExport" type="button">' + icon('download', 16) + 'Generate CSV export link</button></div>' +
      '</div>' +
    '</div>';

  const box = qs('#exportBox', root);
  qs('#makeExport', box).addEventListener('click', async (e) => {
    await withBusy(e.currentTarget, async () => {
      try {
        const r = await api('POST', '/api/admin/export', {});
        box.innerHTML =
          '<div class="alert alert-ok mb-12">' + icon('check', 17) + '<div><b>Export ready.</b> The link is private and expires ' + esc(fmtDateTime(r.expires_at)) + '.</div></div>' +
          '<div class="slot-item mb-12"><code style="flex:1;overflow-wrap:anywhere">' + esc(r.url) + '</code></div>' +
          '<div class="row wrap"><a class="btn btn-primary" href="' + esc(r.url) + '" target="_blank" rel="noopener">' + icon('download', 16) + 'Download CSV</a>' +
          '<button class="btn btn-ghost" id="makeExport" type="button">' + icon('refresh', 16) + 'Generate another link</button></div>' +
          '<p class="tiny muted mt-12" style="margin-bottom:0">The URL is the only key needed to download — anyone with the link can read the file until it expires, so do not share it.</p>';
        qs('#makeExport', box).addEventListener('click', () => { render(); });
      } catch (err) { toast(err.message, 'err'); }
    });
  });
}

/* ================================================================== audit log */
async function AdminAuditView({ root }) {
  const data = await api('GET', '/api/admin/audit');
  const ACTION_ICON = { 'account.approve': 'check', 'account.reject': 'x', 'user.suspend': 'ban', 'user.reactivate': 'check', 'report.resolve': 'flag', 'appeal.decide': 'scales', 'category.add': 'plus', 'category.update': 'edit', 'policy.publish': 'wallet', 'export.create': 'download', 'credits.adjust': 'wallet' };
  root.innerHTML =
    '<div class="page-head"><div><h2>Audit log</h2><p>Every admin action is recorded permanently with who, what and when.</p></div><span class="tag plain" style="padding:8px 12px">' + data.entries.length + ' entries</span></div>' +
    '<div class="card pad-0"><div class="table-wrap"><table class="table"><thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead><tbody>' +
    (data.entries.length ? data.entries.map(a =>
      '<tr><td class="nowrap small muted">' + esc(fmtDateTime(a.created_at)) + '<div class="tiny">' + esc(timeAgo(a.created_at)) + '</div></td>' +
      '<td class="small"><b>' + esc(a.actor_name || 'system') + '</b></td>' +
      '<td><span class="row" style="gap:7px"><span class="n-ico" style="width:28px;height:28px;border-radius:8px;background:#f1f4fa;display:grid;place-items:center;color:#475569">' + icon(ACTION_ICON[a.action] || 'list', 14) + '</span><code>' + esc(a.action) + '</code></span></td>' +
      '<td><code class="small">' + esc(a.target || '—') + '</code></td>' +
      '<td class="small">' + esc(a.detail || '') + '</td></tr>').join('')
      : '<tr><td colspan="5">' + emptyBox('clock', 'No audit entries yet', 'Admin actions such as approvals, suspensions and policy changes will be listed here.') + '</td></tr>') +
    '</tbody></table></div></div>';
}

/* ================================================================== routes */
view('/app/admin', AdminOverviewView);
view('/app/admin/verify', AdminVerifyView);
view('/app/admin/users', AdminUsersView);
view('/app/admin/reports', AdminReportsView);
view('/app/admin/appeals', AdminAppealsView);
view('/app/admin/categories', AdminCategoriesView);
view('/app/admin/policy', AdminPolicyView);
view('/app/admin/analytics', AdminAnalyticsView);
view('/app/admin/audit', AdminAuditView);
