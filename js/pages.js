'use strict';

// Page renders
const countedPay = (p) => p.status !== 'pending' && p.status !== 'void';
const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function renderDashboard() {
  const role = currentUser().role;
  if (role === 'teacher') {
    renderTeacherDashboard();
    return;
  }
  if (role === 'parent') {
    renderParentDashboard();
    return;
  }
  const students = (DB.get('students') || []).filter(inMyBranch);
  const payments = (DB.get('payments') || []).filter(inMyBranch);
  const audit = DB.get('audit') || [];
  const ok = payments.filter(countedPay);
  const totalColl = ok.filter(countedPay).reduce((s, p) => s + p.amount, 0);
  const pendingPays = payments.filter((p) => p.status === 'pending');
  const owing = students.filter((s) => s.balance > 0).sort((a, b) => b.balance - a.balance);
  const overdue = owing.filter((s) => s.balance > 10000).length,
    pendingAcc = owing.length - overdue;
  const totalBal = owing.reduce((s, st) => s + st.balance, 0);
  const enrolled = students.filter((s) => s.status === 'enrolled').length;
  const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const nowD = new Date();
  const thisM = ym(nowD),
    lastM = ym(new Date(nowD.getFullYear(), nowD.getMonth() - 1, 1));
  const cm = ok
      .filter((p) => p.date.startsWith(thisM))
      .filter(countedPay)
      .reduce((s, p) => s + p.amount, 0),
    lm = ok
      .filter((p) => p.date.startsWith(lastM))
      .filter(countedPay)
      .reduce((s, p) => s + p.amount, 0);
  const trend = lm
    ? `${cm >= lm ? '+' : ''}${Math.round(((cm - lm) / lm) * 100)}% vs last month`
    : cm
      ? `${peso(cm)} collected this month`
      : 'No collections yet this month';
  const ch = (k) =>
    ok
      .filter((p) => p.channel === k)
      .filter(countedPay)
      .reduce((s, p) => s + p.amount, 0);
  const esc_ = students.filter((s) => s.voucher === 'ESC').length,
    shs_ = students.filter((s) => s.voucher === 'SHS').length,
    unver = students.filter((s) => s.voucher && s.voucherStatus !== 'verified').length;
  const isReadOnly = role === 'parent';
  const scope =
    currentUser().branch === 'All Branches' ? 'All branches' : currentUser().branch + ' branch';
  document.getElementById('main-content').innerHTML = `
      <div class="stats-grid fade-up">
        <div class="stat-card sc-gold d1"><div class="stat-icon si-gold">${ic('dollar')}</div><div class="stat-label">Total Collections</div><div class="stat-val">${peso(totalColl)}</div><div class="stat-change ${cm >= lm ? 'sc-up' : 'sc-dn'}"><span class="${cm >= lm ? '' : 'down'}" style="display:inline-flex">${ic('trending-up')}</span> ${trend}</div></div>
        <div class="stat-card sc-navy d2"><div class="stat-icon si-navy">${ic('file-text')}</div><div class="stat-label">Outstanding Receivables</div><div class="stat-val">${peso(totalBal)}</div><div class="stat-change sc-dn">${ic('alert-triangle')} ${overdue} overdue · ${pendingAcc} pending</div></div>
        <div class="stat-card sc-green d3"><div class="stat-icon si-green">${ic('users')}</div><div class="stat-label">Enrolled Students</div><div class="stat-val">${enrolled}</div><div class="stat-change sc-neutral">S.Y. ${SY} · ${scope}</div></div>
        <div class="stat-card sc-red d4"><div class="stat-icon si-red">${ic('clipboard')}</div><div class="stat-label">Payments to Verify</div><div class="stat-val">${pendingPays.length}</div><div class="stat-change sc-neutral">${peso(pendingPays.reduce((s, p) => s + p.amount, 0))} in GCash / bank</div></div>
      </div>
      <div class="grid-2 fade-up d2">
        <div class="card">
          <div class="card-header"><div><div class="card-title">Collected vs. outstanding</div><div class="card-sub">S.Y. ${SY} · ${scope} · verified payments</div></div><div class="tab-row" role="group" aria-label="Chart period"><button class="tab-btn ${_chartMode === 'monthly' ? 'active' : ''}" aria-pressed="${_chartMode === 'monthly'}" onclick="_chartMode='monthly';renderDashboard()">Monthly</button><button class="tab-btn ${_chartMode === 'quarterly' ? 'active' : ''}" aria-pressed="${_chartMode === 'quarterly'}" onclick="_chartMode='quarterly';renderDashboard()">Quarterly</button></div></div>
          <div class="card-body">${collectionsChart()}</div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Payment Channels</div><span class="badge bg-gold">S.Y. to date</span></div>
          <div class="card-body">
            ${channelDonut(Object.fromEntries(['cash', 'gcash', 'paypal', 'bank'].map((k) => [k, { amount: ch(k), count: ok.filter((p) => p.channel === k).length }])), 'Verified collections by payment channel')}
          </div>
        </div>
      </div>
      <div class="card fade-up d2" style="margin-bottom:1rem"><div class="card-header"><div><div class="card-title">Enrollment and collection by grade and strand</div><div class="card-sub">S.Y. ${SY} · ${scope} · collected = verified payments less refunds, as a share of net fees</div></div></div>
        <div class="card-body">${gradeStrandHTML()}</div></div>
      <div class="grid-2 fade-up d3">
        <div class="card">
          <div class="card-header"><div><div class="card-title">Outstanding Accounts</div><div class="card-sub">Overdue and pending balances only · ${owing.length} account${owing.length === 1 ? '' : 's'}</div></div><button class="link-btn" onclick="navigate('receivables')">View all</button></div>
          <div class="card-body">
            ${
              owing.length
                ? `<div class="filter-bar" style="margin-bottom:.75rem">
              <div class="search-box">${ic('eye')}<label class="sr-only" for="dash-search">Search outstanding accounts</label><input id="dash-search" type="text" placeholder="Search student…" oninput="filterRows('dash-search','dash-table')"/></div>
            </div>
            <table class="data-table" id="dash-table"><caption class="sr-only">Students with overdue or pending balances</caption>
              <thead><tr><th scope="col">Student</th><th scope="col">Grade</th><th scope="col">Balance</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
              <tbody>${owing
                .slice(0, 8)
                .map(
                  (s) => `
                <tr onclick="openStudentDetail(${s.id})">
                  <td><div style="display:flex;align-items:center;gap:.45rem"><div class="stu-av">${initials(s.fname + ' ' + s.lname)}</div><div><div class="td-bold">${s.lname}, ${s.fname}</div><div class="td-muted">${s.sectionId && sectionById(s.sectionId) ? esc(sectionById(s.sectionId).name) : s.strand}</div></div></div></td>
                  <td>G${s.grade}</td>
                  <td style="font-weight:600;color:${s.balance > 10000 ? 'var(--red)' : 'var(--warn)'}">${peso(s.balance)}</td>
                  <td>${statusBadge(s.balance)}</td>
                  <td>${!isReadOnly ? `<button class="btn-primary btn-sm" onclick="event.stopPropagation();openPayment(${s.id})">Pay</button>` : ''}</td>
                </tr>`,
                )
                .join('')}
              </tbody>
            </table>${owing.length > 8 ? `<p class="td-muted" style="margin-top:.5rem">Showing the 8 largest of ${owing.length}. <button class="link-btn" onclick="navigate('receivables')">See all receivables</button></p>` : ''}`
                : '<div class="empty-state"><h3>No overdue or pending accounts</h3><p>Every student in this view is fully paid.</p></div>'
            }
          </div>
        </div>
        <div class="stack">
          <div class="card">
            <div class="card-header"><div class="card-title">Recent Activity</div></div>
            <div class="card-body-sm">
              ${
                audit
                  .slice(-5)
                  .reverse()
                  .map(
                    (a) => `
              <div class="activity-item">
                <div class="act-icon ${a.action.includes('Payment') ? 'ai-pay' : a.action.includes('enroll') ? 'ai-enroll' : a.action.includes('void') ? 'ai-alert' : 'ai-info'}">${ic(a.action.includes('Payment') ? 'dollar' : a.action.includes('enroll') ? 'user-plus' : a.action.includes('void') ? 'alert-triangle' : 'shield')}</div>
                <div><div class="act-main">${esc(a.detail)}</div><div class="act-time">${esc(a.ts)} · ${esc(a.user)}</div></div>
              </div>`,
                  )
                  .join('') || '<p class="td-muted">No activity yet.</p>'
              }
            </div>
          </div>
          <div class="card">
            <div class="card-header"><div class="card-title">Voucher Tracking</div><span class="badge bg-gold">${SY}</span></div>
            <div class="card-body">
              <div class="voucher-row"><div class="vou-label">ESC Voucher (JHS)</div><div><div class="vou-amt">₱18,500/yr</div><div class="vou-sub">${esc_} grantee${esc_ === 1 ? '' : 's'}</div></div></div>
              <div class="voucher-row"><div class="vou-label">SHS Voucher</div><div><div class="vou-amt">₱22,400/yr</div><div class="vou-sub">${shs_} grantee${shs_ === 1 ? '' : 's'}</div></div></div>
              ${unver ? `<div class="alert-box alert-warn" style="margin-top:.5rem"><p>⚠ ${unver} voucher${unver > 1 ? 's' : ''} awaiting Branch Head verification</p><small><button class="link-btn" onclick="navigate('vouchers')">Open Vouchers &amp; Grants</button></small></div>` : '<div class="alert-box alert-success" style="margin-top:.5rem"><p>✓ All vouchers verified</p></div>'}
            </div>
          </div>
        </div>
      </div>
      ${
        !isReadOnly
          ? `<div style="display:flex;gap:.65rem;flex-wrap:wrap;margin-top:.5rem" class="fade-up d4">
        ${['finance', 'branch'].includes(role) ? '<button class="btn-gold" onclick="openPaymentModal()">+ Record Payment</button>' : ''}
        ${['branch', 'registrar'].includes(role) ? `<button class="btn-primary" onclick="navigate('enroll')">+ Enroll Student</button>` : ''}
        ${role === 'branch' ? `<button class="btn-outline" onclick="navigate('timetable')">✦ AI Timetable</button><button class="btn-outline" onclick="navigate('multi-branch')">Multi-Branch View</button>` : ''}
      </div>`
          : ''
      }`;
}

