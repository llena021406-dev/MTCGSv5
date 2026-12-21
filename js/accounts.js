'use strict';

// ACCOUNTS: login, guardians, passwords, access
const safeUser = (u) => {
  if (!u) return u;
  const { pwHash, pwSalt, password, ...r } = u;
  return r;
};
const fullName = (u) => `${u.fname} ${u.lname}`.trim();
// Pages each role may open: the menu items of the role plus My Profile. Everything else is refused.
const allowedPages = (role) =>
  new Set((ROLE_NAV[role] || []).flatMap((s) => s.items.map((i) => i.id)).concat('profile'));
const LOCK_AFTER = 5,
  LOCK_MIN = 5;

const NAME_OK = (v) => /^[A-Za-zÀ-ÖØ-öø-ÿ\s.\-]+$/.test(v) && /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(v);
const EMAIL_OK = (v) => /^[^\s@<>()]+@[^\s@<>()]+\.[A-Za-z]{2,}$/.test(v);
const PHONE_OK = (v) => /^09\d{9}$/.test(v);
async function doLogin() {
  const id = document.getElementById('l-email').value.trim().toLowerCase();
  const pwd = document.getElementById('l-pwd').value;
  const btn = document.getElementById('l-btn');
  const err = document.getElementById('l-pwd-err');
  document.querySelectorAll('.form-error').forEach((e) => e.classList.remove('show'));
  if (!id) {
    document.getElementById('l-email-err').classList.add('show');
    return;
  }
  if (!pwd) {
    err.textContent = 'Please enter your password';
    err.classList.add('show');
    return;
  }
  if (btn.classList.contains('loading')) return;
  btn.textContent = 'Signing in…';
  btn.classList.add('loading');
  const fail = (msg) => {
    btn.textContent = 'Sign in to System';
    btn.classList.remove('loading');
    err.textContent = msg;
    err.classList.add('show');
  };
  try {
    // the server checks the password and locks the account after repeated wrong tries
    const r = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, password: pwd }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return fail(d.error || 'Sign-in failed');
    await DB.sync();
    prepareData();
    await (_secReady || Promise.resolve());
    const u = (DB.get('users') || []).find((x) => x.id === d.user.id) || d.user;
    SESSION.user = safeUser(u);
    auditLog('User signed in', 'users', u.id, `${fullName(u)} (${ROLE_LABELS[u.role] || u.role})`);
    btn.textContent = 'Sign in to System';
    btn.classList.remove('loading');
    if (u.mustChange) showForcedPasswordChange();
    else showLoginLoading(SESSION.user);
  } catch (e) {
    fail(e.message || 'Sign-in failed');
  }
}
// First sign-in with a temporary password: nothing else opens until a new password is set
function showForcedPasswordChange() {
  const u = currentUser();
  openForm(
    'Set your own password',
    `<p>Welcome, ${esc(u.fname)}. You signed in with a temporary password. Choose your own password to continue.</p>
        <div class="form-group" style="margin-top:.75rem"><label class="form-label" for="fc-p1">New password</label><input type="password" class="form-input" id="fc-p1" autocomplete="new-password" aria-describedby="fc-rules" maxlength="15"></div>
        <div class="form-group"><label class="form-label" for="fc-p2">Confirm new password</label><input type="password" class="form-input" id="fc-p2" autocomplete="new-password" maxlength="15"></div>
        <p class="td-muted" id="fc-rules">8–15 characters, with an uppercase letter, a lowercase letter and a number.</p><div id="fc-msg" role="alert"></div>`,
    [
      ['Sign out', 'btn-outline', 'cancelForcedChange()'],
      ['Save and continue', 'btn-primary', 'submitForcedChange()'],
    ],
  );
  document.getElementById('modal-form').dataset.locked = '1';
  pwToggles();
}
function cancelForcedChange() {
  document.getElementById('modal-form').dataset.locked = '';
  closeModal('modal-form');
  performLogout(true);
}
async function submitForcedChange() {
  const p1 = document.getElementById('fc-p1').value,
    p2 = document.getElementById('fc-p2').value,
    msg = document.getElementById('fc-msg');
  const bad = (t) => {
    msg.innerHTML = `<div class="alert-box alert-danger"><p>${t}</p></div>`;
  };
  if (!SEC.strong(p1)) return bad(SEC.RULE);
  if (p1 !== p2) return bad('The two passwords do not match.');
  const me = (DB.get('users') || []).find((x) => x.id === currentUser().id);
  if (await SEC.verify(p1, me)) return bad('Choose a password different from the temporary one.');
  await SEC.setPassword(me.id, p1, false);
  SESSION.user = { ...currentUser(), mustChange: false };
  auditLog('Password changed', 'users', me.id, `${fullName(me)} replaced the temporary password`);
  document.getElementById('modal-form').dataset.locked = '';
  closeModal('modal-form');
  toast('Password saved.');
  showLoginLoading(currentUser());
}
/* one staff account per email: an email on a staff account or a pending request can't be used again.
       Deleting an account frees its emails, so staff who left can register again when they come back.
       Guardian accounts don't count: a teacher may also be a parent at the school. */
