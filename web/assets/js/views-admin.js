/* Swapify - admin console views (FR13, FR14, FR15, FR21, FR22, FR23) */

function adminHead(title, subtitle, actions = '') {
  return `<div class="admin-hero mb-3">
    <div><div class="tiny" style="letter-spacing:.14em;text-transform:uppercase;color:#93a4d4;font-weight:700">
      Administration</div>
      <h1 class="mt-1">${title}</h1><p>${subtitle}</p></div>
    <div class="row">${actions}</div>
  </div>`;
}

/* =====================================================================
   Dashboard
   ===================================================================== */
async function AdminDashboardPage() {
  const o = await API.get('/api/admin/overview');
  const max = Math.max(1, ...o.activity_series.map(d => Math.max(d.sessions, d.signups)));

  const html = `
    ${adminHead('Platform overview', 'Verification queue, activity and platform health at a glance.', `
      <a class="btn btn-white btn-sm" href="#/admin/accounts">${icon('users')} Verification queue
        ${o.pending ? `<span class="badge badge-warn">${o.pending}</span>` : ''}</a>`)}

    <div class="stat-grid mb-3">
      <div class="stat-card"><div class="k">${icon('users')} Active students</div>
        <div class="v">${o.students}</div><div class="d"><b>+${o.new_users_week}</b> in the last 7 days</div></div>
      <div class="stat-card"><div class="k">${icon('shield')} Awaiting approval</div>
        <div class="v">${o.pending}</div><div class="d">${o.suspended} suspended account${o.suspended === 1 ? '' : 's'}</div></div>
      <div class="stat-card"><div class="k">${icon('calendar')} Sessions</div>
        <div class="v">${o.sessions_total}</div><div class="d">${o.completion_rate}% completed</div></div>
      <div class="stat-card"><div class="k">${icon('star')} Average rating</div>
        <div class="v">${o.avg_rating || '—'}</div><div class="d">${o.credits_exchanged} credits exchanged</div></div>
    </div>

    <div class="grid" style="grid-template-columns:1.5fr 1fr;gap:18px" id="admin-grid">
      <div class="col" style="gap:16px">
        <div class="card">
          <div class="card-head"><h3>Activity last 7 days</h3>
            <div class="legend"><span><span class="sw" style="background:#4f46e5"></span>Sessions</span>
              <span><span class="sw" style="background:#f59e0b"></span>Signups</span></div></div>
          <div class="card-body">
            <div class="bar-chart">
              ${o.activity_series.map(d => `
                <div class="bar-col">
                  <div class="bars">
                    <div class="bar" style="height:${Math.round((d.sessions / max) * 100)}%" data-v="${d.sessions} sessions"></div>
                    <div class="bar alt" style="height:${Math.round((d.signups / max) * 100)}%" data-v="${d.signups} signups"></div>
                  </div>
                  <div class="bl">${esc(d.label)}</div>
                </div>`).join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Recent platform activity</h3><a class="small" href="#/admin/activity">Full log</a></div>
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr><th>Actor</th><th>Action</th><th>Detail</th><th>When</th></tr></thead>
              <tbody>${o.recent_activity.map(a => `<tr>
                <td class="n">${esc(a.actor_name)}</td>
                <td><span class="badge">${esc(a.action.replace(/_/g, ' '))}</span></td>
                <td class="muted">${esc(a.detail)}</td>
                <td class="muted nowrap">${timeAgo(a.created_at)}</td></tr>`).join('')}</tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="col" style="gap:16px">
        <div class="card">
          <div class="card-head"><h3>${icon('alert')} Needs attention</h3></div>
          <div class="card-body col" style="gap:10px">
            <a class="row between" href="#/admin/accounts" style="padding:11px 12px;border:1px solid var(--line);border-radius:11px">
              <span class="small strong">Accounts awaiting approval</span><span class="badge badge-warn">${o.pending}</span></a>
            <a class="row between" href="#/admin/reports" style="padding:11px 12px;border:1px solid var(--line);border-radius:11px">
              <span class="small strong">Open reports</span><span class="badge badge-danger">${o.open_reports}</span></a>
            <div class="row between" style="padding:11px 12px;border:1px solid var(--line);border-radius:11px">
              <span class="small strong">Low reputation teachers</span><span class="badge">${o.flagged.length}</span></div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Flagged users</h3><span class="badge">avg &lt; 2.5 with 5+ ratings</span></div>
          <div class="card-body">
            ${o.flagged.length ? o.flagged.map(u => `
              <div class="row between" style="padding:9px 0;border-bottom:1px solid var(--line)">
                <div><div class="small strong">${esc(u.full_name)}</div>
                  <div class="tiny muted">${esc(u.email)}</div></div>
                <div class="row" style="gap:8px"><span class="badge badge-danger">${u.reputation.toFixed(1)} ★</span>
                  <a class="btn btn-ghost btn-sm" href="#/profile/${u.id}">View</a></div>
              </div>`).join('')
              : `<p class="small muted">No teacher is below the reputation threshold. Good sign.</p>`}
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Shortcuts</h3></div>
          <div class="card-body col" style="gap:8px">
            <a class="nav-item" href="#/admin/settings" style="background:var(--surface-2)">${icon('sliders')} Categories and credit policy</a>
            <a class="nav-item" href="#/admin/summary" style="background:var(--surface-2)">${icon('chart')} Summary report and CSV export</a>
            <a class="nav-item" href="#/admin/activity" style="background:var(--surface-2)">${icon('book')} Activity log</a>
          </div>
        </div>
      </div>
    </div>`;

  return {
    html,
    mount(root) {
      const grid = root.querySelector('#admin-grid');
      if (grid && window.innerWidth < 1000) grid.style.gridTemplateColumns = '1fr';
    }
  };
}