function downloadCSV(name, rows) {
  if (typeof rows === 'string') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows], { type: 'text/csv' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return;
  }
  const cell = (v) => {
    v = String(v == null ? '' : v);
    if (/^[=+\-@]/.test(v)) v = "'" + v;
    return '"' + v.replace(/"/g, '""') + '"';
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }),
  );
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
// Age of a balance = days since the student's last verified payment (or since classes opened in June if none yet)
function balanceAge(s) {
  const last = (DB.get('payments') || [])
    .filter((p) => p.studentId === s.id && countedPay(p))
    .map((p) => p.date)
    .sort()
    .pop();
  const from = new Date((last || SY_KEY.slice(0, 4) + '-06-08') + 'T00:00:00');
  return Math.max(0, Math.floor((Date.now() - from.getTime()) / 86400000));
}
function renderAging() {
  const wb = (DB.get('students') || [])
    .filter(inMyBranch)
    .filter((s) => s.balance > 0)
    .map((s) => ({ ...s, age: balanceAge(s) }))
    .sort((a, b) => b.age - a.age || b.balance - a.balance);
  const B = [
    ['0–30 days', 0, 30],
    ['31–60 days', 31, 60],
    ['61–90 days', 61, 90],
    ['90+ days', 91, 1e9],
  ].map(([l, a, b]) => {
    const g = wb.filter((s) => s.age >= a && s.age <= b);
    return { l, n: g.length, v: g.reduce((t, s) => t + s.balance, 0) };
  });
  const ro = isRO();
  document.getElementById('main-content').innerHTML = `
      <div class="grid-eq fade-up">
        <div class="card"><div class="card-header"><div><div class="card-title">Aging Summary</div><div class="card-sub">Days since the last verified payment</div></div></div><div class="card-body">
          ${B.map((b, i) => `<div class="sum-row"><span class="sum-label">${b.l} · ${b.n} account${b.n === 1 ? '' : 's'}</span><span class="sum-val" style="color:${i < 2 ? 'var(--warn)' : 'var(--red)'}">${peso(b.v)}</span></div>`).join('')}
          <div class="sum-row"><span>TOTAL</span><span>${peso(wb.reduce((t, s) => t + s.balance, 0))}</span></div>
        </div></div>
        <div class="card"><div class="card-header"><div><div class="card-title">Balance by age</div><div class="card-sub">Darker = older balance</div></div></div><div class="card-body">
          ${barsSVG(
            B.map((b, i) => ({
              label: b.l,
              vals: [b.v],
              color: CH_COL.aging[i],
              tip: `${b.n} account${b.n === 1 ? '' : 's'}`,
            })),
            [{ name: 'Outstanding balance', color: CH_COL.aging[3] }],
            'Outstanding balance by days since the last verified payment',
          )}
          ${chartTable(
            'Balance by age',
            ['Age', 'Accounts', 'Balance'],
            B.map((b) => [b.l, b.n, peso(b.v)]),
          )}</div></div>
      </div>
      <div class="card fade-up d2">
        <div class="card-header"><div><div class="card-title">Accounts with a balance</div><div class="card-sub">Oldest first</div></div>${wb.length ? '<button class="btn-outline btn-sm" onclick="exportReminders()">Download reminder list (CSV)</button>' : ''}</div>
        <div class="card-body">${
          wb.length
            ? `
          <table class="data-table"><caption class="sr-only">Accounts by age of balance</caption>
            <thead><tr><th scope="col">Student</th><th scope="col">Grade</th><th scope="col">Balance</th><th scope="col">Days since last payment</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead>
            <tbody>${wb
              .map(
                (s) => `
              <tr><td class="td-bold">${esc(s.lname)}, ${esc(s.fname)}</td><td>G${s.grade}</td>
              <td style="color:${s.balance > 10000 ? 'var(--red)' : 'var(--warn)'};font-weight:600">${peso(s.balance)}</td>
              <td><span class="badge ${s.age > 60 ? 'bg-red' : 'bg-warn'}">${s.age} days</span></td>
              <td>${ro ? '' : `<button class="btn-primary btn-sm" onclick="openPayment(${s.id})">Record Payment</button>`}</td></tr>`,
              )
              .join('')}
            </tbody></table>`
            : '<div class="empty-state"><h3>No outstanding balances</h3><p>Every student is fully paid.</p></div>'
        }
        </div>
      </div>`;
}
function exportReminders() {
  const wb = (DB.get('students') || []).filter(inMyBranch).filter((s) => s.balance > 0);
  downloadCSV(
    'Payment_Reminders.csv',
    [
      [
        'Student',
        'Grade',
        'Section',
        'Guardian',
        'Contact no.',
        'Balance',
        'Days since last payment',
      ],
    ].concat(
      wb.map((s) => {
        const d = s.enrollmentDetails || {};
        return [
          `${s.lname}, ${s.fname}`,
          s.grade,
          s.section || '',
          d.guardianName || '',
          d.contact || '',
          s.balance,
          balanceAge(s),
        ];
      }),
    ),
  );
  auditLog('Report downloaded', 'students', 0, 'Payment reminder list exported');
}