function emailInUse(email, { pendingId, userId } = {}) {
  const e = String(email || '')
    .trim()
    .toLowerCase();
  if (!e) return false;
  return (
    (DB.get('users') || []).some(
      (u) =>
        u.id !== userId &&
        u.role !== 'parent' &&
        [u.email, u.personalEmail].some((x) => (x || '').toLowerCase() === e),
    ) ||
    (DB.get('pending_users') || []).some(
      (p) => p.id !== pendingId && (p.email || '').toLowerCase() === e,
    )
  );
}
async function doRegister() {
  const errEl = document.getElementById('r-err');
  const show = (t) => {
    errEl.textContent = t;
    errEl.style.display = 'block';
    errEl.classList.add('show');
  };
  if (!document.getElementById('r-consent')?.checked)
    return show('Please tick the box to confirm you have read the Privacy Policy and Terms.');
  const v = (id) => document.getElementById(id).value.trim();
  const fname = v('r-fname'),
    lname = v('r-lname'),
    email = v('r-email').toLowerCase(),
    role = v('r-role'),
    branch = v('r-branch'),
    pwd = document.getElementById('r-pwd').value,
    pwd2 = document.getElementById('r-pwd2').value;
  errEl.style.display = 'none';
  if (!fname || !lname || !email || !role || !branch || !pwd)
    return show('Please fill in all fields');
  if (!NAME_OK(fname) || !NAME_OK(lname))
    return show('Names may contain letters, spaces, hyphens and periods only.');
  if (!EMAIL_OK(email)) return show('Enter a valid personal email address.');
  if (/@mtcgs\.edu\.ph$/.test(email))
    return show(
      'Use your own personal email. The school issues your @mtcgs.edu.ph email after approval.',
    );
  if (!ROLE_LABELS[role] || role === 'parent') return show('Choose a staff role.');
  if (!SEC.strong(pwd)) return show(SEC.RULE);
  if (pwd !== pwd2) return show('Passwords do not match');
  const btn = document.getElementById('r-btn');
  btn.textContent = 'Submitting…';
  btn.classList.add('loading');
  // nobody is signed in yet, so the server saves the request and tells the Branch Head
  const r = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fname, lname, email, role, branch, password: pwd }),
  }).catch(() => null);
  const d = r ? await r.json().catch(() => ({})) : {};
  if (!r || !r.ok) {
    btn.textContent = 'Submit Registration Request';
    btn.classList.remove('loading');
    return show(d.error || 'Could not reach the portal server. Please try again.');
  }
  btn.textContent = 'Submit Registration Request';
  btn.classList.remove('loading');
  toast(`Registration submitted. ${fname}, the ${branch} Branch Head will review your request.`);
  showScreen('login-screen');
}
// Approval issues the official school email used to sign in; the personal email from the request is kept for contact
function approveUser(pid) {
  const u = myPendingUsers().find((x) => x.id === pid);
  if (!u) return;
  if (emailInUse(u.email, { pendingId: pid })) {
    toast(
      `${u.email} already belongs to an account. Reject this request, or delete the old account first.`,
      'error',
    );
    return;
  }
  const login = schoolEmail(u.fname + ' ' + u.lname, DB.get('users') || []);
  const personal = /@mtcgs\.edu\.ph$/i.test(u.email || '') ? '' : u.email || '';
  const uid = DB.nextId('users');
  DB.tx(() => {
    DB.push('users', {
      id: uid,
      fname: u.fname,
      lname: u.lname,
      email: login,
      personalEmail: personal,
      pwHash: u.pwHash,
      pwSalt: u.pwSalt,
      role: LEGACY_ROLE[u.role] || u.role,
      branch: u.branch,
      status: 'active',
      initials: (u.fname[0] + u.lname[0]).toUpperCase(),
      createdAt: new Date().toISOString(),
    });
    DB.delete('pending_users', pid);
    auditLog(
      'User approved',
      'users',
      pid,
      `${u.fname} ${u.lname} (${ROLE_LABELS[u.role] || u.role}) approved; school email ${login} issued`,
    );
  });
  loadPendingUsers();
  closeModal('modal-users');
  openForm(
    'Account approved',
    `<div class="alert-box alert-success"><p>✓ ${esc(u.fname)} ${esc(u.lname)} can now sign in</p></div>
        <div class="sum-row"><span class="sum-label">School email (portal login)</span><span class="sum-val mono">${esc(login)}</span></div>
        ${
          personal
            ? `<div class="sum-row"><span class="sum-label">Personal email on file</span><span class="sum-val">${esc(personal)}</span></div><div id="welcome-mail" aria-live="polite" style="margin-top:.6rem"></div>`
            : `<p class="td-muted" style="margin-top:.6rem">No personal email on file: give ${esc(u.fname)} the school email yourself. They sign in with it and the password they chose when registering.</p>`
        }`,
    [['Done', 'btn-primary', "closeModal('modal-form');navigate('user-mgmt')"]],
  );
  if (personal) sendWelcomeEmail(uid);
}
// The portal server emails the approval letter (school email + a short welcome). If it can't, the letter is offered to send by hand.
async function sendWelcomeEmail(uid) {
  const box = () => document.getElementById('welcome-mail');
  const u = (DB.get('users') || []).find((x) => x.id === uid);
  if (!u || !u.personalEmail || !box()) return;
  if (u.welcomeSentAt) {
    box().innerHTML = `<div class="alert-box alert-success"><p>✓ Welcome letter already sent to ${esc(u.personalEmail)}</p></div>`;
    return;
  }
  box().innerHTML = `<div class="alert-box alert-info"><p>Sending the welcome letter to ${esc(u.personalEmail)}…</p></div>`;
  let r;
  try {
    const res = await fetch('/api/mail/welcome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: u.personalEmail,
        name: fullName(u),
        schoolEmail: u.email,
        role: ROLE_LABELS[u.role] || u.role,
        branch: u.branch,
        approvedBy: fullName(currentUser()),
      }),
    });
    r = await res.json().catch(() => ({}));
    if (!res.ok) r = { sent: false, error: r.error || `The portal server answered ${res.status}.` };
  } catch {
    r = {
      sent: false,
      error:
        location.protocol === 'file:'
          ? 'This page was opened as a file, so it cannot reach the portal server. Open it with start.bat.'
          : 'The portal server is not running. Start it with start.bat.',
    };
  }
  if (r.sent) {
    DB.update('users', uid, { welcomeSentAt: new Date().toISOString() });
    auditLog(
      'Welcome email sent',
      'users',
      uid,
      `Approval letter with ${u.email} sent to ${u.personalEmail}`,
    );
  }
  const el = box();
  if (!el) return;
  window.__welcome = r.text ? r : null;
  el.innerHTML = r.sent
    ? `<div class="alert-box alert-success"><p>✓ Welcome letter sent to ${esc(u.personalEmail)}</p></div>`
    : `<div class="alert-box alert-warn"><p>The welcome letter was not sent. ${esc(r.error || '')}</p></div>
        <div class="row-actions" style="margin-top:.5rem">${r.text ? `<a class="btn-outline btn-sm" style="text-decoration:none" href="${esc(`mailto:${encodeURIComponent(r.to)}?subject=${encodeURIComponent(r.subject)}&body=${encodeURIComponent(r.text)}`)}">Open in email app</a><button type="button" class="btn-outline btn-sm" onclick="copyWelcomeLetter()">Copy letter</button>` : ''}<button type="button" class="btn-outline btn-sm" onclick="sendWelcomeEmail(${uid})">Try again</button></div>`;
}
function copyWelcomeLetter() {
  const m = window.__welcome;
  if (m)
    navigator.clipboard.writeText(m.text).then(
      () => toast(`Letter copied. Paste it into an email to ${m.to}.`),
      () => toast('Could not copy. Use "Open in email app" instead.', 'error'),
    );
}

