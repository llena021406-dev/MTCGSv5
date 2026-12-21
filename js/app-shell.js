'use strict';

// Auth
function showLoginLoading(user) {
  const ov = document.getElementById('login-loading-overlay');
  const txt = document.getElementById('lload-text');
  if (txt) txt.textContent = `Welcome, ${user.fname}. Preparing your dashboard…`;
  if (ov) ov.classList.add('show');
  setTimeout(() => {
    launchApp(user);
    if (ov) ov.classList.remove('show');
  }, 900);
}
// App launch
function launchApp(user) {
  document.getElementById('login-screen').classList.remove('active');
  const app = document.getElementById('app-screen');
  app.style.display = 'block';
  const initl = user.initials || user.fname[0] + user.lname[0];
  document.getElementById('sb-av').textContent = initl;
  document.getElementById('sb-name').textContent = user.fname + ' ' + user.lname;
  document.getElementById('sb-role').textContent = ROLE_LABELS[user.role] || user.role;
  document.getElementById('sb-branch-name').textContent = user.branch;
  document.getElementById('topbar-av').textContent = initl;
  buildSidebar(user.role);
  const nb = document.getElementById('notif-btn');
  if (nb) nb.style.display = user.role === 'parent' ? 'none' : '';
  loadNotifications();
  updatePendingBadge();
  navigate('dashboard');
}

// registration requests the signed-in Branch Head may approve: their own branch, or every branch for "All Branches"
function myPendingUsers() {
  const me = currentUser();
  return me && me.role === 'branch'
    ? (DB.get('pending_users') || []).filter(
        (u) => me.branch === 'All Branches' || u.branch === me.branch,
      )
    : [];
}
// red count on "User Management" so a waiting request is seen from any page
function updatePendingBadge() {
  const item = document.getElementById('nav-user-mgmt');
  if (!item) return;
  const n = myPendingUsers().length;
  let b = item.querySelector('.nav-badge');
  if (!n) {
    if (b) b.remove();
    return;
  }
  if (!b) {
    b = document.createElement('span');
    b.className = 'nav-badge red';
    item.appendChild(b);
  }
  b.textContent = n;
  b.title = `${n} registration request${n > 1 ? 's' : ''} awaiting approval`;
}
function buildSidebar(role) {
  const nav = ROLE_NAV[role] || ROLE_NAV.finance;
  document.getElementById('sidebar-nav').innerHTML = nav
    .map(
      (section) => `
        <div class="sb-section"><div class="sb-lbl">${section.s}</div>
        ${section.items
          .map(
            (item) => `
          <div class="nav-item" id="nav-${item.id}" onclick="navigate('${item.id}')" data-page="${item.id}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[item.i] || ''}</svg>
            ${item.l}${item.b ? `<span class="nav-badge">${item.b}</span>` : ''}
          </div>`,
          )
          .join('')}
        </div>`,
    )
    .join('');
}

let currentPage = '';
const PAGE_TITLES = {
  teachers: 'Teachers',
  sections: 'Sections',
  dashboard: 'Dashboard',
  'multi-branch': 'Multi-Branch Overview',
  collections: 'Collections',
  receivables: 'Accounts Receivable',
  receipts: 'Official Receipts',
  soa: 'Statement of Accounts',
  vouchers: 'Vouchers & Grants',
  discounts: 'Discounts & Scholarships',
  'daily-cash': 'Daily Cash Report',
  aging: 'Aging Receivables',
  audit: 'Audit Trail',
  students: 'Student Records',
  enroll: 'Enrollment',
  requirements: 'Requirements Checklist',
  lis: 'LIS / EBEIS Export',
  'sf-reports': 'SF Reports',
  'user-mgmt': 'User Management',
  timetable: 'AI Timetable Generator',
  profile: 'My Profile',
};