/* =====================================================================
   Accounts: verification queue, suspension
   ===================================================================== */
async function AdminAccountsPage(params, query) {
  const tab = query.tab || 'pending_approval';
  const res = await API.get(`/api/admin/users${tab === 'all' ? '' : `?status=${tab}`}`);
  const users = res.users || [];
  const tabs = [
    ['pending_approval', 'Awaiting approval'],
    ['active', 'Active'],
    ['suspended', 'Suspended'],
    ['rejected', 'Rejected'],
    ['all', 'Everyone']
  ];

  const html = `
    ${adminHead('Accounts', 'Approve new students, suspend abuse and audit every account.')}
    <div class="tabs">
      ${tabs.map(([key, label]) => `<button class="tab ${tab === key ? 'is-active' : ''}" data-tab="${key}">${label}</button>`).join('')}
    </div>
    <div class="card">
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>Student</th><th>Status</th><th>Credits</th><th>Reputation</th><th>Taught</th><th>Joined</th><th></th></tr></thead>
          <tbody>
            ${users.length ? users.map(u => `
              <tr>
                <td><div class="row" style="gap:10px">${avatarHTML(u, 'sm')}
                  <div><div class="n">${esc(u.name)}</div><div class="tiny muted">${esc(u.email)}</div></div></div></td>
                <td>${statusPill(u.status)}</td>
                <td>${u.credits_available} <span class="tiny muted">(+${u.credits_reserved} reserved)</span></td>
                <td>${u.rating_count ? `${u.reputation.toFixed(1)} <span class="tiny muted">(${u.rating_count})</span>` : '<span class="muted">—</span>'}</td>
                <td>${u.taught}</td>
                <td class="muted nowrap">${fmtDate(u.created_at)}</td>
                <td>
                  <div class="row" style="gap:6px;justify-content:flex-end">
                    ${u.status === 'pending_approval'
                      ? `<button class="btn btn-ok btn-sm" data-approve="${u.id}">Approve</button>
                         <button class="btn btn-ghost btn-sm" data-reject="${u.id}">Reject</button>`
                      : ''}
                    ${u.role !== 'admin' && ['active', 'suspended'].includes(u.status)
                      ? `<button class="btn btn-ghost btn-sm" data-suspend="${u.id}" data-state="${u.status}">
                           ${u.status === 'active' ? 'Suspend' : 'Reactivate'}</button>` : ''}
                    <a class="btn btn-ghost btn-sm" href="#/profile/${u.id}">Profile</a>
                  </div>
                </td>
              </tr>`).join('')
              : `<tr><td colspan="7"><div class="empty" style="padding:40px 0">
                  <div class="empty-icon">${icon('users')}</div><h4>Nothing here</h4>
                  <p>No account in this state right now.</p></div></td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;

  return {
    html,
    mount(root) {
      root.querySelectorAll('[data-tab]').forEach(t => t.onclick = () => go(`/admin/accounts?tab=${t.dataset.tab}`));

      root.querySelectorAll('[data-approve]').forEach(btn => {
        btn.onclick = async () => {
          try {
            const r = await API.post(`/api/admin/accounts/${btn.dataset.approve}/review`, { approved: true });
            toast(r.message); rerender();
          } catch (e) { toast(e.message, 'err'); }
        };
      });

      root.querySelectorAll('[data-reject]').forEach(btn => {
        btn.onclick = () => {
          openModal({
            title: 'Reject this account',
            subtitle: 'The student receives your reason by email and cannot sign in.',
            body: `<form id="reject-form" class="col" style="gap:12px">
              <div class="field"><label for="reason">Reason</label>
                <textarea class="textarea" id="reason" placeholder="e.g. The student ID does not match the university register."></textarea></div>
              <div id="reject-error" class="error-text hide"></div></form>`,
            footer: `<button class="btn btn-ghost" data-cancel>Cancel</button>
              <button class="btn btn-danger" data-save>Reject account</button>`,
            onMount(el, close) {
              el.querySelector('[data-cancel]').onclick = close;
              el.querySelector('[data-save]').onclick = async () => {
                const reason = el.querySelector('#reason').value.trim();
                const err = el.querySelector('#reject-error');
                if (reason.length < 3) { err.textContent = 'Add a reason of at least 3 characters.'; err.classList.remove('hide'); return; }
                try {
                  const r = await API.post(`/api/admin/accounts/${btn.dataset.reject}/review`, { approved: false, reason });
                  toast(r.message); close(); rerender();
                } catch (e) { err.textContent = e.message; err.classList.remove('hide'); }
              };
            }
          });
        };
      });

      root.querySelectorAll('[data-suspend]').forEach(btn => {
        btn.onclick = async () => {
          const suspend = btn.dataset.state === 'active';
          const ok = await confirmDialog({
            title: suspend ? 'Suspend this account?' : 'Reactivate this account?',
            message: suspend ? 'The student is signed out immediately and cannot sign in until reactivated.'
                             : 'The student will be able to sign in again.',
            confirmText: suspend ? 'Suspend' : 'Reactivate', danger: suspend
          });
          if (!ok) return;
          try {
            const r = await API.post(`/api/admin/users/${btn.dataset.suspend}/suspend`, { suspended: suspend });
            toast(r.message); rerender();
          } catch (e) { toast(e.message, 'err'); }
        };
      });
    }
  };
}