// Log out: always confirmed; unsaved enrollment drafts are cleared only after the user confirms
function doLogout() {
  const u = currentUser();
  if (!u) return;
  const draft = DB.get('enroll_draft_' + u.id);
  openForm(
    'Log out?',
    `<p>Are you sure you want to log out of MTCGS?</p>${draft ? `<div class="alert-box alert-warn" style="margin-top:.75rem"><p>Your enrollment draft for ${esc((draft.data['en-fname'] || '') + ' ' + (draft.data['en-lname'] || '')).trim() || 'a new student'} will be cleared.</p></div>` : ''}`,
    [
      ['Cancel', 'btn-outline', "closeModal('modal-form')"],
      ['Confirm Logout', 'btn-danger', "closeModal('modal-form');performLogout()"],
    ],
  );
}
function performLogout(silent) {
  const u = currentUser();
  if (u) {
    if (!silent) auditLog('User signed out', 'users', u.id, fullName(u));
    DB.remove('enroll_draft_' + u.id);
  }
  SESSION.user = null;
  // end the server session after the last writes above are saved, then forget the loaded records
  DB._q = DB._q.then(() =>
    fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(
      () => {},
    ),
  );
  DB._c = {};
  DB._at = 0;
  enrollData = {};
  enrollStep = 1;
  _ttDraft = null;
  _ttEdit = null;
  currentPage = '';
  document.getElementById('app-screen').style.display = 'none';
  document.getElementById('login-loading-overlay')?.classList.remove('show');
  document.body.classList.remove('sb-open');
  showScreen('login-screen');
  const b = document.getElementById('l-btn');
  b.textContent = 'Sign in to System';
  b.classList.remove('loading');
  document.getElementById('l-email').value = '';
  document.getElementById('l-pwd').value = '';
}