// Legal / compliance
const LEGAL = {
  privacy: [
    'Privacy Policy',
    `<p>MTCGS follows the principles of the Data Privacy Act of 2012 (RA 10173): transparency, legitimate purpose, and proportionality.</p>
      <h4>What we collect</h4><ul><li>Student name, grade level, strand, branch, and enrollment details required on the school's enrollment form</li><li>Fees, payments (date, amount, channel, reference number) and balances</li><li>Staff and parent account names, emails, roles, and an audit trail of actions</li></ul>
      <h4>What we do not collect</h4><ul><li>No advertising or behavioral tracking, no device identifiers, no location, and no contacts or camera access</li><li>No data is sent to third parties, except for GCash QR payments: PayMongo, the payment processor, receives the amount, a reference number and an internal student number (no names or contact details)</li></ul>
      <h4>Why and how long</h4><p>Data is used only for enrollment, fee tracking, payment verification, and reports. Records are kept only as long as school and audit rules require.</p>
      <h4>Who can see it</h4><p>Access depends on role and branch (Patnubay and Noveleta). Parents see only their own child.</p>
      <h4>Your rights</h4><p>You may ask the school to access, correct, or delete your data, or object to its processing, through your branch office.</p>
      <p><small>This prototype stores data in your browser's local storage on this device only.</small></p>`,
  ],
  terms: [
    'Terms of Service',
    `<ul><li>Use the system only for school tasks that match your role.</li><li>Keep your password private. Do not share accounts.</li><li>Record payments accurately. You cannot verify a payment you recorded yourself.</li><li>All actions are logged for audit. Misuse may lead to loss of access and school disciplinary action.</li><li>There are no subscriptions, hidden fees, or automatic renewals. Fees shown are the school's published fees.</li><li>Downloaded reports contain private data. Store and share them only as the school permits.</li><li>The school will post any change to these terms here.</li></ul>`,
  ],
  sdk: [
    'Third-party audit',
    `<p>This system loads <b>no third-party scripts, trackers, analytics, CDNs, or web fonts</b>. Everything runs from three local files.</p><table class="data-table"><thead><tr><th scope="col">Item</th><th scope="col">Use</th><th scope="col">License</th></tr></thead><tbody><tr><td>Inline SVG icons</td><td>Interface icons</td><td>Own / Lucide-style (ISC)</td></tr><tr><td>System font stack (Inter if installed)</td><td>Text</td><td>No download. Inter is OFL if self-hosted</td></tr><tr><td>Browser APIs</td><td>Local storage, CSV export</td><td>n/a</td></tr></tbody></table>`,
  ],
  keys: [
    'Keyboard help',
    `<ul><li><b>Tab / Shift+Tab</b>: move between controls</li><li><b>Enter or Space</b>: activate buttons, menu items, and table rows</li><li><b>Escape</b>: close a dialog</li><li>Use "Skip to main content" at the top of the page to jump past the menu.</li></ul>`,
  ],
};
function openLegal(k) {
  document.getElementById('legal-title').textContent = LEGAL[k][0];
  document.getElementById('legal-body').className = 'modal-body legal-body';
  document.getElementById('legal-body').innerHTML = LEGAL[k][1];
  openModal('modal-legal');
}
// Every password box gets a show/hide button and the 15-character limit
function pwToggles() {
  document.querySelectorAll('input[type=password]:not([data-pw])').forEach((i) => {
    i.dataset.pw = '1';
    if (!['l-pwd', 'cur-pwd'].includes(i.id))
      i.maxLength = 15; /* sign-in and current-password boxes must still accept older passwords longer than 15 */
    const w = document.createElement('span');
    w.className = 'pw-wrap';
    i.parentNode.insertBefore(w, i);
    w.appendChild(i);
    w.insertAdjacentHTML(
      'beforeend',
      `<button type="button" class="pw-eye" aria-label="Show password" aria-pressed="false" onclick="togglePw(this)">${ic('eye')}</button>`,
    );
  });
}
function togglePw(b) {
  const i = b.previousElementSibling;
  const show = i.type === 'password';
  i.type = show ? 'text' : 'password';
  b.setAttribute('aria-pressed', String(show));
  b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  b.innerHTML = ic(show ? 'eye-off' : 'eye');
  i.focus();
}
// Accessibility pass: labels, alt text, keyboard focus for clickable non-buttons
function a11yPass() {
  pwToggles();
  document.querySelectorAll('img:not([alt])').forEach((i) => (i.alt = 'Uploaded document preview'));
  document
    .querySelectorAll('svg:not([aria-hidden]):not([role])')
    .forEach((s) => s.setAttribute('aria-hidden', 'true'));
  document.querySelectorAll('button:not([aria-label])').forEach((b) => {
    if (!b.textContent.trim() && b.title) b.setAttribute('aria-label', b.title);
  });
  document
    .querySelectorAll('input:not([aria-label]):not([type=hidden]),select:not([aria-label])')
    .forEach((i) => {
      if (i.labels && i.labels.length) return;
      const l = i.closest('.form-group') && i.closest('.form-group').querySelector('label');
      const t = (l && l.textContent) || i.placeholder;
      if (t) i.setAttribute('aria-label', t);
    });
  document
    .querySelectorAll(
      '.nav-item,tr[onclick],[onclick]:not(button):not(a):not(input):not(select):not(textarea):not(tr)',
    )
    .forEach((e) => {
      if (!e.hasAttribute('tabindex')) e.setAttribute('tabindex', '0');
      if (e.classList.contains('nav-item') && !e.hasAttribute('role'))
        e.setAttribute('role', 'button');
    });
}
/* Input rules, applied while typing and pasting: names keep letters, spaces, hyphens and periods; digit fields keep digits;
       every other text box drops characters that could break markup or spreadsheet exports (passwords and the sign-in box are left alone) */
