'use strict';

const DEMO_ACCOUNTS = [
  { label: 'Omar Hassan', note: 'Student · 2 requests to answer', email: 'omar@aiu.edu.eg', pw: 'Student@123', color: '#6366f1' },
  { label: 'Hana Mostafa', note: 'Student · upcoming session in 1 day', email: 'hana@aiu.edu.eg', pw: 'Student@123', color: '#8b5cf6' },
  { label: 'Salma Younis', note: 'Student · has a pending request', email: 'salma@aiu.edu.eg', pw: 'Student@123', color: '#ef4444' },
  { label: 'Karim Sami', note: 'Student · requested a session', email: 'karim@aiu.edu.eg', pw: 'Student@123', color: '#10b981' },
  { label: 'Mariam Fouad', note: 'Waiting for admin approval', email: 'mariam@aiu.edu.eg', pw: 'Student@123', color: '#d946ef' },
  { label: 'Sara Adel', note: 'Rejected · appeal demo', email: 'sara@aiu.edu.eg', pw: 'Student@123', color: '#64748b' },
  { label: 'Tarek Adel', note: 'Student · teaches Java and SQL', email: 'tarek@aiu.edu.eg', pw: 'Student@123', color: '#14b8a6' },
  { label: 'Mona Khalil', note: 'Admin · management panel', email: 'admin@aiu.edu.eg', pw: 'Admin@1234', color: '#0f172a' }
];

function authLayout(mainHtml, wide) {
  const demos = DEMO_ACCOUNTS.map((d, i) =>
    '<button type="button" class="demo-btn" data-demo="' + i + '"><span class="demo-dot" style="background:' + d.color + '">' + esc(initials(d.label)) + '</span><span><b>' + esc(d.label) + '</b><small>' + esc(d.note) + '</small></span></button>'
  ).join('');
  return '<div class="auth">' +
    '<div class="auth-side">' +
      '<a class="auth-logo" href="/">' + logoMark(34) + 'Swapify</a>' +
      '<h1>Swap an hour.<br>Learn a skill.</h1>' +
      '<p>The student skill exchange at Alamein International University. Teach something you know, earn credits, spend them on something new.</p>' +
      '<div class="auth-points">' +
        '<div>' + icon('check', 18) + '<span>5 free credits when your account is approved</span></div>' +
        '<div>' + icon('check', 18) + '<span>Teachers answer requests within 24 hours</span></div>' +
        '<div>' + icon('check', 18) + '<span>Cancel at least 12 hours before and get your credits back</span></div>' +
      '</div>' +
      '<div class="auth-demo"><h4>Demo accounts · click to log in</h4><div class="demo-grid">' + demos + '</div></div>' +
    '</div>' +
    '<div class="auth-main"><div class="auth-card' + (wide ? ' wide' : '') + '">' + mainHtml + '</div></div>' +
  '</div>';
}

function wireDemoButtons(root, onPick) {
  qsa('[data-demo]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const d = DEMO_ACCOUNTS[Number(btn.dataset.demo)];
      btn.disabled = true;
      try {
        const r = await api('POST', '/api/auth/login', { email: d.email, password: d.pw });
        setSession(r.token, r.user);
        toast('Logged in as ' + r.user.name, 'ok');
        if (onPick) onPick(r.user); else enterApp(r.user);
      } catch (e) {
        toast(e.message, 'err');
      } finally { btn.disabled = false; }
    });
  });
}
function enterApp(user) {
  if (user.role === 'admin') location.hash = '#/app/admin';
  else if (user.status === 'pending') location.hash = '#/pending';
  else location.hash = '#/app';
}