// Guardian accounts
const guardianUsername = (lname, lrn) =>
  String(lname)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '') + String(lrn);
const guardianStudents = (gid) => getStudents().filter((s) => s.guardianId === gid);
const getGuardians = () => (DB.get('users') || []).filter((u) => u.role === 'parent');
function splitName(full, fallbackLast) {
  const p = String(full || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!p.length) return { fname: 'Guardian', lname: fallbackLast || '' };
  if (p.length === 1) return { fname: p[0], lname: fallbackLast || '' };
  return { fname: p.slice(0, -1).join(' '), lname: p[p.length - 1] };
}
// Builds the record only; the caller saves it inside its own transaction. Password hash is prepared beforehand (async).
function guardianRecord(
  { name, relationship, contact, email, studentLname, lrn, branch },
  hash,
  users,
) {
  const n = splitName(name, studentLname);
  let username = guardianUsername(studentLname, lrn);
  let k = 2;
  while (users.some((u) => (u.username || '') === username))
    username = guardianUsername(studentLname, lrn) + '-' + k++;
  const id = users.reduce((m, u) => Math.max(m, Number(u.id) || 0), 0) + 1;
  return {
    id,
    role: 'parent',
    fname: n.fname,
    lname: n.lname,
    username,
    email: '',
    personalEmail: email || '',
    relationship: relationship || '',
    contact: contact || '',
    branch,
    status: 'active',
    initials: (n.fname[0] + (n.lname[0] || '')).toUpperCase(),
    pwHash: hash.hash,
    pwSalt: hash.salt,
    mustChange: true,
    createdAt: new Date().toISOString(),
  };
}
function credentialsHTML(list) {
  return (
    list
      .map(
        (c) => `<div class="cred-card"><div class="cred-title">${esc(c.title)}</div>
        <div class="sum-row"><span class="sum-label">Username</span><span class="sum-val mono">${esc(c.username)}</span></div>
        <div class="sum-row"><span class="sum-label">Temporary password</span><span class="sum-val mono">${esc(c.password)}</span></div></div>`,
      )
      .join('') +
    `<p class="td-muted" style="margin-top:.5rem">Shown only once and never stored in readable form. The guardian must choose a new password at first sign-in.</p>`
  );
}
function printCredentials(list) {
  printDoc(
    'Guardian account',
    docHead('GUARDIAN ACCOUNT', 'Confidential') +
      list
        .map(
          (c) =>
            `<h2>${esc(c.title)}</h2><div class="kv"><div><span>Website</span><span>${esc(location.origin && location.origin !== 'null' ? location.origin : 'MTCGS portal')}</span></div><div><span>Username</span><strong>${esc(c.username)}</strong></div><div><span>Temporary password</span><strong>${esc(c.password)}</strong></div><div><span>Linked student(s)</span><span>${esc(c.students || '')}</span></div></div>`,
        )
        .join('') +
      '<p class="note">Sign in with the username and temporary password, then choose your own password. Keep this slip private.</p>',
  );
}
async function resetUserPassword(uid) {
  const u = (DB.get('users') || []).find((x) => x.id === uid);
  if (!u) return;
  if (
    !confirm(
      `Issue a new temporary password for ${fullName(u)}? Their current password stops working and they must choose a new one at next sign-in.`,
    )
  )
    return;
  const pw = SEC.randomPassword();
  await SEC.setPassword(uid, pw, true);
  DB.update('users', uid, { failed: 0, lockUntil: null });
  auditLog(
    'Password reset',
    'users',
    uid,
    `Temporary password issued for ${fullName(u)} by ${fullName(currentUser())}`,
  );
  const c = [
    {
      title: fullName(u) + (u.role === 'parent' ? ' (guardian)' : ''),
      username: u.username || u.email,
      password: pw,
      students:
        u.role === 'parent'
          ? guardianStudents(u.id)
              .map((s) => s.fname + ' ' + s.lname)
              .join(', ')
          : '',
    },
  ];
  window.__lastCreds = c;
  openForm('Temporary password', credentialsHTML(c), [
    ['Print slip', 'btn-outline', 'printCredentials(window.__lastCreds)'],
    [
      'Done',
      'btn-primary',
      "window.__lastCreds=null;closeModal('modal-form');navigate(currentPage)",
    ],
  ]);
}
async function changePassword() {
  const cur = document.getElementById('cur-pwd')?.value,
    p1 = document.getElementById('new-pwd')?.value,
    p2 = document.getElementById('new-pwd2')?.value;
  const me = (DB.get('users') || []).find((u) => u.id === currentUser().id);
  if (!(await SEC.verify(cur || '', me))) {
    toast('Your current password is incorrect.', 'error');
    return;
  }
  if (!SEC.strong(p1)) {
    toast(SEC.RULE, 'error');
    return;
  }
  if (p1 !== p2) {
    toast('The new passwords do not match.', 'error');
    return;
  }
  await SEC.setPassword(me.id, p1, false);
  ['cur-pwd', 'new-pwd', 'new-pwd2'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  auditLog('Password changed', 'users', me.id, `${fullName(me)} changed password`);
  toast('Password updated.');
}
function deactivateUser(uid) {
  const u = (DB.get('users') || []).find((x) => x.id === uid);
  if (!u) return;
  if (
    u.role === 'parent' &&
    guardianStudents(uid).length &&
    !confirm(
      `${fullName(u)} is the guardian of ${guardianStudents(uid)
        .map((s) => s.fname + ' ' + s.lname)
        .join(', ')}. They will not be able to sign in. Continue?`,
    )
  )
    return;
  if (!confirm(`Deactivate ${fullName(u)}?`)) return;
  DB.update('users', uid, { status: 'inactive' });
  auditLog(
    'User deactivated',
    'users',
    uid,
    `${fullName(u)} deactivated by ${fullName(currentUser())}`,
  );
  navigate('user-mgmt');
}
// for staff who left: the record stays for history but can never sign in, and its emails are freed for a comeback
const deletable = (me, u) =>
  u.status === 'inactive' &&
  u.role !== 'parent' &&
  u.id !== me.id &&
  (me.branch === 'All Branches' || u.branch === me.branch);
function deleteUser(uid) {
  const me = currentUser();
  const u = (DB.get('users') || []).find((x) => x.id === uid);
  if (!u || me.role !== 'branch' || !deletable(me, u)) return;
  if (
    !confirm(
      `Delete ${fullName(u)}'s account? This can't be undone.\n\n${u.email}${u.personalEmail ? ` and ${u.personalEmail}` : ''} become free, so ${u.fname} can register again if they come back. Their past activity stays in the audit trail.`,
    )
  )
    return;
  DB.tx(() => {
    DB.update('users', uid, {
      status: 'deleted',
      deletedAt: new Date().toISOString(),
      formerEmail: u.email,
      formerPersonalEmail: u.personalEmail || '',
      email: '',
      personalEmail: '',
      pwHash: null,
      pwSalt: null,
    });
    auditLog(
      'User deleted',
      'users',
      uid,
      `${fullName(u)} (${u.email}) deleted by ${fullName(me)}; emails freed`,
    );
  });
  toast(`${fullName(u)}'s account was deleted.`);
  navigate('user-mgmt');
}
function reactivateUser(uid) {
  const u = (DB.get('users') || []).find((x) => x.id === uid);
  if (!u) return;
  DB.update('users', uid, { status: 'active' });
  auditLog(
    'User reactivated',
    'users',
    uid,
    `${fullName(u)} reactivated by ${fullName(currentUser())}`,
  );
  navigate('user-mgmt');
}
const userStatus = (u) =>
  u.status !== 'active'
    ? 'inactive'
    : u.lockUntil && Date.now() < u.lockUntil
      ? 'locked'
      : !u.pwHash
        ? 'no-password'
        : u.mustChange
          ? 'must-change'
          : 'active';
const USTATUS = {
  active: 'Active',
  inactive: 'Inactive',
  locked: 'Locked',
  ['no-password']: 'Needs password',
  ['must-change']: 'Temporary password',
};

function renderUserMgmt() {
  const me = currentUser();
  const users = (DB.get('users') || []).filter(
    (u) =>
      u.status !== 'deleted' &&
      (me.branch === 'All Branches' || u.branch === me.branch || u.branch === 'All Branches'),
  );
  const pending = myPendingUsers();
  const can = me.role === 'branch';
  document.getElementById('main-content').innerHTML = `
      ${pending.length ? `<div class="alert-box alert-warn fade-up" style="margin-bottom:1rem"><p>⚠ ${pending.length} registration${pending.length > 1 ? 's' : ''} awaiting approval</p>${can ? `<small><button class="link-btn" onclick="openModal('modal-users');loadPendingUsers()">Review now</button></small>` : ''}</div>` : ''}
      <div class="stats-grid fade-up">
        <div class="stat-card sc-navy"><div class="stat-label">Staff &amp; teachers</div><div class="stat-val">${users.filter((u) => u.role !== 'parent').length}</div></div>
        <div class="stat-card sc-gold"><div class="stat-label">Guardian accounts</div><div class="stat-val">${users.filter((u) => u.role === 'parent').length}</div></div>
        <div class="stat-card sc-red"><div class="stat-label">Need attention</div><div class="stat-val">${users.filter((u) => ['locked', 'no-password'].includes(userStatus(u))).length}</div><div class="stat-change sc-neutral">locked or without password</div></div>
        <div class="stat-card sc-green"><div class="stat-label">Inactive</div><div class="stat-val">${users.filter((u) => u.status !== 'active').length}</div></div>
      </div>
      <div class="card fade-up d2"><div class="card-header"><div class="card-title">User accounts</div>${can && pending.length ? `<button class="btn-primary btn-sm" onclick="openModal('modal-users');loadPendingUsers()">Review pending (${pending.length})</button>` : ''}</div>
      <div class="card-body">${dataTable('usr', {
        rows: users.map((u) => ({ ...safeUser(u), _st: userStatus(u) })),
        caption: 'User accounts',
        placeholder: 'Search name, username or email…',
        search: (u) =>
          `${u.fname} ${u.lname} ${u.username || ''} ${u.email || ''} ${u.personalEmail || ''}`,
        filters: [
          {
            k: 'role',
            label: 'Role',
            opts: Object.entries(ROLE_LABELS).map(([k, l]) => [
              k,
              l === 'Parent / Student' ? 'Guardian' : l,
            ]),
            get: (u) => u.role,
          },
          { k: 'status', label: 'Status', opts: Object.entries(USTATUS), get: (u) => u._st },
          ...(me.branch === 'All Branches'
            ? [
                {
                  k: 'branch',
                  label: 'Branch',
                  opts: [
                    ['Patnubay', 'Patnubay'],
                    ['Noveleta', 'Noveleta'],
                    ['All Branches', 'All branches'],
                  ],
                  get: (u) => u.branch,
                },
              ]
            : []),
        ],
        cols: [
          {
            h: 'Name',
            v: (u) =>
              `<div class="stu-cell"><div class="stu-av">${esc(u.initials || initials(fullName(u)))}</div><div><div class="td-bold">${esc(fullName(u))}</div>${
                u.role === 'parent'
                  ? `<div class="td-muted">${
                      guardianStudents(u.id)
                        .map((s) => esc(s.fname + ' ' + s.lname))
                        .join(', ') || 'no linked student'
                    }</div>`
                  : ''
              }</div></div>`,
          },
          {
            h: 'Portal login',
            v: (u) => `<span class="mono">${esc(u.username || u.email)}</span>`,
          },
          {
            h: 'Personal email',
            v: (u) => (u.personalEmail ? esc(u.personalEmail) : '<span class="td-muted">—</span>'),
          },
          { h: 'Role', v: (u) => roleChip(u.role) },
          { h: 'Branch', v: (u) => `<span class="td-muted">${esc(u.branch)}</span>` },
          { h: 'Status', v: (u) => chip('ustatus', u._st, USTATUS[u._st]) },
          {
            h: 'Last sign-in',
            v: (u) =>
              `<span class="td-muted">${u.lastLogin ? esc(new Date(u.lastLogin).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })) : '—'}</span>`,
          },
          {
            h: '<span class="sr-only">Actions</span>',
            label: false,
            v: (u) =>
              can && u.id !== me.id
                ? `<div class="row-actions">${u.status === 'active' ? `<button class="btn-outline btn-sm" onclick="resetUserPassword(${u.id})">Reset password</button><button class="btn-danger btn-sm" onclick="deactivateUser(${u.id})">Deactivate</button>` : `<button class="btn-outline btn-sm" onclick="reactivateUser(${u.id})">Reactivate</button>${deletable(me, u) ? `<button class="btn-danger btn-sm" onclick="deleteUser(${u.id})">Delete</button>` : ''}`}</div>`
                : '',
          },
        ],
      })}</div></div>`;
}