const PAGES = {
  dashboard: () => renderDashboard(),
  collections: () => renderCollections(),
  receivables: () => renderReceivables(),
  receipts: () => renderReceipts(),
  soa: () => renderSOA(),
  vouchers: () => renderVouchers(),
  discounts: () => renderDiscounts(),
  'daily-cash': () => renderDailyCash(),
  aging: () => renderAging(),
  audit: () => renderAudit(),
  students: () => renderStudents(),
  enroll: () => renderEnroll(),
  requirements: () => renderRequirements(),
  lis: () => renderLIS(),
  'sf-reports': () => renderSFReports(),
  'user-mgmt': () => renderUserMgmt(),
  timetable: () => renderTimetablePage(),
  'multi-branch': () => renderMultiBranch(),
  profile: () => renderProfile(),
  teachers: () => renderTeachers(),
  sections: () => renderSections(),
};
function navigate(page) {
  const u = currentUser();
  if (u && !allowedPages(u.role).has(page)) {
    toast('You do not have access to that page.', 'error');
    page = 'dashboard';
  }
  if (currentPage === 'enroll' && page !== 'enroll' && document.getElementById('enroll-content')) {
    captureEnrollStep();
    saveEnrollDraft();
  }
  if (
    currentPage === 'timetable' &&
    page !== 'timetable' &&
    _ttEdit &&
    _ttEdit.changes &&
    !confirm('Leave without saving your timetable changes?')
  )
    return;
  if (page !== 'timetable') _ttEdit = null;
  document.body.classList.remove('sb-open');
  currentPage = page;
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.remove('active'));
  const active = document.getElementById('nav-' + page);
  if (active) active.classList.add('active');
  document.getElementById('page-title').textContent =
    page === 'timetable' && currentUser()?.role === 'teacher'
      ? 'My Timetable'
      : PAGE_TITLES[page] || page;
  const mc = document.getElementById('main-content');
  mc.classList.remove('page-enter');
  mc.innerHTML = renderSkeleton();
  _lastNav = Date.now();
  const fn = PAGES[page];
  setTimeout(() => {
    if (!currentUser()) return; /* signed out during the skeleton delay */
    if (fn) fn();
    else
      document.getElementById('main-content').innerHTML =
        `<div class="empty-state">${ic('grid')}<h3>Page not found</h3><p>Choose a page from the menu.</p></div>`;
    void mc.offsetWidth;
    mc.classList.add('page-enter');
    a11yPass();
  }, 220);
}
function renderSkeleton() {
  return `<div class="skel-stats">${Array.from({ length: 4 })
    .map(() => `<div class="skel-stat-card"><div class="skel"></div><div class="skel"></div></div>`)
    .join('')}</div>
      <div class="skel-card">${Array.from({ length: 5 })
        .map(() => `<div class="skel skel-line"></div>`)
        .join('')}</div>`;
}

function toggleSidebar() {
  if (window.matchMedia('(max-width:900px)').matches) {
    document.body.classList.toggle('sb-open');
    return;
  }
  document.body.classList.toggle('sb-collapsed');
}

// Notifications
// Notifications can be global (no forRole) or targeted (e.g. at the Branch Head of a specific branch)
function notifVisible(n, u) {
  if (!n.forRole) return true;
  if (!u) return false;
  if (n.forRole !== u.role) return false;
  if (
    n.forBranch &&
    n.forBranch !== 'All Branches' &&
    u.branch !== n.forBranch &&
    u.branch !== 'All Branches'
  )
    return false;
  return true;
}
function notifyBranchHead(branch, msg) {
  if (!branch) return;
  DB.push('notifications', {
    id: DB.nextId('notifications'),
    msg,
    type: 'info',
    read: false,
    ts: now(),
    forRole: 'branch',
    forBranch: branch,
  });
  loadNotifications();
}
function loadNotifications() {
  const u = currentUser();
  if (u && u.role === 'parent') return; /* guardians have no notifications */
  const notifs = (DB.get('notifications') || []).filter((n) => notifVisible(n, u));
  const unread = notifs.filter((n) => !n.read);
  const dot = document.querySelector('.notif-dot');
  if (dot) dot.style.display = unread.length ? '' : 'none';
  const list = document.getElementById('notif-list');
  if (!list) return;
  if (!notifs.length) {
    list.innerHTML =
      '<div style="padding:1rem;text-align:center;color:var(--text-3);font-size:13px">No notifications</div>';
    return;
  }
  list.innerHTML = notifs
    .slice()
    .reverse()
    .map(
      (n) =>
        `<div class="notif-item${n.read ? '' : ' notif-unread'}"><div class="notif-msg">${n.forRole ? '👤 ' : ''}${n.msg}</div><div class="notif-time">${n.ts}</div></div>`,
    )
    .join('');
}
function toggleNotif() {
  const d = document.getElementById('notif-dropdown');
  d.style.display = d.style.display === 'none' ? 'block' : 'none';
}
function markAllRead(e) {
  e.stopPropagation();
  const u = currentUser();
  DB.set(
    'notifications',
    (DB.get('notifications') || []).map((n) => (notifVisible(n, u) ? { ...n, read: true } : n)),
  );
  loadNotifications();
  document.getElementById('notif-dropdown').style.display = 'none';
}
document.addEventListener('click', (e) => {
  const btn = document.getElementById('notif-btn');
  const drop = document.getElementById('notif-dropdown');
  if (drop && btn && !btn.contains(e.target) && drop.style.display !== 'none')
    drop.style.display = 'none';
});