/* ------------------------------------------------------------------ login */
function LoginView({ root, query }) {
  root.innerHTML = authLayout(
    '<h2>Welcome back</h2><p class="sub">Log in with your AIU account to continue.</p>' +
    '<form id="loginForm" class="form-grid" novalidate>' +
      '<div class="form-error" id="loginErr" style="display:none"></div>' +
      '<div class="field"><label for="lgEmail">University e-mail</label><input class="input" id="lgEmail" name="email" type="email" placeholder="name@aiu.edu.eg" autocomplete="username" value="' + esc(query.email || '') + '" required></div>' +
      '<div class="field"><label for="lgPass">Password</label><input class="input" id="lgPass" name="password" type="password" placeholder="Your password" autocomplete="current-password" required></div>' +
      '<div class="row between"><span></span><a href="#/forgot" class="small">Forgot password?</a></div>' +
      '<button class="btn btn-primary btn-lg btn-block" type="submit">Log in</button>' +
    '</form>' +
    '<div class="auth-foot">New to Swapify? <a href="#/register">Create an account</a></div>'
  );
  wireDemoButtons(root);
  const form = qs('#loginForm', root);
  const errBox = qs('#loginErr', root);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.style.display = 'none';
    const v = formValues(form);
    if (!v.email || !v.password) { errBox.textContent = 'Enter your e-mail and password.'; errBox.style.display = ''; return; }
    const btn = qs('button[type=submit]', form);
    await withBusy(btn, async () => {
      try {
        const r = await api('POST', '/api/auth/login', { email: v.email.trim(), password: v.password });
        setSession(r.token, r.user);
        toast('Welcome back, ' + r.user.name.split(' ')[0] + '!', 'ok');
        enterApp(r.user);
      } catch (err) {
        if (err.code === 'UNVERIFIED') {
          location.hash = '#/verify?email=' + encodeURIComponent(v.email.trim());
          return;
        }
        if (err.code === 'SUSPENDED' || err.code === 'REJECTED') {
          let hasAppeal = false;
          try {
            const st = await api('POST', '/api/auth/appeal/status', { email: v.email.trim(), password: v.password });
            hasAppeal = !!st.appeal;
            appealSession = hasAppeal ? { email: v.email.trim(), password: v.password } : null;
          } catch (e2) { appealSession = null; }
          location.hash = '#/appeal?email=' + encodeURIComponent(v.email.trim()) + '&reason=' + err.code + (hasAppeal ? '&view=status' : '');
          return;
        }
        errBox.textContent = err.message;
        errBox.style.display = '';
      }
    });
  });
  if (query.email) qs('#lgPass', root).focus();
}

/* ------------------------------------------------------------------ register */
const FACULTIES = ['Computer Science & Engineering', 'Engineering', 'Business', 'Pharmacy', 'Design', 'Languages', 'Basic Sciences', 'Other'];

function RegisterView({ root }) {
  root.innerHTML = authLayout(
    '<h2>Create your account</h2><p class="sub">Students only. Use your @aiu.edu.eg e-mail so we can verify you.</p>' +
    '<form id="regForm" class="form-grid" novalidate>' +
      '<div class="form-error" id="regErr" style="display:none"></div>' +
      '<div class="field"><label>Full name</label><input class="input" name="name" placeholder="e.g. Ahmed Mohamed" maxlength="60" required></div>' +
      '<div class="field"><label>University e-mail</label><input class="input" name="email" type="email" placeholder="name@aiu.edu.eg" required><span class="hint">Must end with @aiu.edu.eg</span></div>' +
      '<div class="form-row">' +
        '<div class="field"><label>Faculty</label><select class="select" name="faculty">' + FACULTIES.map(f => '<option>' + esc(f) + '</option>').join('') + '</select></div>' +
        '<div class="field"><label>Academic year</label><select class="select" name="year"><option value="1">Year 1</option><option value="2">Year 2</option><option value="3">Year 3</option><option value="4">Year 4</option><option value="5">Year 5</option></select></div>' +
      '</div>' +
      '<div class="form-row">' +
        '<div class="field"><label>Password</label><input class="input" name="password" type="password" placeholder="8+ characters, letters and numbers" autocomplete="new-password" required></div>' +
        '<div class="field"><label>Confirm password</label><input class="input" name="password2" type="password" autocomplete="new-password" required></div>' +
      '</div>' +
      '<button class="btn btn-primary btn-lg btn-block" type="submit">Send verification code</button>' +
    '</form>' +
    '<div class="auth-foot">Already have an account? <a href="#/login">Log in</a></div>', true
  );
  wireDemoButtons(root);
  const form = qs('#regForm', root);
  const errBox = qs('#regErr', root);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.style.display = 'none';
    const v = formValues(form);
    const fail = (m) => { errBox.textContent = m; errBox.style.display = ''; };
    if (!v.name.trim() || v.name.trim().length < 3) return fail('Enter your full name.');
    if (!/^[a-z0-9._%+-]+@aiu\.edu\.eg$/i.test(v.email.trim())) return fail('Use your university e-mail (name@aiu.edu.eg).');
    if (v.password.length < 8 || !/[A-Za-z]/.test(v.password) || !/[0-9]/.test(v.password)) return fail('Password must be at least 8 characters and contain letters and numbers.');
    if (v.password !== v.password2) return fail('The two passwords do not match.');
    await withBusy(qs('button[type=submit]', form), async () => {
      try {
        const r = await api('POST', '/api/auth/register', { name: v.name.trim(), email: v.email.trim(), password: v.password, faculty: v.faculty, year: Number(v.year) });
        if (r.dev_code) sessionStorage.setItem('swapify_dev_code', r.dev_code);
        location.hash = '#/verify?email=' + encodeURIComponent(r.email || v.email.trim());
      } catch (err) {
        if (err.code === 'EMAIL_TAKEN') { fail(err.message); return; }
        fail(err.message);
      }
    });
  });
}