// Guardian dashboard: one card per child, money explained line by line; no notifications
function renderParentDashboard() {
  const u = currentUser();
  const kids = guardianStudents(u.id);
  const refunds = getRefunds();
  document.getElementById('main-content').innerHTML = !kids.length
    ? '<div class="empty-state"><h3>No student linked yet</h3><p>Ask the school office to link your account to your child.</p></div>'
    : `
      <div class="guardian-head fade-up"><div><div class="g-hello">Hello, ${esc(u.fname)}</div><div class="td-muted">${kids.length} student${kids.length > 1 ? 's' : ''} linked to your account · S.Y. ${SY}</div></div>
        <div class="g-total"><span class="td-muted">Total balance due</span><strong>${peso(kids.reduce((t, s) => t + s.balance, 0))}</strong></div></div>
      ${kids
        .map((s) => {
          const L = ledger(s);
          const sec = sectionById(s.sectionId);
          const ref = refunds.filter((r) => r.studentId === s.id);
          const open = ref.find((r) => r.status === 'eligible');
          const pays = (DB.get('payments') || [])
            .filter((p) => p.studentId === s.id)
            .slice()
            .reverse();
          return `<section class="card g-card fade-up d2" aria-labelledby="g-${s.id}">
        <div class="card-header"><div><h2 class="card-title" id="g-${s.id}">${esc(s.fname)} ${esc(s.lname)}</h2><div class="chips" style="margin-top:.3rem">${gradeChip(s.grade)} ${sectionChip(sec)} <span class="td-muted">LRN ${esc(s.lrn)}</span></div></div>
          <div class="g-bal ${L.excess ? 'is-excess' : L.balance ? '' : 'is-paid'}"><span>${L.excess ? 'Excess payment' : 'Outstanding balance'}</span><strong>${peso(L.excess || L.balance)}</strong></div></div>
        <div class="card-body">
          ${open ? `<div class="alert-box alert-info g-refund" role="note"><p>Refund available: ${peso(open.amount)}</p><small>Your payments are more than ${esc(s.fname)}'s fees after ${esc(open.reason.toLowerCase())}. You may claim this refund at the ${esc(s.branch)} finance office. Recorded ${esc(new Date(open.createdAt).toLocaleDateString('en-PH', { dateStyle: 'medium' }))}.</small></div>` : ''}
          ${L.voucherPending ? `<div class="alert-box alert-warn" style="margin-bottom:.75rem"><p>${esc(s.voucher)} voucher pending</p><small>${peso(L.voucherPending)} will be deducted once the Branch Head approves it.</small></div>` : ''}
          <dl class="g-lines">
            <div><dt>Total tuition and fees</dt><dd>${peso(L.gross)}</dd></div>
            <div><dt>Discount${s.discount && s.discount !== 'none' ? ' (' + esc(DISCOUNT_LABEL[s.discount]) + ')' : ''}</dt><dd>${L.discount ? '− ' + peso(L.discount) : '—'}</dd></div>
            <div><dt>Approved voucher${L.voucher ? ' (' + esc(s.voucher) + ')' : ''}</dt><dd>${L.voucher ? '− ' + peso(L.voucher) : '—'}</dd></div>
            <div class="g-sub"><dt>Amount due for the year</dt><dd>${peso(L.net)}</dd></div>
            <div><dt>Total payments made</dt><dd>${peso(L.paid)}</dd></div>
            ${L.pendingPay ? `<div><dt>Payments being verified</dt><dd class="td-muted">${peso(L.pendingPay)}</dd></div>` : ''}
            ${L.refunded ? `<div><dt>Refunds received</dt><dd>${peso(L.refunded)}</dd></div>` : ''}
            <div class="g-final"><dt>${L.excess ? 'Excess payment (refundable)' : 'Outstanding balance'}</dt><dd>${peso(L.excess || L.balance)}</dd></div>
          </dl>
          ${L.balance > 0 ? `<div class="row-actions g-pay-actions"><button class="btn-primary" onclick="GcashQr.open(${s.id})">Pay with GCash</button><button class="btn-primary" onclick="PaypalPay.open(${s.id})">Pay with PayPal</button></div>` : ''}
          <details class="g-hist"><summary>Payment history (${pays.length})</summary>
            ${pays.length ? `<ul class="g-pay">${pays.map((p) => `<li><span><strong>${peso(p.amount)}</strong> · ${channelChip(p.channel)}<br><span class="td-muted">${esc(p.date)} · OR ${esc(p.orNum)}</span></span>${chip('pstatus', pStatus(p), { verified: 'Verified', pending: 'Being verified', void: 'Voided' }[pStatus(p)])}</li>`).join('')}</ul>` : '<p class="td-muted">No payments yet.</p>'}
          </details>
          <div class="g-reqs"><h3>Enrollment requirements</h3><ul class="g-pay">${REQS.map(
            ([k, l]) => {
              const r = reqOf(s, k),
                at = (r.file && r.file.uploadedAt) || r.updatedAt;
              return `<li><span><strong>${esc(l)}</strong><br><span class="td-muted">${r.file ? 'Uploaded ' + esc(new Date(at).toLocaleDateString('en-PH', { dateStyle: 'medium' })) : 'Not uploaded yet'}</span></span><span class="row-actions">${chip('req', r.status, REQ_LABEL[r.status] || 'Pending')}${r.file ? `<button class="btn-outline btn-sm" onclick="openStoredFile('${r.file.id}')" aria-label="Preview ${esc(l)}">${ic('eye')} Preview</button>` : ''}</span></li>`;
            },
          ).join('')}</ul></div>
          <div class="row-actions" style="margin-top:.75rem"><button class="btn-outline btn-sm" onclick="printSOA(${s.id})">Print statement of account</button></div>
        </div></section>`;
        })
        .join('')}`;
}
