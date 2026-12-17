/* Swapify - landing page and authentication views */

function brandLogo(light = false) {
  return `<a class="logo" href="#/" style="${light ? 'color:#fff' : ''}">
    <span class="logo-mark">S</span><span>Swapify</span>
  </a>`;
}

/* =====================================================================
   Landing page
   ===================================================================== */
async function LandingPage() {
  let data = null;
  try { data = await API.get('/api/public/landing'); } catch (e) { /* keep placeholders */ }
  const stats = (data && data.stats) || { students: 0, skills: 0, completed_sessions: 0, avg_rating: 0, credits_exchanged: 0 };
  const categories = (data && data.categories) || [];
  const teachers = (data && data.teachers) || [];
  const reviews = (data && data.reviews) || [];
  const policy = (data && data.policy) || { starting_credits: 3, min_credit_cost: 1, max_credit_cost: 10 };
  const domain = (data && data.university && data.university.domain) || 'aiu.edu.eg';

  const heroSkills = teachers.slice(0, 3).map(t => `
    <div class="mock-skill">
      ${avatarHTML(t.user, 'sm')}
      <div style="min-width:0">
        <div class="m-title">${esc(t.top_skill ? t.top_skill.title : 'Skill session')}</div>
        <div class="m-sub">${esc(t.user.name.split(' ')[0])} · ${starsHTML(t.user.reputation, 0)} · ${t.top_skill ? t.top_skill.credit_cost : 2} credits</div>
      </div>
      <span class="badge badge-accent" style="margin-left:auto">${t.top_skill ? t.top_skill.credit_cost : 2} cr</span>
    </div>`).join('');

  const catCards = categories.map(c => `
    <div class="cat-card" data-cat="${c.id}">
      <div class="cat-ico">${icon(c.icon || 'sparkles')}</div>
      <div><div class="name">${esc(c.name)}</div><div class="count">${c.skill_count} skill${c.skill_count === 1 ? '' : 's'}</div></div>
    </div>`).join('');

  const teacherCards = teachers.map(t => `
    <div class="teacher-card" data-teacher="${t.user.id}">
      ${avatarHTML(t.user, 'lg')}
      <div class="name">${esc(t.user.name)}</div>
      <div class="skill">${esc(t.top_skill ? t.top_skill.title : 'Peer tutor')}</div>
      <div class="meta">${starsHTML(t.user.reputation, t.user.rating_count)}</div>
      <div class="meta">${t.skill_count} skill${t.skill_count === 1 ? '' : 's'} offered</div>
    </div>`).join('');

  const reviewCards = (reviews.length ? reviews : [
    { stars: 5, review: 'Explained loops and functions in a way that finally clicked.', author: 'Aya Hossam', faculty: 'Computer Science' },
    { stars: 4, review: 'Came with a plan and exercises. Left with my first working script.', author: 'Nader Elsayed', faculty: 'Computer Science' },
    { stars: 5, review: 'Turned my messy Figma file into something portfolio-ready.', author: 'Mariam Khaled', faculty: 'Languages' }
  ]).map(r => `
    <div class="quote-card">
      <div class="stars lg">${Array.from({ length: 5 }).map((_, i) => icon('star', i < r.stars ? '' : 'off')).join('')}</div>
      <p>“${esc(r.review)}”</p>
      <div class="who">${avatarHTML({ initials: r.initials, color: r.color, name: r.author }, 'sm')}
        <div><div class="n">${esc(r.author)}</div><div class="f">${esc(r.faculty || 'Student')}</div></div></div>
    </div>`).join('');

  const html = `
  <div class="landing">
    <header class="landing-nav">
      <div class="landing-nav-inner">
        ${brandLogo()}
        <nav class="landing-links">
          <a href="#how">How it works</a>
          <a href="#skills">Skills</a>
          <a href="#teachers">Teachers</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div class="spacer"></div>
        <a class="btn btn-ghost btn-sm" href="#/login">Sign in</a>
        <a class="btn btn-sm" href="#/register">Join for free</a>
      </div>
    </header>

    <section class="hero">
      <div class="hero-grid"></div>
      <div class="hero-inner">
        <div class="hero-copy">
          <div class="hero-badge"><span class="dot"></span> Verified students of ${esc(domain)} only</div>
          <h1>Teach what you know.<br/>Learn what you <em>don't</em>.</h1>
          <p class="lead">Swapify is a credit-based skill exchange for university students. Teach a skill for an hour to
            earn credits, then spend them learning anything from a classmate — Python, calculus, guitar, Spanish, Figma.
            No money, no subscriptions.</p>
          <div class="hero-cta">
            <a class="btn btn-lg" href="#/register">Start with ${policy.starting_credits} free credits ${icon('arrowRight')}</a>
            <a class="btn btn-ghost btn-lg" href="#/login">Explore as a guest</a>
          </div>
          <div class="hero-trust">
            <div class="avatar-stack">${teachers.slice(0, 5).map(t => avatarHTML(t.user)).join('')}</div>
            <span><b style="color:#fff">${stats.students}</b> students · <b style="color:#fff">${stats.skills}</b> skills live ·
              <b style="color:#fff">${stats.completed_sessions}</b> sessions completed</span>
          </div>
          <div class="demo-roles">
            <div class="demo-role" data-demo="learner">
              <div class="r">Demo · Student</div><div class="n">Mohammed (learner)</div></div>
            <div class="demo-role" data-demo="teacher">
              <div class="r">Demo · Teacher</div><div class="n">Ahmed (teaches Python)</div></div>
            <div class="demo-role" data-demo="admin">
              <div class="r">Demo · Admin</div><div class="n">Dr. Hala (governance)</div></div>
          </div>
        </div>

        <div class="hero-mock">
          <div class="mock-card">
            <div class="mock-top">
              <div class="row" style="gap:8px"><span class="mock-pill">Recommended for you</span></div>
              <span class="tiny muted">${stats.skills} skills</span>
            </div>
            ${heroSkills || '<div class="skeleton" style="height:64px;margin-bottom:10px"></div>'.repeat(3)}
            <div class="row between" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">
              <span class="tiny muted">Smart matching · rating first</span>
              <span class="badge badge-brand">${icon('zap')} Auto-match on</span>
            </div>
          </div>
          <div class="mock-float">${icon('shield')} University email verified</div>
          <div class="mock-balance">
            <div class="k">Your balance</div>
            <div class="v">${policy.starting_credits} credits</div>
          </div>
        </div>
      </div>
    </section>

    <section class="landing-section tight">
      <div class="stats-band">
        <div class="stat"><div class="v">${stats.students}</div><div class="k">Verified students</div></div>
        <div class="stat"><div class="v">${stats.skills}</div><div class="k">Skills on offer</div></div>
        <div class="stat"><div class="v">${stats.completed_sessions}</div><div class="k">Sessions completed</div></div>
        <div class="stat"><div class="v">${stats.avg_rating ? stats.avg_rating.toFixed(1) + ' / 5' : '—'}</div><div class="k">Average session rating</div></div>
      </div>
    </section>

    <section class="landing-section" id="how">
      <div class="section-head">
        <div class="section-eyebrow">How it works</div>
        <h2>A student economy built on time, not money</h2>
        <p>Every hour you teach is an hour you can learn. Credits keep the exchange fair, and the platform handles the
          booking, escrow and reputation for you.</p>
      </div>
      <div class="steps">
        <div class="step-card">
          <div class="step-num">1</div>
          <h3>Verify your campus email</h3>
          <p>Register with your <b>@${esc(domain)}</b> address, enter the 6-digit code we send you, and an admin approves
            your account. That is how Swapify stays student-only.</p>
          <div class="step-foot">Verified in under a minute</div>
        </div>
        <div class="step-card">
          <div class="step-num">2</div>
          <h3>Teach a skill, earn credits</h3>
          <p>List what you are good at with your weekly availability and your price in credits. When a classmate books
            and you both confirm the session, the credits land in your wallet.</p>
          <div class="step-foot">You control your calendar</div>
        </div>
        <div class="step-card">
          <div class="step-num">3</div>
          <h3>Spend credits to learn</h3>
          <p>Search or let smart matching find teachers for the skills you want. Credits are reserved when the teacher
            accepts and only transferred after the session actually happens.</p>
          <div class="step-foot">Refunded automatically if it does not</div>
        </div>
      </div>
    </section>

    <section class="landing-section tight" id="skills">
      <div class="section-head">
        <div class="section-eyebrow">Browse skills</div>
        <h2>Eight categories, one campus</h2>
        <p>From programming to calligraphy — anything a student can teach, another student can learn.</p>
      </div>
      <div class="cat-grid">${catCards}</div>
    </section>

    <section class="landing-section" id="teachers">
      <div class="section-head">
        <div class="section-eyebrow">Top rated</div>
        <h2>Students teaching students</h2>
        <p>Reputation is earned session by session. Every teacher below has completed sessions and real reviews.</p>
      </div>
      <div class="teacher-grid">${teacherCards}</div>
      <div class="center mt-4"><a class="btn btn-soft" href="#/search">Browse all ${stats.skills} skills ${icon('arrowRight')}</a></div>
    </section>

    <section class="landing-section tight">
      <div class="credit-explainer">
        <div>
          <div class="section-eyebrow" style="color:#a5b4fc">The credit system</div>
          <h2>Fair by design</h2>
          <p>Swapify never handles money. Credits are a unit of exchange between students, and the escrow rules make sure
            nobody loses an hour they did not get back.</p>
          <div class="row mt-3"><a class="btn btn-white btn-sm" href="#/register">Open a wallet ${icon('arrowRight')}</a></div>
        </div>
        <div class="credit-list">
          <div class="cl-item">${icon('sparkles')}<div><div class="t">${policy.starting_credits} credits to start</div>
            <div class="d">Granted automatically when an admin approves your account.</div></div></div>
          <div class="cl-item">${icon('lock')}<div><div class="t">Escrow, not up-front payment</div>
            <div class="d">Credits are reserved when the teacher accepts, released only when both confirm.</div></div></div>
          <div class="cl-item">${icon('refresh')}<div><div class="t">Automatic refunds</div>
            <div class="d">Cancelled >= 12h before the start, or a reported no-show, returns your credits.</div></div></div>
          <div class="cl-item">${icon('trend')}<div><div class="t">Price limits ${policy.min_credit_cost}–${policy.max_credit_cost} per hour</div>
            <div class="d">Set by the admin so the economy stays fair for everyone.</div></div></div>
        </div>
      </div>
    </section>

    <section class="landing-section tight">
      <div class="section-head"><div class="section-eyebrow">Reviews</div><h2>What students say after their session</h2></div>
      <div class="quote-grid">${reviewCards}</div>
    </section>

    <section class="landing-section tight" id="faq">
      <div class="section-head center" style="margin:0 auto 36px;text-align:center">
        <div class="section-eyebrow">FAQ</div><h2>Questions students ask</h2>
      </div>
      <div class="faq">
        <div class="faq-item"><button class="faq-q">Do I need to pay anything? ${icon('chevron')}</button>
          <div class="faq-a"><p>No. Swapify is free and there is no money involved. You pay for lessons with credits that you
            earn by teaching. The only currency is your time.</p></div></div>
        <div class="faq-item"><button class="faq-q">Who can join? ${icon('chevron')}</button>
          <div class="faq-a"><p>Only students with a verified <b>@${esc(domain)}</b> email address. After you confirm the
            6-digit code, an administrator reviews your account before you can book or teach.</p></div></div>
        <div class="faq-item"><button class="faq-q">What happens if a teacher does not show up? ${icon('chevron')}</button>
          <div class="faq-a"><p>Report the no-show within 24 hours of the start time and your reserved credits are refunded
            immediately. The teacher's account is flagged for the admin, and repeat cases lead to suspension.</p></div></div>
        <div class="faq-item"><button class="faq-q">Can I cancel a session? ${icon('chevron')}</button>
          <div class="faq-a"><p>Yes, at least 12 hours before the start time. Reserved credits are returned to your balance
            automatically. Later cancellations are handled as disputes by the admin team.</p></div></div>
        <div class="faq-item"><button class="faq-q">How are credits priced? ${icon('chevron')}</button>
          <div class="faq-a"><p>Each teacher sets the cost per hour between ${policy.min_credit_cost} and
            ${policy.max_credit_cost} credits, the limits the admin enforces. A typical session costs 2–3 credits.</p></div></div>
      </div>
    </section>

    <div class="cta-band">
      <h2>Your next skill is one hour away</h2>
      <p>Join ${stats.students} verified students already swapping skills on campus.</p>
      <div class="row">
        <a class="btn btn-white btn-lg" href="#/register">Create your account</a>
        <a class="btn btn-ghost btn-lg" style="--btn-fg:#fff;border-color:rgba(255,255,255,.4)" href="#/login">Sign in</a>
      </div>
    </div>

    <footer class="landing-footer">
      <div class="landing-footer-inner">
        <div>
          ${brandLogo()}
          <p class="muted small mt-2" style="max-width:280px">A student skill exchange for Alamein International University.
            Built for CSE251 Software Engineering.</p>
        </div>
        <div><h5>Product</h5>
          <a class="f-link" href="#/search">Browse skills</a>
          <a class="f-link" href="#/matching">Smart matching</a>
          <a class="f-link" href="#/register">Create account</a>
        </div>
        <div><h5>Community</h5>
          <a class="f-link" href="#/search">Find a teacher</a>
          <a class="f-link" href="#/register">Become a teacher</a>
          <a class="f-link" href="#/login">Sign in</a>
        </div>
        <div><h5>Team</h5>
          <span class="f-link">Ahmed Walid · Scrum Master</span>
          <span class="f-link">Yousif Emad · Product Owner</span>
          <span class="f-link">Nader, Mostafa, Mohammed, Gaber</span>
        </div>
      </div>
      <div class="copyright">© ${new Date().getFullYear()} Swapify · Faculty of Computer Science and Engineering,
        Alamein International University · Credits exchanged: ${stats.credits_exchanged}</div>
    </footer>
  </div>`;

  return {
    html,
    bare: true,
    mount(root) {
      root.querySelectorAll('[data-cat]').forEach(el => {
        el.onclick = () => go(`/search?category=${el.dataset.cat}`);
      });
      root.querySelectorAll('[data-teacher]').forEach(el => {
        el.onclick = () => go(`/profile/${el.dataset.teacher}`);
      });
      root.querySelectorAll('.faq-q').forEach(btn => {
        btn.onclick = () => btn.parentElement.classList.toggle('open');
      });
      root.querySelectorAll('[data-demo]').forEach(el => {
        el.onclick = () => quickLogin(el.dataset.demo);
      });
      root.querySelectorAll('.landing-links a').forEach(a => {
        a.onclick = (e) => {
          const id = a.getAttribute('href').slice(1);
          const target = document.getElementById(id);
          if (target) { e.preventDefault(); target.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
        };
      });
    }
  };
}

/* =====================================================================
   Auth shell
   ===================================================================== */
function authShell(title, subtitle, bodyHTML, footHTML = '') {
  return `<div class="auth-wrap">
    <aside class="auth-aside">
      ${brandLogo(true)}
      <div>
        <h2>Learn from the person sitting next to you.</h2>
        <p>Swapify turns what you already know into credits you can spend on what you want to learn.</p>
        <div class="auth-points">
          <div class="auth-point"><span class="ic">${icon('shield')}</span><div>Verified university emails only — every
            account is approved by an admin.</div></div>
          <div class="auth-point"><span class="ic">${icon('wallet')}</span><div>Credits instead of money, held safely in
            escrow until the session actually happens.</div></div>
          <div class="auth-point"><span class="ic">${icon('star')}</span><div>Ratings and reputation on every profile, so
            you know who teaches well.</div></div>
        </div>
      </div>
      <div class="auth-foot">CSE251 Software Engineering · Alamein International University</div>
    </aside>
    <main class="auth-main">
      <div class="auth-card">
        <h1>${esc(title)}</h1>
        <p class="sub">${subtitle}</p>
        ${bodyHTML}
        ${footHTML}
      </div>
    </main>
  </div>`;
}

function LoginPage() {
  const html = authShell('Welcome back', 'Sign in with your university account.', `
    <form class="auth-form" id="login-form" novalidate>
      <div class="field">
        <label for="email">University email</label>
        <div class="input-group">${icon('mail', 'ig-icon')}
          <input class="input" id="email" name="email" type="email" placeholder="name.2025@aiu.edu.eg" autocomplete="email" required />
        </div>
      </div>
      <div class="field">
        <div class="row between"><label for="password">Password</label>
          <a class="small" href="#/forgot">Forgot password?</a></div>
        <div class="input-group">${icon('lock', 'ig-icon')}
          <input class="input" id="password" name="password" type="password" placeholder="••••••••" autocomplete="current-password" required />
        </div>
      </div>
      <div id="login-error" class="error-text hide"></div>
      <button class="btn btn-block btn-lg" type="submit">Sign in ${icon('arrowRight')}</button>
    </form>
    <p class="auth-alt">New here? <a href="#/register">Create an account with your university email</a></p>
    <div class="demo-accounts">
      <div class="row between mb-1"><span class="small strong">Demo accounts</span><span class="tiny muted">click to fill</span></div>
      ${[['Student (learner)', 'mohammed.abdelhamid.2025@aiu.edu.eg', 'Mohammed Mohammed Ali'],
         ['Student (teacher)', 'ahmed.fayad.2025@aiu.edu.eg', 'Ahmed Walid Ahmed'],
         ['Administrator', 'admin@aiu.edu.eg', 'Dr. Hala Mostafa']].map(([role, email, name]) => `
        <div class="demo-account" data-fill="${email}" data-role="${role}">
          ${avatarHTML({ name, color: role === 'Administrator' ? '#0ea5e9' : '#6366f1' }, 'sm')}
          <div style="min-width:0;flex:1"><div class="n">${role}</div><div class="e">${email}</div></div>
          ${icon('arrowRight')}
        </div>`).join('')}
      <div class="demo-box mt-2">${icon('info')}<div>Demo password for every seeded account:
        <b>Student@123</b> (admin: <b>Admin@123</b>).</div></div>
    </div>`, '');

  return {
    html, bare: true,
    mount(root) {
      const form = root.querySelector('#login-form');
      const error = root.querySelector('#login-error');
      root.querySelectorAll('[data-fill]').forEach(el => {
        el.onclick = () => {
          form.email.value = el.dataset.fill;
          form.password.value = el.dataset.fill === 'admin@aiu.edu.eg' ? 'Admin@123' : 'Student@123';
          form.querySelector('button[type="submit"]').focus();
        };
      });
      form.onsubmit = async (e) => {
        e.preventDefault();
        error.classList.add('hide');
        const btn = form.querySelector('button[type="submit"]');
        busy(btn, true, 'Signing in');
        try {
          await doLogin(form.email.value.trim(), form.password.value);
        } catch (err) {
          error.textContent = err.message;
          error.classList.remove('hide');
          if (err.code === 'unverified') setTimeout(() => go(`/verify?email=${encodeURIComponent(form.email.value.trim())}`), 900);
        } finally { busy(btn, false); }
      };
    }
  };
}

function RegisterPage() {
  const html = authShell('Create your account', 'Only verified university students can join Swapify.', `
    <form class="auth-form" id="reg-form" novalidate>
      <div class="field">
        <label for="full_name">Full name</label>
        <input class="input" id="full_name" name="full_name" placeholder="Mohammed Mohammed Ali" required />
      </div>
      <div class="field">
        <label for="email">University email</label>
        <div class="input-group">${icon('mail', 'ig-icon')}
          <input class="input" id="email" name="email" type="email" placeholder="name.2025@aiu.edu.eg" required />
        </div>
        <div class="hint">Must end with <b>@aiu.edu.eg</b>. Personal emails are rejected.</div>
      </div>
      <div class="field">
        <label for="password">Password</label>
        <div class="input-group">${icon('lock', 'ig-icon')}
          <input class="input" id="password" name="password" type="password" placeholder="At least 8 characters" required />
        </div>
        <div class="hint">Mix letters and numbers. You will use this to sign in.</div>
      </div>
      <div id="reg-error" class="error-text hide"></div>
      <button class="btn btn-block btn-lg" type="submit">Send verification code ${icon('arrowRight')}</button>
      <label class="check"><input type="checkbox" id="agree" checked />
        <span class="small muted">I agree that my profile, ratings and session history are visible to other verified
          students.</span></label>
    </form>
    <p class="auth-alt">Already registered? <a href="#/login">Sign in</a></p>`, '');

  return {
    html, bare: true,
    mount(root) {
      const form = root.querySelector('#reg-form');
      const error = root.querySelector('#reg-error');
      form.onsubmit = async (e) => {
        e.preventDefault();
        error.classList.add('hide');
        const btn = form.querySelector('button[type="submit"]');
        busy(btn, true, 'Sending');
        try {
          const res = await API.post('/api/auth/register', {
            full_name: form.full_name.value.trim(),
            email: form.email.value.trim(),
            password: form.password.value
          });
          go(`/verify?email=${encodeURIComponent(res.email)}&code=${res.demo_code || ''}`);
          toast('Verification code sent to your university email.');
        } catch (err) {
          error.textContent = err.message;
          error.classList.remove('hide');
        } finally { busy(btn, false); }
      };
    }
  };
}

function VerifyPage(params, query) {
  const email = query.email || '';
  const demoCode = query.code || '';
  const html = authShell('Check your email', `We sent a 6-digit code to <b>${esc(email)}</b>. It expires in 10 minutes.`, `
    <form class="auth-form" id="verify-form">
      <div class="field">
        <label>Verification code</label>
        <div class="code-inputs" id="code-inputs">
          ${Array.from({ length: 6 }).map((_, i) => `<input inputmode="numeric" maxlength="1" aria-label="Digit ${i + 1}" />`).join('')}
        </div>
      </div>
      <div id="verify-error" class="error-text hide"></div>
      <button class="btn btn-block btn-lg" type="submit">Verify my email ${icon('check')}</button>
    </form>
    <p class="auth-alt">Didn't get it? <button class="link-btn" id="resend">Send a new code</button></p>
    ${demoCode ? `<div class="demo-box mt-2">${icon('info')}<div><b>Demo mode:</b> no real email is configured, so your
      code is <b class="mono" style="font-size:15px">${esc(demoCode)}</b>.</div></div>` : ''}
    <p class="auth-alt"><a href="#/login">Back to sign in</a></p>`, '');

  return {
    html, bare: true,
    mount(root) {
      const inputs = [...root.querySelectorAll('#code-inputs input')];
      const error = root.querySelector('#verify-error');
      inputs[0].focus();
      inputs.forEach((input, idx) => {
        input.oninput = () => {
          input.value = input.value.replace(/\D/g, '');
          if (input.value && inputs[idx + 1]) inputs[idx + 1].focus();
        };
        input.onkeydown = (e) => {
          if (e.key === 'Backspace' && !input.value && inputs[idx - 1]) inputs[idx - 1].focus();
        };
        input.onpaste = (e) => {
          const text = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
          if (text.length) {
            e.preventDefault();
            text.split('').forEach((ch, i) => { if (inputs[i]) inputs[i].value = ch; });
            (inputs[text.length] || inputs[5]).focus();
          }
        };
      });
      root.querySelector('#verify-form').onsubmit = async (e) => {
        e.preventDefault();
        error.classList.add('hide');
        const code = inputs.map(i => i.value).join('');
        const btn = root.querySelector('button[type="submit"]');
        busy(btn, true, 'Verifying');
        try {
          await API.post('/api/auth/verify', { email, code });
          openModal({
            title: 'Email verified',
            body: `<p class="muted" style="font-size:14px;line-height:1.6">Your university email is confirmed. An
              administrator now reviews your account — this usually takes a few minutes. You will be able to sign in as
              soon as it is approved.</p>`,
            footer: `<button class="btn" data-ok>Got it</button>`,
            onMount(el, close) { el.querySelector('[data-ok]').onclick = () => { close(); go('/login'); }; }
          });
        } catch (err) {
          error.textContent = err.message;
          error.classList.remove('hide');
        } finally { busy(btn, false); }
      };
      root.querySelector('#resend').onclick = async () => {
        try {
          const res = await API.post('/api/auth/resend', { email });
          toast(`New code sent${res.demo_code ? `: ${res.demo_code}` : ''}`);
        } catch (err) { toast(err.message, 'err'); }
      };
    }
  };
}

function ForgotPage() {
  const html = authShell('Reset your password', 'We will email you a link to choose a new password.', `
    <form class="auth-form" id="forgot-form">
      <div class="field"><label for="email">University email</label>
        <div class="input-group">${icon('mail', 'ig-icon')}
          <input class="input" id="email" name="email" type="email" placeholder="name.2025@aiu.edu.eg" required /></div>
      </div>
      <div id="forgot-out"></div>
      <button class="btn btn-block btn-lg" type="submit">Send reset link</button>
    </form>
    <p class="auth-alt"><a href="#/login">Back to sign in</a></p>`);

  return {
    html, bare: true,
    mount(root) {
      const form = root.querySelector('#forgot-form');
      const out = root.querySelector('#forgot-out');
      form.onsubmit = async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        busy(btn, true, 'Sending');
        try {
          const res = await API.post('/api/auth/forgot', { email: form.email.value.trim() });
          out.innerHTML = `<div class="demo-box">${icon('checkCircle')}<div>${esc(res.message)}
            ${res.demo_token ? `<br/><b>Demo link:</b> <a href="#/reset?token=${esc(res.demo_token)}">open reset page</a>` : ''}</div></div>`;
        } catch (err) { toast(err.message, 'err'); } finally { busy(btn, false); }
      };
    }
  };
}

function ResetPage(params, query) {
  const token = query.token || '';
  const html = authShell('Choose a new password', 'Pick something you have not used before.', `
    <form class="auth-form" id="reset-form">
      <div class="field"><label for="password">New password</label>
        <div class="input-group">${icon('lock', 'ig-icon')}
          <input class="input" id="password" name="password" type="password" placeholder="At least 8 characters" required /></div>
      </div>
      <div id="reset-error" class="error-text hide"></div>
      <button class="btn btn-block btn-lg" type="submit">Update password</button>
    </form>
    <p class="auth-alt"><a href="#/login">Back to sign in</a></p>`);

  return {
    html, bare: true,
    mount(root) {
      const form = root.querySelector('#reset-form');
      const error = root.querySelector('#reset-error');
      form.onsubmit = async (e) => {
        e.preventDefault();
        error.classList.add('hide');
        const btn = form.querySelector('button[type="submit"]');
        busy(btn, true, 'Saving');
        try {
          await API.post('/api/auth/reset', { token, password: form.password.value });
          toast('Password updated — sign in with the new one.');
          go('/login');
        } catch (err) {
          error.textContent = err.message;
          error.classList.remove('hide');
        } finally { busy(btn, false); }
      };
    }
  };
}