/* ------------------------------------------------------------------ verify */
function VerifyView({ root, query }) {
  const email = (query.email || '').trim().toLowerCase();
  const devCode = sessionStorage.getItem('swapify_dev_code') || '';
  root.innerHTML = authLayout(
    '<a class="back-link" href="#/login">' + icon('arrowLeft', 15) + 'Back to login</a>' +
    '<h2>Check your e-mail</h2><p class="sub">Enter the 6-digit code we sent to <b>' + esc(email || 'your university e-mail') + '</b>. The code expires after 10 minutes.</p>' +
    '<div class="code-preview" id="codePreview" style="' + (devCode ? '' : 'display:none') + '">Demo e-mail preview — your code is <b>' + esc(devCode) + '</b> <span class="tiny">(in production this arrives by e-mail)</span></div>' +
    '<form id="verifyForm" class="form-grid" novalidate>' +
      '<div class="form-error" id="verErr" style="display:none"></div>' +
      (email ? '' : '<div class="field"><label>University e-mail</label><input class="input" name="email" type="email" placeholder="name@aiu.edu.eg" required></div>') +
      '<div class="field"><label>Verification code</label><input class="input" name="code" inputmode="numeric" maxlength="6" placeholder="000000" style="font-size:1.4rem;letter-spacing:.35em;text-align:center;font-family:ui-monospace,monospace" autocomplete="one-time-code" required></div>' +
      '<button class="btn btn-primary btn-lg btn-block" type="submit">Verify e-mail</button>' +
    '</form>' +
    '<div class="auth-foot">Didn\'t get it? <button class="btn-link" id="resendBtn" type="button">Send a new code</button></div>', true
  );
  wireDemoButtons(root);
  const form = qs('#verifyForm', root);
  const errBox = qs('#verErr', root);
  const codeInput = qs('input[name=code]', form);
  codeInput.focus();
  codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.style.display = 'none';
    const v = formValues(form);
    const mail = (v.email || email).trim().toLowerCase();
    if (!mail) { errBox.textContent = 'Enter your university e-mail.'; errBox.style.display = ''; return; }
    if (!/^\d{6}$/.test(v.code)) { errBox.textContent = 'The code is 6 digits.'; errBox.style.display = ''; return; }
    await withBusy(qs('button[type=submit]', form), async () => {
      try {
        const r = await api('POST', '/api/auth/verify', { email: mail, code: v.code });
        sessionStorage.removeItem('swapify_dev_code');
        setSession(r.token, r.user);
        toast('E-mail verified! Your account is now waiting for admin approval.', 'ok');
        location.hash = '#/pending';
      } catch (err) {
        errBox.textContent = err.message;
        errBox.style.display = '';
        if (err.code === 'EXPIRED' || err.code === 'TOO_MANY' || err.code === 'NO_CODE') {
          qs('#codePreview', root).style.display = 'none';
        }
      }
    });
  });

  qs('#resendBtn', root).addEventListener('click', guard(async () => {
    const mail = ((qs('input[name=email]', form) || {}).value || email).trim().toLowerCase();
    if (!mail) { toast('Enter your e-mail first', 'err'); return; }
    const r = await api('POST', '/api/auth/resend', { email: mail });
    if (r.dev_code) {
      sessionStorage.setItem('swapify_dev_code', r.dev_code);
      const box = qs('#codePreview', root);
      box.innerHTML = 'Demo e-mail preview — your code is <b>' + esc(r.dev_code) + '</b> <span class="tiny">(in production this arrives by e-mail)</span>';
      box.style.display = '';
    }
    toast(r.message || 'A new code was sent', 'ok');
  }));
}

