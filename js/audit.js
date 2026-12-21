'use strict';

/* Audit trail
       Entries are append-only and chained: each stores a fingerprint of itself plus the previous entry,
       so an edited or deleted entry breaks the chain and the page reports it. No screen can edit or delete entries. */
function cyrb(str, seed) {
  let h1 = 0xdeadbeef ^ seed,
    h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
const auditHash = (prev, e) => {
  const s = [
    prev,
    e.id,
    e.at || e.ts,
    e.action,
    e.table,
    e.recordId,
    e.user,
    e.role || '',
    e.detail,
  ].join('§');
  return cyrb(s, 1) + cyrb(s, 7);
};
function auditLog(action, table, recordId, detail) {
  const u = currentUser();
  const list = DB.get('audit') || [];
  const prev = list.length ? list[list.length - 1].hash || '' : '';
  const e = {
    id: list.reduce((m, x) => Math.max(m, x.id || 0), 0) + 1,
    ts: now(),
    at: new Date().toISOString(),
    action,
    table,
    recordId,
    user: u ? fullName(u) : 'System',
    userId: u ? u.id : null,
    role: u ? u.role : 'system',
    branch: u ? u.branch : '',
    detail: String(detail || ''),
  };
  e.prev = prev;
  e.hash = auditHash(prev, e);
  list.push(e);
  DB.set('audit', list);
  if (!u || u.role === 'branch' || u.role === 'parent') return;
  const msg = `${action}: ${detail}`;
  if (u.branch === 'All Branches') {
    notifyBranchHead('Patnubay', msg);
    notifyBranchHead('Noveleta', msg);
  } else if (u.branch) notifyBranchHead(u.branch, msg);
}
function sealAudit() {
  // one-time: entries from older versions get fingerprints so later changes can be detected
  const list = DB.get('audit') || [];
  if (!list.length || list.every((e) => e.hash)) return;
  let prev = '';
  list.forEach((e) => {
    if (!e.role) {
      const u = (DB.get('users') || []).find((x) => fullName(x) === e.user);
      e.role = u ? u.role : 'system';
    }
    e.prev = prev;
    e.hash = auditHash(prev, e);
    prev = e.hash;
  });
  DB.set('audit', list);
}
function verifyAudit() {
  const list = DB.get('audit') || [];
  let prev = '';
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.prev !== prev || auditHash(prev, e) !== e.hash)
      return { ok: false, at: i, entry: e, count: list.length };
    prev = e.hash;
  }
  return { ok: true, count: list.length };
}
function auditCategory(a) {
  a = String(a).toLowerCase();
  return /sign|locked/.test(a)
    ? 'Login'
    : /refund/.test(a)
      ? 'Refund'
      : /voucher/.test(a)
        ? 'Voucher'
        : /payment|or |or$|receipt|void/.test(a)
          ? 'Payment'
          : /removed|deleted/.test(a)
            ? 'Removal'
            : /requirement/.test(a)
              ? 'Requirement'
              : /timetable|section|teacher|schedule/.test(a)
                ? 'Timetable'
                : /enrolled|guardian|student/.test(a)
                  ? 'Enrollment'
                  : /password|user|account|approved|deactivated|reactivated/.test(a)
                    ? 'Account'
                    : /report|printed|downloaded|soa|export/.test(a)
                      ? 'Report'
                      : 'Other';
}
const MODULE_LABEL = {
  payments: 'Payments',
  students: 'Students',
  users: 'Accounts',
  timetables: 'Timetable',
  refunds: 'Refunds',
  sections: 'Sections',
  teachers: 'Teachers',
  reports: 'Reports',
};
const auditDate = (e) => (e.at ? e.at.slice(0, 10) : '');
function renderAudit() {
  const me = currentUser();
  let list = (DB.get('audit') || []).slice().reverse();
  if (me.role === 'teacher')
    list = list.filter(
      (e) => e.userId === me.id || e.user === fullName(me),
    ); /* teachers see only their own activity */
  const v = verifyAudit();
  const users = [...new Set(list.map((e) => e.user))].sort();
  document.getElementById('main-content').innerHTML = `
      <div class="alert-box ${v.ok ? 'alert-success' : 'alert-danger'} fade-up" style="margin-bottom:1rem"><p>${v.ok ? `✓ Integrity check passed: all ${v.count} entries are unchanged and in order.` : `⚠ Integrity check failed at entry #${esc(v.entry.id)} (${esc(v.entry.action)}). An entry was changed or removed outside the system.`}</p><small>Audit entries cannot be edited or deleted from any screen.</small></div>
      <div class="card fade-up d2"><div class="card-header"><div><div class="card-title">${me.role === 'teacher' ? 'My activity log' : 'Audit trail'}</div><div class="card-sub">All system changes, logged per RA 10173 (Data Privacy Act)</div></div><button class="btn-outline btn-sm" onclick="dtExport('aud','mtcgs-audit.csv')">Export shown (CSV)</button></div>
      <div class="card-body">${dataTable('aud', {
        rows: list,
        caption: 'Audit entries',
        size: 25,
        placeholder: 'Search action, detail, user…',
        search: (e) => `${e.action} ${e.detail} ${e.user} ${e.table} ${e.recordId}`,
        filters: [
          { k: 'user', label: 'User', opts: users.map((u) => [u, u]), get: (e) => e.user },
          {
            k: 'role',
            label: 'Role',
            opts: Object.entries(ROLE_LABELS).concat([['system', 'System']]),
            get: (e) => e.role || 'system',
          },
          {
            k: 'cat',
            label: 'Action',
            opts: Object.keys(CHIP_MAP.acat).map((k) => [k, k]),
            get: (e) => auditCategory(e.action),
          },
          { k: 'mod', label: 'Module', opts: Object.entries(MODULE_LABEL), get: (e) => e.table },
          { k: 'from', label: 'From', type: 'date', test: (e, v) => auditDate(e) >= v },
          { k: 'to', label: 'To', type: 'date', test: (e, v) => auditDate(e) && auditDate(e) <= v },
        ],
        cols: [
          {
            h: 'When',
            v: (e) =>
              `<span class="td-muted">${esc(e.at ? new Date(e.at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : e.ts)}</span>`,
          },
          {
            h: 'User',
            v: (e) =>
              `<div class="td-bold">${esc(e.user)}</div>${e.role && e.role !== 'system' ? roleChip(e.role) : '<span class="td-muted">System</span>'}`,
          },
          { h: 'Action', v: (e) => chip('acat', auditCategory(e.action), e.action) },
          { h: 'Detail', v: (e) => esc(e.detail) },
          {
            h: 'Record',
            v: (e) =>
              `<span class="td-muted">${esc(MODULE_LABEL[e.table] || e.table)} #${esc(e.recordId)}</span>`,
          },
        ],
        csv: {
          h: ['Time', 'User', 'Role', 'Action', 'Category', 'Detail', 'Module', 'Record'],
          v: (e) => [
            e.at || e.ts,
            e.user,
            e.role || '',
            e.action,
            auditCategory(e.action),
            e.detail,
            MODULE_LABEL[e.table] || e.table,
            e.recordId,
          ],
        },
      })}</div></div>`;
}