const INPUT_STRIP = {
  name: /[^A-Za-zÀ-ÖØ-öø-ÿ\s.\-]/g,
  digits: /\D/g,
  text: /[<>{}\[\]$%^*=+~\\|]/g,
};
document.addEventListener(
  'input',
  (e) => {
    const el = e.target;
    if (!el || !el.dataset || el.dataset.pw) return;
    const rule =
      el.dataset.rule ||
      ((el.tagName === 'TEXTAREA' || el.type === 'text') && el.id !== 'l-email' ? 'text' : '');
    const re = INPUT_STRIP[rule];
    if (!re) return;
    const v = el.value,
      c = v.replace(re, '');
    if (c === v) return;
    const p = Math.max(
      0,
      (el.selectionStart == null ? c.length : el.selectionStart) - (v.length - c.length),
    );
    el.value = c;
    try {
      el.setSelectionRange(p, p);
    } catch (_) {}
  },
  true,
);
document.addEventListener('keydown', (e) => {
  const open = [...document.querySelectorAll('.modal-overlay.open')].pop();
  if (e.key === 'Escape' && open) {
    closeModal(open.id);
    return;
  }
  if (e.key === 'Tab' && open) {
    const f = [
      ...open.querySelectorAll(
        'button,[href],input:not([type=hidden]),select,textarea,[tabindex="0"]',
      ),
    ].filter((x) => x.offsetParent);
    if (!f.length) return;
    const a = f[0],
      z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) {
      e.preventDefault();
      z.focus();
    } else if (!e.shiftKey && document.activeElement === z) {
      e.preventDefault();
      a.focus();
    }
  }
  if (
    (e.key === 'Enter' || e.key === ' ') &&
    e.target.matches(
      '.nav-item,tr[onclick],[onclick]:not(button):not(a):not(input):not(select):not(textarea)',
    )
  ) {
    e.preventDefault();
    e.target.click();
  }
});
// One-time data migration: rename old branches, make sure the demo accounts exist, move retired roles to the five current ones
function migrateData() {
  Object.keys(DB._c).forEach((k) => {
    const v = DB._c[k];
    const n = v.replace(/"Branch 1"/g, '"Patnubay"').replace(/"Branch 2"/g, '"Noveleta"');
    if (n !== v) {
      DB._c[k] = n;
      DB._push(k, n);
    }
  });
  const users = DB.get('users');
  if (!users) return;
  [
    ['parent', 'Parent', 'Guardian', 'parent', 'Patnubay'],
    ['branch2', 'Nina', 'Salazar', 'branch', 'Noveleta'],
  ].forEach(([em, f, l, role, br]) => {
    if (!users.some((u) => u.email === em + '@mtcgs.edu.ph'))
      users.push({
        id: users.reduce((m, u) => Math.max(m, u.id || 0), 0) + 1,
        fname: f,
        lname: l,
        email: em + '@mtcgs.edu.ph',
        password: 'password',
        role,
        branch: br,
        status: 'active',
        initials: f[0] + l[0],
        ...(role === 'parent' ? { studentId: 1 } : {}),
      });
  });
  users.forEach((u) => {
    if (LEGACY_ROLE[u.role]) u.role = LEGACY_ROLE[u.role];
  });
  DB.set('users', users);
  const pend = DB.get('pending_users') || [];
  if (pend.some((u) => LEGACY_ROLE[u.role])) {
    pend.forEach((u) => {
      if (LEGACY_ROLE[u.role]) u.role = LEGACY_ROLE[u.role];
    });
    DB.set('pending_users', pend);
  }
}