/* ------------------------------------------------------------------ pending */
function PendingView({ root }) {
  const u = App.user;
  if (!u || u.role === 'admin' || u.status === 'active') { enterApp(u || {}); return; }
  root.innerHTML = '<div class="auth-main" style="min-height:100vh"><div class="auth-card wide">' +
    '<div class="empty" style="padding:10px 0 22px"><div class="e-ico" style="background:#fef3e2;color:#d97706;width:64px;height:64px;border-radius:19px">' + icon('clock', 30) + '</div>' +
    '<b style="font-size:1.3rem">Your account is waiting for approval</b><p>Thank you, ' + esc(u.name.split(' ')[0]) + '. Your e-mail is verified. An admin needs to approve your profile before you can book sessions or offer skills.</p></div>' +
    '<div class="timeline" style="max-width:380px;margin:0 auto 22px">' +
      '<div class="tl-item"><div class="tl-ico done">' + icon('check', 14) + '</div><div class="tl-body"><b>Account created</b><span>' + esc(fmtDateTime(u.created_at)) + '</span></div></div>' +
      '<div class="tl-item"><div class="tl-ico done">' + icon('check', 14) + '</div><div class="tl-body"><b>E-mail verified</b><span>5 welcome credits are waiting in your wallet</span></div></div>' +
      '<div class="tl-item"><div class="tl-ico now">' + icon('clock', 14) + '</div><div class="tl-body"><b>Admin review</b><span>Usually quick during working hours. You will get a notification.</span></div></div>' +
      '<div class="tl-item"><div class="tl-ico">' + icon('sparkles', 14) + '</div><div class="tl-body"><b>Start swapping</b><span>Search skills, book sessions and offer your own</span></div></div>' +
    '</div>' +
    '<div class="alert alert-info mb-16">' + icon('info', 17) + '<div><b>Demo tip:</b> log out and use the <b>Mona Khalil (Admin)</b> demo button on the login page, then open <i>Verification</i> to approve this account. This page checks again automatically.</div></div>' +
    '<div class="row"><button class="btn btn-primary" id="checkAgain" type="button">' + icon('refresh', 16) + 'Check again</button><button class="btn btn-ghost" id="switchAcc" type="button">Log out</button></div>' +
  '</div></div>';
  const check = guard(async () => {
    const me = await refreshMe();
    if (me.status === 'active') { toast('Your account was approved. Welcome to Swapify!', 'ok'); location.hash = '#/app'; }
    else if (me.status !== 'pending') location.hash = '#/appeal';
    else toast('Still waiting for approval.');
  });
  qs('#checkAgain', root).addEventListener('click', check);
  qs('#switchAcc', root).addEventListener('click', async () => {
    try { await api('POST', '/api/auth/logout'); } catch (e) { /* ignore */ }
    clearSession(); location.hash = '#/login';
  });
  const timer = setInterval(() => { if (!App.user || App.user.status === 'pending') check(); }, 12000);
  onLeave(() => clearInterval(timer));
}