/* =====================================================================
   Reports / complaints
   ===================================================================== */
async function AdminReportsPage(params, query) {
  const tab = query.tab || 'open';
  const res = await API.get(`/api/admin/reports?status=${tab}`);
  const reports = res.reports || [];
  const counts = res.counts || {};

  const html = `
    ${adminHead('Reports and complaints', 'Review what students flagged, resolve disputes and adjust credits.')}
    <div class="tabs">
      ${[['open', 'Open'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed']].map(([k, l]) =>
        `<button class="tab ${tab === k ? 'is-active' : ''}" data-tab="${k}">${l}
          <span class="count">${counts[k] || 0}</span></button>`).join('')}
    </div>
    ${reports.length ? reports.map(r => `
      <div class="card mb-2">
        <div class="card-body">
          <div class="row between wrap" style="gap:12px">
            <div>
              <div class="row" style="gap:8px"><span class="badge badge-brand">${esc(r.target_type)}</span>
                ${statusPill(r.status)}<span class="tiny muted">${timeAgo(r.created_at)}</span></div>
              <h3 class="mt-2" style="font-size:15px">${esc(r.reason)}</h3>
              <p class="small muted mt-1" style="max-width:640px">${esc(r.details || 'No extra details provided.')}</p>
              <div class="row mt-2" style="gap:16px">
                <span class="tiny muted">Reported by <b>${esc(r.reporter_name)}</b></span>
                <span class="tiny muted">Against <b>${esc(r.target_name || 'unknown')}</b></span>
                ${r.session_id ? `<a class="tiny" href="#/sessions/${r.session_id}">session #${r.session_id}</a>` : ''}
              </div>
              ${r.resolution ? `<div class="demo-box mt-2" style="background:var(--surface-2);color:var(--ink-2)">
                ${icon('info')}<div><b>Resolution:</b> ${esc(r.resolution)}
                ${r.credit_delta ? ` · credit adjustment ${r.credit_delta > 0 ? '+' : ''}${r.credit_delta}` : ''}</div></div>` : ''}
            </div>
            ${r.status === 'open' ? `<div class="row" style="gap:8px">
              <button class="btn btn-sm" data-resolve="${r.id}">Resolve</button>
              <button class="btn btn-ghost btn-sm" data-dismiss="${r.id}">Dismiss</button></div>` : ''}
          </div>
        </div>
      </div>`).join('')
      : `<div class="card"><div class="card-body">${emptyState('flag', 'No reports here', 'When a student reports a user or a session it appears in this queue.')}</div></div>`}`;

  function resolveModal(report, decision) {
    openModal({
      title: decision === 'resolved' ? 'Resolve report' : 'Dismiss report',
      subtitle: `Report #${report.id} · ${report.reason}`,
      body: `<form id="resolve-form" class="col" style="gap:14px">
        <div class="field"><label for="resolution">Resolution note ${decision === 'resolved' ? '(required)' : '(optional)'}</label>
          <textarea class="textarea" id="resolution" placeholder="What did you decide and why?">${decision === 'dismissed' ? 'No policy violation found.' : ''}</textarea></div>
        <div class="field"><label for="credit_delta">Credit adjustment for ${esc(report.target_name || 'the reported student')}</label>
          <input class="input" id="credit_delta" type="number" value="0" />
          <div class="hint">Positive adds credits, negative removes them. Recorded in the wallet history and the activity log.</div></div>
        <div id="resolve-error" class="error-text hide"></div></form>`,
      footer: `<button class="btn btn-ghost" data-cancel>Cancel</button>
        <button class="btn ${decision === 'resolved' ? '' : 'btn-ghost'}" data-save>${decision === 'resolved' ? 'Resolve and notify' : 'Dismiss and notify'}</button>`,
      onMount(el, close) {
        el.querySelector('[data-cancel]').onclick = close;
        el.querySelector('[data-save]').onclick = async () => {
          const err = el.querySelector('#resolve-error');
          const btn = el.querySelector('[data-save]');
          busy(btn, true, 'Saving');
          try {
            const r = await API.post(`/api/admin/reports/${report.id}/resolve`, {
              decision,
              resolution: el.querySelector('#resolution').value.trim(),
              credit_delta: Number(el.querySelector('#credit_delta').value || 0)
            });
            toast(r.message); close(); rerender();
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
      root.querySelectorAll('[data-tab]').forEach(t => t.onclick = () => go(`/admin/reports?tab=${t.dataset.tab}`));
      root.querySelectorAll('[data-resolve]').forEach(b => b.onclick = () => resolveModal(reports.find(r => String(r.id) === b.dataset.resolve), 'resolved'));
      root.querySelectorAll('[data-dismiss]').forEach(b => b.onclick = () => resolveModal(reports.find(r => String(r.id) === b.dataset.dismiss), 'dismissed'));
    }
  };
}

/* =====================================================================
   Activity log
   ===================================================================== */
async function AdminActivityPage() {
  const [all, audit] = await Promise.all([API.get('/api/admin/activity'), API.get('/api/admin/audit')]);
  const html = `
    ${adminHead('Activity log', 'Every login, booking, credit movement and admin decision is recorded.')}
    <div class="grid" style="grid-template-columns:1.6fr 1fr;gap:18px" id="act-grid">
      <div class="card">
        <div class="card-head"><h3>Latest events</h3><span class="badge">${all.activity.length}</span></div>
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead>
            <tbody>${all.activity.map(a => `<tr>
              <td class="muted nowrap">${fmtDateTime(a.created_at)}</td>
              <td class="n">${esc(a.actor_name)}</td>
              <td><span class="badge">${esc(a.action.replace(/_/g, ' '))}</span></td>
              <td class="muted">${esc(a.detail)}</td></tr>`).join('')}</tbody>
          </table>
        </div>
      </div>
      <div class="card" style="height:fit-content">
        <div class="card-head"><h3>Admin audit trail</h3></div>
        <div class="card-body">
          <div class="timeline">
            ${audit.audit.map(a => `<div class="tl-item">
              <div class="tl-dot">${icon('shield')}</div>
              <div class="tl-body"><div class="t">${esc(a.action.replace(/_/g, ' '))}</div>
                <div class="d">${esc(a.detail)} · ${timeAgo(a.created_at)}</div></div></div>`).join('')
              || '<p class="small muted">No admin actions recorded yet.</p>'}
          </div>
        </div>
      </div>
    </div>`;
  return {
    html,
    mount(root) {
      const grid = root.querySelector('#act-grid');
      if (grid && window.innerWidth < 1000) grid.style.gridTemplateColumns = '1fr';
    }
  };
}

/* =====================================================================
   Admin settings: categories + credit policy
   ===================================================================== */
async function AdminSettingsPage() {
  const [cats, policyRes] = await Promise.all([API.get('/api/admin/categories'), API.get('/api/admin/policy')]);
  const policy = policyRes.policy;

  const html = `
    ${adminHead('Platform settings', 'Skill categories and the credit policy every teacher must respect.')}
    <div class="grid" style="grid-template-columns:1.35fr 1fr;gap:18px" id="set-grid">
      <div class="card">
        <div class="card-head"><h3>Skill categories</h3>
          <button class="btn btn-sm" id="add-cat">${icon('plus')} Add category</button></div>
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr><th>Category</th><th>Skills using it</th><th></th></tr></thead>
            <tbody>${cats.categories.map(c => `<tr>
              <td><span class="row" style="gap:9px"><span class="cat-ico" style="width:30px;height:30px;border-radius:9px">${icon(c.icon || 'sparkles')}</span>
                <span class="n">${esc(c.name)}</span></span></td>
              <td>${c.skill_count}</td>
              <td><div class="row" style="gap:6px;justify-content:flex-end">
                <button class="btn btn-ghost btn-sm" data-rename="${c.id}" data-name="${esc(c.name)}">Rename</button>
                <button class="btn btn-ghost btn-sm" data-del-cat="${c.id}" data-name="${esc(c.name)}">Delete</button>
              </div></td></tr>`).join('')}</tbody>
          </table>
        </div>
      </div>

      <div class="col" style="gap:16px">
        <div class="card">
          <div class="card-head"><h3>Credit policy</h3><span class="badge badge-brand">applies to new accounts</span></div>
          <div class="card-body">
            <form id="policy-form" class="col" style="gap:14px">
              <div class="field"><label for="starting_credits">Starting credits for a new student</label>
                <input class="input" id="starting_credits" type="number" min="0" max="50" value="${policy.starting_credits}" /></div>
              <div class="grid g2" style="gap:12px">
                <div class="field"><label for="min_credit_cost">Min. cost per hour</label>
                  <input class="input" id="min_credit_cost" type="number" min="0" value="${policy.min_credit_cost}" /></div>
                <div class="field"><label for="max_credit_cost">Max. cost per hour</label>
                  <input class="input" id="max_credit_cost" type="number" min="0" value="${policy.max_credit_cost}" /></div>
              </div>
              <div class="demo-box">${icon('info')}<div>Changes apply only to <b>new accounts</b> and <b>new sessions</b>.
                Existing balances are untouched and every change is written to the activity log.</div></div>
              <div id="policy-error" class="error-text hide"></div>
              <button class="btn" type="submit">${icon('check')} Save policy</button>
            </form>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>University</h3></div>
          <div class="card-body col" style="gap:10px">
            <div class="row between"><span class="small muted">Allowed email domain</span>
              <span class="small mono">@${esc(policyRes.email_domain)}</span></div>
            <div class="row between"><span class="small muted">Verification code validity</span>
              <span class="small">10 minutes</span></div>
            <div class="row between"><span class="small muted">Request expiry</span><span class="small">48 hours</span></div>
            <div class="row between"><span class="small muted">Cancellation cut-off</span><span class="small">12 hours</span></div>
          </div>
        </div>
      </div>
    </div>`;

  function catModal(cat) {
    const isEdit = !!cat;
    openModal({
      title: isEdit ? 'Rename category' : 'Add category',
      body: `<form id="cat-form" class="col" style="gap:12px">
        <div class="field"><label for="name">Name</label>
          <input class="input" id="name" value="${esc(cat ? cat.name : '')}" placeholder="e.g. Data Science" /></div>
        <div id="cat-error" class="error-text hide"></div></form>`,
      footer: `<button class="btn btn-ghost" data-cancel>Cancel</button><button class="btn" data-save>Save</button>`,
      onMount(el, close) {
        el.querySelector('[data-cancel]').onclick = close;
        el.querySelector('[data-save]').onclick = async () => {
          const err = el.querySelector('#cat-error');
          try {
            if (isEdit) await API.patch(`/api/admin/categories/${cat.id}`, { name: el.querySelector('#name').value.trim() });
            else await API.post('/api/admin/categories', { name: el.querySelector('#name').value.trim() });
            toast('Category saved.'); close(); App.categories = null; rerender();
          } catch (e) { err.textContent = e.message; err.classList.remove('hide'); }
        };
      }
    });
  }

  return {
    html,
    mount(root) {
      const grid = root.querySelector('#set-grid');
      if (grid && window.innerWidth < 1000) grid.style.gridTemplateColumns = '1fr';

      root.querySelector('#add-cat').onclick = () => catModal(null);
      root.querySelectorAll('[data-rename]').forEach(b => b.onclick = () =>
        catModal(cats.categories.find(c => String(c.id) === b.dataset.rename)));
      root.querySelectorAll('[data-del-cat]').forEach(b => {
        b.onclick = async () => {
          const ok = await confirmDialog({
            title: `Delete ${b.dataset.name}?`,
            message: 'A category can only be deleted when no skill uses it.', confirmText: 'Delete', danger: true
          });
          if (!ok) return;
          try { const r = await API.del(`/api/admin/categories/${b.dataset.delCat}`); toast(r.message); App.categories = null; rerender(); }
          catch (e) { toast(e.message, 'err'); }
        };
      });

      root.querySelector('#policy-form').onsubmit = async (e) => {
        e.preventDefault();
        const err = root.querySelector('#policy-error');
        const btn = e.target.querySelector('button');
        busy(btn, true, 'Saving');
        try {
          const r = await API.put('/api/admin/policy', {
            starting_credits: Number(root.querySelector('#starting_credits').value),
            min_credit_cost: Number(root.querySelector('#min_credit_cost').value),
            max_credit_cost: Number(root.querySelector('#max_credit_cost').value)
          });
          toast(r.message); rerender();
        } catch (e2) {
          err.textContent = e2.message; err.classList.remove('hide');
        } finally { busy(btn, false); }
      };
    }
  };
}

/* =====================================================================
   Summary report + CSV export
   ===================================================================== */
async function AdminSummaryPage() {
  const today = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  const from = iso(new Date(today.getTime() - 30 * 86400000));
  const to = iso(today);
  let data = await API.get(`/api/admin/summary?from=${from}&to=${to}`);
  let range = { from, to };

  const render = (summary) => `
    <div class="stat-grid mb-3">
      <div class="stat-card"><div class="k">${icon('users')} Registrations</div><div class="v">${summary.registrations}</div></div>
      <div class="stat-card"><div class="k">${icon('calendar')} Sessions requested</div><div class="v">${summary.sessions}</div></div>
      <div class="stat-card"><div class="k">${icon('checkCircle')} Sessions completed</div><div class="v">${summary.completed}</div></div>
      <div class="stat-card"><div class="k">${icon('wallet')} Credits exchanged</div><div class="v">${summary.credits_exchanged}</div></div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Sessions by category</h3>
        <span class="small muted">${esc(summary.from)} → ${esc(summary.to)}</span></div>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>Category</th><th>Sessions</th><th>Share</th></tr></thead>
          <tbody>${summary.by_category.length ? summary.by_category.map(c => {
            const total = summary.by_category.reduce((s, x) => s + x.sessions, 0) || 1;
            return `<tr><td class="n">${esc(c.category)}</td><td>${c.sessions}</td>
              <td><div style="display:flex;align-items:center;gap:8px">
                <div style="flex:1;max-width:180px;height:7px;background:var(--bg-soft);border-radius:99px;overflow:hidden">
                  <div style="width:${Math.round(c.sessions / total * 100)}%;height:100%;background:var(--brand)"></div></div>
                <span class="tiny muted">${Math.round(c.sessions / total * 100)}%</span></div></td></tr>`;
          }).join('') : '<tr><td colspan="3" class="muted">No sessions in this range.</td></tr>'}</tbody>
        </table>
      </div>
      <div class="card-foot row between">
        <span class="small muted">Average rating in range: <b>${summary.avg_rating || '—'}</b> from ${summary.ratings} ratings</span>
        <button class="btn btn-sm" id="export">${icon('download')} Export CSV</button>
      </div>
    </div>`;

  const html = `
    ${adminHead('Summary report', 'Filter by date range and export the numbers for the pilot review.')}
    <div class="filters-bar">
      <div class="field" style="min-width:170px"><label class="label" for="from">From</label>
        <input class="input" id="from" type="date" value="${from}" /></div>
      <div class="field" style="min-width:170px"><label class="label" for="to">To</label>
        <input class="input" id="to" type="date" value="${to}" /></div>
      <button class="btn" id="run" style="align-self:flex-end">${icon('chart')} Generate</button>
      <div class="spacer"></div>
      <span class="small muted" style="align-self:flex-end">CSV opens in Excel / Google Sheets</span>
    </div>
    <div id="summary-body">${render(data.summary)}</div>`;

  return {
    html,
    mount(root) {
      const bindExport = () => {
        const btn = root.querySelector('#export');
        if (btn) btn.onclick = () => API.download(`/api/admin/export.csv?from=${range.from}&to=${range.to}`);
      };
      bindExport();
      root.querySelector('#run').onclick = async () => {
        range = { from: root.querySelector('#from').value, to: root.querySelector('#to').value };
        try {
          const res = await API.get(`/api/admin/summary?from=${range.from}&to=${range.to}`);
          root.querySelector('#summary-body').innerHTML = render(res.summary);
          bindExport();
        } catch (e) { toast(e.message, 'err'); }
      };
    }
  };
}