/* ------------------------------------------------------------------ appeal */
// Kept in memory only, so a suspended/rejected student who already appealed can
// see the decision (and whether it changed) when they try to log in again.
let appealSession = null;
function AppealView({ root, query }) {
  const loggedIn = !!(App.token && App.user);
  const email = (query.email || (App.user && App.user.email) || '').trim().toLowerCase();
  const reason = query.reason || '';

  async function paint() {
    if (loggedIn) {
      const me = App.user;
      if (me.status === 'active') { enterApp(me); return; }
      const { appeals } = await api('GET', '/api/appeals/mine');
      const ap = appeals[0];
      if (ap) {
        const accepted = ap.status === 'accepted';
        const rejected = ap.status === 'rejected';
        root.innerHTML = '<div class="auth-main" style="min-height:100vh"><div class="auth-card wide">' +
          '<div class="empty" style="padding:10px 0 18px"><div class="e-ico" style="background:' + (accepted ? '#e7f9f2' : rejected ? '#fdecef' : '#fef3e2') + ';color:' + (accepted ? '#047857' : rejected ? '#be123c' : '#b45309') + ';width:64px;height:64px;border-radius:19px">' + icon(accepted ? 'check' : rejected ? 'ban' : 'clock', 30) + '</div>' +
          '<b style="font-size:1.3rem">' + (accepted ? 'Your appeal was accepted' : rejected ? 'Your appeal was rejected' : 'Your appeal is under review') + '</b>' +
          '<p>' + (accepted ? 'Your account is active again.' : rejected ? 'The admin\'s decision is final. You cannot submit another appeal.' : 'An admin will review your message soon. You will get a notification with the decision.') + '</p></div>' +
          '<div class="card" style="background:#f8f9fd"><div class="small muted mb-12">Your appeal · ' + esc(fmtDateTime(ap.created_at)) + '</div><p class="small" style="margin:0 0 10px">' + esc(ap.message) + '</p>' + (ap.decision_note ? '<div class="form-info">Admin note: ' + esc(ap.decision_note) + '</div>' : '') + '</div>' +
          '<div class="row mt-16"><button class="btn ' + (accepted ? 'btn-primary' : 'btn-ghost') + '" id="apRefresh" type="button">' + icon('refresh', 16) + 'Refresh status</button><button class="btn btn-ghost" id="apLogout" type="button">Log out</button></div>' +
        '</div></div>';
        qs('#apRefresh', root).addEventListener('click', guard(async () => {
          const fresh = await refreshMe();
          if (fresh.status === 'active') { toast('Your account is active again!', 'ok'); location.hash = '#/app'; return; }
          paint();
        }));
        qs('#apLogout', root).addEventListener('click', async () => { try { await api('POST', '/api/auth/logout'); } catch (e) { /* ignore */ } clearSession(); location.hash = '#/login'; });
        if (!accepted && !rejected) {
          const t = setInterval(async () => {
            try {
              const fresh = await refreshMe();
              if (fresh.status === 'active') { toast('Your appeal was accepted. Welcome back!', 'ok'); location.hash = '#/app'; }
            } catch (e) { /* ignore */ }
          }, 12000);
          onLeave(() => clearInterval(t));
        }
        return;
      }
      root.innerHTML = '<div class="auth-main" style="min-height:100vh"><div class="auth-card wide">' +
        '<div class="empty" style="padding:10px 0 18px"><div class="e-ico" style="background:#fdecef;color:#be123c;width:64px;height:64px;border-radius:19px">' + icon('shield', 30) + '</div>' +
        '<b style="font-size:1.3rem">Your account is ' + esc(App.user.status) + '</b><p>' + esc(App.user.reject_reason ? 'Reason: ' + App.user.reject_reason : 'Access to your account has been limited by an admin.') + '</p></div>' +
        appealFormHtml(email, true) +
        '<div class="row mt-16"><button class="btn btn-ghost" id="apLogout" type="button">Log out</button></div>' +
      '</div></div>';
      wireAppealForm(root, async (v) => {
        await api('POST', '/api/appeals', { message: v.message });
        toast('Appeal submitted. An admin will review it.', 'ok');
        await paint();
      });
      qs('#apLogout', root).addEventListener('click', async () => { try { await api('POST', '/api/auth/logout'); } catch (e) { /* ignore */ } clearSession(); location.hash = '#/login'; });
      return;
    }

    if (query.view === 'status' && appealSession) {
      let timer = null;
      onLeave(() => { if (timer) clearInterval(timer); });
      const paintStatus = async () => {
        if (timer) { clearInterval(timer); timer = null; }
        let st;
        try { st = await api('POST', '/api/auth/appeal/status', { email: appealSession.email, password: appealSession.password }); }
        catch (e) { appealSession = null; return paint(); }
        const ap = st.appeal;
        if (!ap) { appealSession = null; return paint(); }
        const active = st.status === 'active';
        const accepted = active || ap.status === 'accepted';
        const rejected = !active && ap.status === 'rejected';
        const loginHref = '#/login?email=' + encodeURIComponent(appealSession.email);
        root.innerHTML = '<div class="auth-main" style="min-height:100vh"><div class="auth-card wide">' +
          '<div class="empty" style="padding:10px 0 18px"><div class="e-ico" style="background:' + (accepted ? '#e7f9f2' : rejected ? '#fdecef' : '#fef3e2') + ';color:' + (accepted ? '#047857' : rejected ? '#be123c' : '#b45309') + ';width:64px;height:64px;border-radius:19px">' + icon(accepted ? 'check' : rejected ? 'ban' : 'clock', 30) + '</div>' +
          '<b style="font-size:1.3rem">' + (accepted ? 'Your appeal was accepted' : rejected ? 'Your appeal was rejected' : 'Your appeal is under review') + '</b>' +
          '<p>' + (accepted ? 'Your account is active again. Log in to continue.' : rejected ? 'The admin\'s decision is final. You cannot submit another appeal.' : 'An admin will review your message soon. This page checks again automatically.') + '</p></div>' +
          '<div class="card" style="background:#f8f9fd"><div class="small muted mb-12">Your appeal · ' + esc(fmtDateTime(ap.created_at)) + '</div><p class="small" style="margin:0 0 10px">' + esc(ap.message) + '</p>' + (ap.decision_note ? '<div class="form-info">Admin note: ' + esc(ap.decision_note) + '</div>' : '') + '</div>' +
          '<div class="row mt-16">' + (accepted
            ? '<a class="btn btn-primary" id="apGoLogin" href="' + loginHref + '">Log in</a><a class="btn btn-ghost" href="#/login">Back to login</a>'
            : rejected
              ? '<a class="btn btn-primary" href="' + loginHref + '">Back to login</a>'
              : '<button class="btn btn-primary" id="apRefresh" type="button">' + icon('refresh', 16) + 'Refresh status</button><a class="btn btn-ghost" href="#/login">Back to login</a>') +
          '</div>' +
        '</div></div>';
        if (accepted || rejected) { appealSession = null; return; }
        qs('#apRefresh', root).addEventListener('click', guard(async () => {
          if (timer) { clearInterval(timer); timer = null; }
          const fresh = await api('POST', '/api/auth/appeal/status', { email: appealSession.email, password: appealSession.password });
          if (fresh.status === 'active' || !fresh.appeal || fresh.appeal.status !== 'open') return paintStatus();
          toast('Still waiting for a decision.');
          timer = setInterval(() => { paintStatus().catch(() => {}); }, 12000);
        }));
        timer = setInterval(() => { paintStatus().catch(() => {}); }, 12000);
      };
      return paintStatus();
    }

    root.innerHTML = '<div class="auth-main" style="min-height:100vh"><div class="auth-card wide">' +
      '<a class="back-link" href="#/login">' + icon('arrowLeft', 15) + 'Back to login</a>' +
      '<div class="empty" style="padding:4px 0 16px"><div class="e-ico" style="background:#fdecef;color:#be123c;width:64px;height:64px;border-radius:19px">' + icon('shield', 30) + '</div>' +
      '<b style="font-size:1.3rem">' + (reason === 'REJECTED' ? 'Your verification was rejected' : 'Your account is suspended') + '</b>' +
      '<p>' + (reason === 'REJECTED' ? 'An admin reviewed your profile and did not approve it. You can send one appeal with your side of the story.' : 'Access to your account is limited. You can send one appeal with your side of the story.') + '</p></div>' +
      appealFormHtml(email, false) +
    '</div></div>';
    wireAppealForm(root, async (v, btn) => {
      await api('POST', '/api/auth/appeal', { email: v.email, password: v.password, message: v.message });
      root.innerHTML = '<div class="auth-main" style="min-height:100vh"><div class="auth-card wide">' +
        '<div class="empty" style="padding:10px 0 18px"><div class="e-ico" style="background:#e7f9f2;color:#047857;width:64px;height:64px;border-radius:19px">' + icon('check', 30) + '</div>' +
        '<b style="font-size:1.3rem">Appeal submitted</b><p>An admin will review your appeal and you will get a notification with the decision. Try logging in again later.</p></div>' +
        '<a class="btn btn-primary btn-block" href="#/login">Back to login</a></div></div>';
    });
  }
  paint().catch((err) => { root.innerHTML = '<div class="auth-main" style="min-height:100vh"><div class="auth-card">' + emptyBox('alert', 'Could not load', err.message, '<a class="btn btn-primary" href="#/login">Back to login</a>') + '</div></div>'; });
}

function appealFormHtml(email, withEmail) {
  return '<form id="appealForm" class="form-grid" novalidate>' +
    '<div class="form-error" id="apErr" style="display:none"></div>' +
    (withEmail ? '' : '<div class="field"><label>University e-mail</label><input class="input" name="email" type="email" placeholder="name@aiu.edu.eg" value="' + esc(email) + '" required></div>' +
      '<div class="field"><label>Password</label><input class="input" name="password" type="password" placeholder="Your password" autocomplete="current-password" required></div>') +
    '<div class="field"><label>Why should we reactivate your account?</label><textarea class="textarea" name="message" maxlength="600" placeholder="Explain what happened (at least 10 characters)" required></textarea><span class="hint">You can appeal only once, so make it count.</span></div>' +
    '<button class="btn btn-primary btn-lg btn-block" type="submit">Submit appeal</button>' +
  '</form>';
}
function wireAppealForm(root, submitFn) {
  const form = qs('#appealForm', root);
  const errBox = qs('#apErr', root);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.style.display = 'none';
    const v = formValues(form);
    if (!withEmailGuard(v, form)) return;
    if ((v.message || '').trim().length < 10) { errBox.textContent = 'Write at least 10 characters explaining your situation.'; errBox.style.display = ''; return; }
    await withBusy(qs('button[type=submit]', form), async () => {
      try { await submitFn(v); }
      catch (err) { errBox.textContent = err.message; errBox.style.display = ''; }
    });
  });
  function withEmailGuard(v, f) {
    if (qs('input[name=email]', f) && !/^[a-z0-9._%+-]+@aiu\.edu\.eg$/i.test((v.email || '').trim())) {
      errBox.textContent = 'Enter your university e-mail.'; errBox.style.display = ''; return false;
    }
    if (qs('input[name=password]', f) && !v.password) { errBox.textContent = 'Enter your password.'; errBox.style.display = ''; return false; }
    return true;
  }
}

/* ------------------------------------------------------------------ forgot password */
function ForgotView({ root }) {
  let step = 1;
  let mail = '';
  let devCode = '';
  function paint() {
    if (step === 1) {
      root.innerHTML = authLayout(
        '<a class="back-link" href="#/login">' + icon('arrowLeft', 15) + 'Back to login</a>' +
        '<h2>Reset your password</h2><p class="sub">Enter your university e-mail and we will send you a 6-digit reset code.</p>' +
        '<form id="fpForm" class="form-grid" novalidate>' +
          '<div class="form-error" id="fpErr" style="display:none"></div>' +
          '<div class="field"><label>University e-mail</label><input class="input" name="email" type="email" placeholder="name@aiu.edu.eg" value="' + esc(mail) + '" required></div>' +
          '<button class="btn btn-primary btn-lg btn-block" type="submit">Send reset code</button>' +
        '</form>', true);
      const f = qs('#fpForm', root);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const v = formValues(f);
        if (!/^[a-z0-9._%+-]+@aiu\.edu\.eg$/i.test(v.email.trim())) { const b = qs('#fpErr', root); b.textContent = 'Enter your university e-mail.'; b.style.display = ''; return; }
        await withBusy(qs('button[type=submit]', f), async () => {
          try {
            const r = await api('POST', '/api/auth/reset/request', { email: v.email.trim().toLowerCase() });
            mail = v.email.trim().toLowerCase();
            devCode = r.dev_code || '';
            step = 2; paint();
          } catch (err) { const b = qs('#fpErr', root); b.textContent = err.message; b.style.display = ''; }
        });
      });
    } else {
      root.innerHTML = authLayout(
        '<a class="back-link" href="#/login">' + icon('arrowLeft', 15) + 'Back to login</a>' +
        '<h2>Choose a new password</h2><p class="sub">Enter the code sent to <b>' + esc(mail) + '</b> and pick a new password.</p>' +
        (devCode ? '<div class="code-preview">Demo e-mail preview — your reset code is <b>' + esc(devCode) + '</b> <span class="tiny">(in production this arrives by e-mail)</span></div>' : '<div class="form-info mb-16">If this e-mail belongs to an account, a code was sent to it.</div>') +
        '<form id="fpForm2" class="form-grid" novalidate>' +
          '<div class="form-error" id="fpErr2" style="display:none"></div>' +
          '<div class="field"><label>Reset code</label><input class="input" name="code" inputmode="numeric" maxlength="6" placeholder="000000" style="font-size:1.3rem;letter-spacing:.35em;text-align:center;font-family:ui-monospace,monospace" required></div>' +
          '<div class="field"><label>New password</label><input class="input" name="password" type="password" placeholder="8+ characters, letters and numbers" autocomplete="new-password" required></div>' +
          '<div class="field"><label>Confirm new password</label><input class="input" name="password2" type="password" autocomplete="new-password" required></div>' +
          '<button class="btn btn-primary btn-lg btn-block" type="submit">Reset password</button>' +
        '</form>' +
        '<div class="auth-foot"><button class="btn-link" id="fpRestart" type="button">Use a different e-mail</button></div>', true);
      qs('#fpRestart', root).addEventListener('click', () => { step = 1; devCode = ''; paint(); });
      const f = qs('#fpForm2', root);
      const err = qs('#fpErr2', root);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        err.style.display = 'none';
        const v = formValues(f);
        const fail = (m) => { err.textContent = m; err.style.display = ''; };
        if (!/^\d{6}$/.test(v.code)) return fail('The code is 6 digits.');
        if (v.password.length < 8 || !/[A-Za-z]/.test(v.password) || !/[0-9]/.test(v.password)) return fail('Password must be at least 8 characters and contain letters and numbers.');
        if (v.password !== v.password2) return fail('The two passwords do not match.');
        await withBusy(qs('button[type=submit]', f), async () => {
          try {
            await api('POST', '/api/auth/reset/confirm', { email: mail, code: v.code, password: v.password });
            root.innerHTML = authLayout(
              '<div class="empty" style="padding:10px 0 18px"><div class="e-ico" style="background:#e7f9f2;color:#047857;width:64px;height:64px;border-radius:19px">' + icon('check', 30) + '</div>' +
              '<b style="font-size:1.25rem">Password updated</b><p>Your password was changed and all other sessions were signed out. Log in with your new password.</p></div>' +
              '<a class="btn btn-primary btn-lg btn-block" href="#/login">Go to login</a>', true);
          } catch (e2) { err.textContent = e2.message; err.style.display = ''; }
        });
      });
    }
  }
  paint();
}

view('/login', LoginView, { bare: true });
view('/register', RegisterView, { bare: true });
view('/verify', VerifyView, { bare: true });
view('/forgot', ForgotView, { bare: true });
view('/pending', PendingView, { bare: true, statePage: true });
view('/appeal', AppealView, { bare: true, statePage: true });
