'use strict';

// Toasts: success / error messages
function toast(msg, kind) {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const t = document.createElement('div');
  t.className = 'toast toast-' + (kind || 'ok');
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(
    () => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 300);
    },
    kind === 'error' ? 6000 : 3500,
  );
}

// Category colours: one palette, the same value always gets the same colour everywhere
const PAL = 12;
const CHIP_MAP = {
  role: { finance: 3, registrar: 1, branch: 0, teacher: 10, parent: 6 },
  channel: { cash: 2, gcash: 1, bank: 9 },
  voucher: { ESC: 5, SHS: 0, '': 11, none: 11 },
  vstatus: { approved: 2, pending: 3, rejected: 6, none: 11 },
  discount: { sibling: 4, alumni: 1, employee: 9, honor: 3, none: 11 },
  strand: {
    JHS: 0,
    STEM: 1,
    ABM: 3,
    HUMSS: 4,
    TVL: 10,
    'TVL - Home Economics': 10,
    'TVL - ICT / Arts and Design': 5,
    'Arts & Design': 8,
  },
  batch: { morning: 3, afternoon: 8 },
  grade: { 7: 2, 8: 1, 9: 5, 10: 0, 11: 9, 12: 6 },
  acat: {
    Login: 11,
    Payment: 2,
    Enrollment: 1,
    Removal: 6,
    Voucher: 5,
    Timetable: 8,
    Account: 0,
    Report: 10,
    Requirement: 3,
    Refund: 4,
    Other: 9,
  },
  pstatus: { verified: 2, pending: 3, void: 6 },
  req: { pending: 11, submitted: 3, completed: 2 },
  conflict: { teacher: 6, room: 9, homeroom: 8, unassigned: 3 },
  refst: { eligible: 4, released: 2, cancelled: 11 },
  ustatus: { active: 2, inactive: 11, locked: 6, 'no-password': 3, 'must-change': 5 },
};
const hashIdx = (v) => {
  let h = 0;
  for (const c of String(v)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % PAL;
};
function chip(kind, value, label) {
  const m = CHIP_MAP[kind] || {};
  const key = value == null ? '' : String(value);
  const i = m[key] != null ? m[key] : kind === 'strand' && /TVL/.test(key) ? 10 : hashIdx(key);
  return `<span class="tg c${i}">${esc(label != null ? label : value)}</span>`;
}
const strandKey = (s) =>
  !s
    ? 'JHS'
    : /STEM/i.test(s)
      ? 'STEM'
      : /ABM/i.test(s)
        ? 'ABM'
        : /HUMSS/i.test(s)
          ? 'HUMSS'
          : /ICT|Arts/i.test(s)
            ? 'TVL - ICT / Arts and Design'
            : /TVL|Home/i.test(s)
              ? 'TVL - Home Economics'
              : s;
const CHANNEL_LABEL = { cash: 'Cash', gcash: 'GCash', paypal: 'PayPal', bank: 'Bank transfer' };
const DISCOUNT_LABEL = {
  sibling: 'Sibling',
  alumni: 'Alumni',
  employee: 'Employee relative',
  honor: 'Honor scholar',
  none: 'None',
};
const roleChip = (r) =>
  chip(
    'role',
    r,
    ROLE_LABELS[r] || String(r).replace(/^./, (c) => c.toUpperCase()),
  ); /* older audit entries may name a role that no longer exists */
const channelChip = (c) => chip('channel', c, CHANNEL_LABEL[c] || c);
const gradeChip = (g) => chip('grade', g, 'Grade ' + g);
const batchChip = (b) => chip('batch', b, BATCHES[b] ? BATCHES[b].label.replace(' batch', '') : b);
const sectionChip = (s) =>
  s ? chip('section', s.name, s.name) : '<span class="td-muted">—</span>';
const discountChip = (d) => chip('discount', d || 'none', DISCOUNT_LABEL[d || 'none'] || d);
const voucherChip = (v, st) =>
  v
    ? chip('voucher', v, v + (st && st !== 'approved' ? ' · ' + st : ''))
    : chip('voucher', 'none', 'None');

// Reusable data table: search + filters + pagination, state survives live refresh
const TBL = {},
  TBLCFG = {};
function dataTable(id, cfg) {
  TBLCFG[id] = cfg;
  const st = (TBL[id] = TBL[id] || { q: '', f: {}, page: 1, size: cfg.size || 10, sort: '' });
  const bar = `<div class="dt-bar">
        <div class="search-box">${ic('eye')}<label class="sr-only" for="dtq-${id}">Search</label><input id="dtq-${id}" type="search" placeholder="${esc(cfg.placeholder || 'Search…')}" value="${esc(st.q)}" oninput="dtInput('${id}',this.value)" autocomplete="off"></div>
        ${(cfg.filters || [])
          .map((f) =>
            f.type === 'date'
              ? `<label class="dt-date"><span>${esc(f.label)}</span><input type="date" id="dtf-${id}-${f.k}" value="${esc(st.f[f.k] || '')}" onchange="dtSet('${id}','${f.k}',this.value)"></label>`
              : `<label class="sr-only" for="dtf-${id}-${f.k}">${esc(f.label)}</label><select class="filter-sel" id="dtf-${id}-${f.k}" onchange="dtSet('${id}','${f.k}',this.value)"><option value="">${esc(f.label)}: all</option>${f.opts.map(([v, l]) => `<option value="${esc(v)}" ${String(st.f[f.k] || '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`,
          )
          .join('')}
        <label class="sr-only" for="dto-${id}">Sort order</label><select class="filter-sel" id="dto-${id}" onchange="dtSet('${id}','sort',this.value)">${[
          ['', 'Sort: default'],
          ['new', 'Newest first'],
          ['old', 'Oldest first'],
        ]
          .map(
            ([v, l]) =>
              `<option value="${v}" ${(st.sort || '') === v ? 'selected' : ''}>${l}</option>`,
          )
          .join('')}</select>
        ${Object.values(st.f).some(Boolean) || st.q ? `<button class="link-btn" onclick="dtReset('${id}')">Clear filters</button>` : ''}
        ${cfg.tools || ''}
      </div>`;
  return `<div class="dt" id="dt-${id}">${bar}<div class="dt-body" id="dtb-${id}">${dtBody(id)}</div></div>`;
}
function dtRows(id) {
  const st = TBL[id],
    cfg = TBLCFG[id];
  const q = st.q.trim().toLowerCase();
  const out = cfg.rows.filter(
    (r) =>
      (!q || cfg.search(r).toLowerCase().includes(q)) &&
      (cfg.filters || []).every((f) => {
        const v = st.f[f.k];
        if (!v) return true;
        return f.test ? f.test(r, v) : String(f.get(r)) === String(v);
      }),
  );
  if (!st.sort) return out;
  // record date = the first ISO date the row carries (logged, saved, created, enrolled, paid…); id breaks ties
  const key = (r) =>
    [
      r.at,
      r.savedAt,
      r.createdAt,
      r.enrolledAt,
      r.voucherAppliedAt,
      r.removedAt,
      r.ts,
      r.date,
    ].find((x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x)) || '';
  const s = out
    .map((r, i) => [key(r), Number(r.id) || 0, i, r])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1] || a[2] - b[2]))
    .map((x) => x[3]);
  return st.sort === 'new' ? s.reverse() : s;
}
function dtBody(id) {
  const st = TBL[id],
    cfg = TBLCFG[id];
  const rows = dtRows(id);
  const pages = Math.max(1, Math.ceil(rows.length / st.size));
  if (st.page > pages) st.page = pages;
  const from = (st.page - 1) * st.size;
  const view = rows.slice(from, from + st.size);
  const nums = [];
  for (let p = 1; p <= pages; p++)
    if (p === 1 || p === pages || Math.abs(p - st.page) <= 1) nums.push(p);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  return `<div class="table-scroll"><table class="data-table"><caption class="sr-only">${esc(cfg.caption || 'Records')}</caption>
        <thead><tr>${cfg.cols.map((c) => `<th scope="col"${c.cls ? ` class="${c.cls}"` : ''}>${c.h}</th>`).join('')}</tr></thead>
        <tbody>${view.map((r) => `<tr${cfg.rowAttr ? ' ' + cfg.rowAttr(r) : ''}>${cfg.cols.map((c) => `<td${c.cls ? ` class="${c.cls}"` : ''}${c.label !== false ? ` data-label="${esc(String(c.h).replace(/<[^>]+>/g, ''))}"` : ''}>${c.v(r)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cfg.cols.length}" class="dt-empty">${esc(rows.length || !cfg.rows.length ? cfg.empty || 'No records yet.' : 'No records match the search or filters.')}</td></tr>`}</tbody>
        ${cfg.foot ? `<tfoot>${cfg.foot(rows)}</tfoot>` : ''}</table></div>
        <div class="dt-pager"><span class="td-muted">${rows.length ? `Showing ${from + 1}–${from + view.length} of ${rows.length}` : '0 records'}${rows.length !== cfg.rows.length ? ` (filtered from ${cfg.rows.length})` : ''}</span>
          <div class="dt-pages">${pages > 1 ? `<button class="btn-outline btn-sm" ${st.page <= 1 ? 'disabled' : ''} onclick="dtSet('${id}','page',${st.page - 1})" aria-label="Previous page">‹</button>${nums.map((p) => (p === '…' ? '<span class="td-muted">…</span>' : `<button class="btn-sm ${p === st.page ? 'btn-primary' : 'btn-outline'}" ${p === st.page ? 'aria-current="page"' : ''} onclick="dtSet('${id}','page',${p})">${p}</button>`)).join('')}<button class="btn-outline btn-sm" ${st.page >= pages ? 'disabled' : ''} onclick="dtSet('${id}','page',${st.page + 1})" aria-label="Next page">›</button>` : ''}
            <label class="sr-only" for="dts-${id}">Rows per page</label><select class="filter-sel" id="dts-${id}" onchange="dtSet('${id}','size',+this.value)">${[10, 25, 50, 100].map((n) => `<option value="${n}" ${n === st.size ? 'selected' : ''}>${n} / page</option>`).join('')}</select></div></div>`;
}
let _dtTimer = null;
function dtInput(id, v) {
  TBL[id].q = v;
  TBL[id].page = 1;
  clearTimeout(_dtTimer);
  _dtTimer = setTimeout(() => dtRefresh(id), 120);
}
function dtSet(id, k, v) {
  const st = TBL[id];
  if (k === 'page') st.page = v;
  else if (k === 'size') {
    st.size = v;
    st.page = 1;
  } else if (k === 'sort') {
    st.sort = v;
    st.page = 1;
  } else {
    st.f[k] = v;
    st.page = 1;
  }
  dtRefresh(id);
  const bar = document.querySelector(`#dt-${id} .dt-bar`);
  if (bar && k !== 'page' && k !== 'size') {
    const has = Object.values(st.f).some(Boolean) || st.q;
    const lb = bar.querySelector('.link-btn');
    if (has && !lb)
      bar.insertAdjacentHTML(
        'beforeend',
        `<button class="link-btn" onclick="dtReset('${id}')">Clear filters</button>`,
      );
    if (!has && lb) lb.remove();
  }
}
function dtReset(id) {
  TBL[id] = { q: '', f: {}, page: 1, size: TBL[id].size, sort: TBL[id].sort || '' };
  const el = document.getElementById('dt-' + id);
  if (el) el.outerHTML = dataTable(id, TBLCFG[id]);
}
function dtRefresh(id) {
  const b = document.getElementById('dtb-' + id);
  if (b) b.innerHTML = dtBody(id);
}
function dtExport(id, name) {
  const cfg = TBLCFG[id];
  const rows = dtRows(id);
  const plain = (h) => {
    const t = document.createElement('div');
    t.innerHTML = String(h ?? '');
    return t.textContent.trim();
  };
  const csv = cfg.csv || {
    h: cfg.cols.filter((c) => c.label !== false).map((c) => plain(c.h)),
    v: (r) => cfg.cols.filter((c) => c.label !== false).map((c) => plain(c.v(r))),
  };
  downloadCSV(name, [csv.h].concat(rows.map(csv.v)));
}

// Printing: documents print from a clean frame sized for A4 or Letter, never the app screen
const PRINT_CSS = `@page{size:auto;margin:14mm 12mm}
      *{box-sizing:border-box}body{margin:0;font:10.5pt/1.45 Arial,Helvetica,sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .doc{max-width:186mm;margin:0 auto;position:relative}
      .doc-head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #3E1568;padding-bottom:6pt;margin-bottom:10pt;gap:10pt}
      .doc-school{font:700 14pt Georgia,serif;color:#3E1568}.doc-sub{font-size:9pt;color:#444}
      .doc-title{font:700 12pt Georgia,serif;text-align:right}.doc-meta{font-size:9pt;text-align:right;color:#333}
      h2{font:700 11.5pt Georgia,serif;margin:12pt 0 5pt;color:#3E1568}
      table{width:100%;border-collapse:collapse;margin:4pt 0 8pt;page-break-inside:auto}tr{page-break-inside:avoid}
      th,td{border:1px solid #999;padding:3.5pt 5pt;text-align:left;vertical-align:top;font-size:9.5pt}
      th{background:#EEE7F7;font-weight:700}
      td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
      .kv{display:grid;grid-template-columns:repeat(2,1fr);gap:2pt 16pt;margin:4pt 0 8pt}.kv div{display:flex;justify-content:space-between;border-bottom:1px dotted #bbb;padding:2pt 0}
      .tot td{font-weight:700;background:#F6F2FB}
      .sig{display:flex;gap:30pt;margin-top:26pt}.sig div{flex:1;border-top:1px solid #333;padding-top:3pt;font-size:9pt;text-align:center}
      .note{font-size:8.5pt;color:#444;margin-top:8pt}
      .doc>.watermark{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-22deg);font:800 72pt Georgia,serif;letter-spacing:8pt;color:rgba(62,21,104,.09);white-space:nowrap;z-index:0;pointer-events:none}
      .doc>*{position:relative;z-index:1}
      .ttx{width:100%;border-collapse:collapse}.ttx th,.ttx td{text-align:center;font-size:8.5pt;padding:3pt}.ttx thead th{background:#3E1568;color:#fff}
      .ttx-sub{display:block;font-weight:700}.ttx-t{display:block;font-size:7.5pt;color:#444}.ttx-brk td{background:#eee;font-weight:700}
      .ttx-flag{background:#F7EACB}.ttx-rhgp{background:#EFE9FB}.ttx-conf{background:#FDE2E2}.ttx-room{display:block;font-size:7pt;color:#555}
      .ttx-head{display:flex;justify-content:space-between}.ttx-title{font:700 13pt Georgia,serif;color:#3E1568}.ttx-meta{font-size:9pt}.ttx-note{font-size:8pt;color:#444}
      .badge,.tg,button,.no-print{display:none!important}
      .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}`;
function docHead(title, meta) {
  return `<div class="doc-head"><div><div class="doc-school">Mother Theresa Colegio Group of Schools</div><div class="doc-sub">MTCGS · ${esc(currentUser() && currentUser().branch !== 'All Branches' ? currentUser().branch + ' branch' : 'All branches')} · S.Y. ${SY}</div></div><div><div class="doc-title">${esc(title)}</div><div class="doc-meta">${meta || ''}</div></div></div>`;
}
function printDoc(title, bodyHtml, opts = {}) {
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true');
  f.tabIndex = -1;
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(f);
  const d = f.contentDocument;
  d.open();
  d.write(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body><div class="doc">${opts.watermark ? `<div class="watermark" aria-hidden="true">${esc(opts.watermark)}</div>` : ''}${bodyHtml}</div></body></html>`,
  );
  d.close();
  window.__lastPrint = { title, html: bodyHtml, watermark: opts.watermark || null };
  setTimeout(() => {
    try {
      f.contentWindow.focus();
      f.contentWindow.print();
    } catch (e) {}
    setTimeout(() => f.remove(), 1500);
  }, 300);
}

function seedData() {
  if (DB.get('seeded')) return;
  DB.set('users', [
    {
      id: 1,
      fname: 'Maria',
      lname: 'Santos',
      email: 'finance@mtcgs.edu.ph',
      password: 'password',
      role: 'finance',
      branch: 'Patnubay',
      status: 'active',
      initials: 'MS',
    },
    {
      id: 2,
      fname: 'Jose',
      lname: 'Reyes',
      email: 'registrar@mtcgs.edu.ph',
      password: 'password',
      role: 'registrar',
      branch: 'Patnubay',
      status: 'active',
      initials: 'JR',
    },
    {
      id: 3,
      fname: 'Ana',
      lname: 'Cruz',
      email: 'branch@mtcgs.edu.ph',
      password: 'password',
      role: 'branch',
      branch: 'Patnubay',
      status: 'active',
      initials: 'AC',
    },
    {
      id: 5,
      fname: 'Juan',
      lname: 'Torres',
      email: 'teacher@mtcgs.edu.ph',
      password: 'password',
      role: 'teacher',
      branch: 'Patnubay',
      status: 'active',
      initials: 'JT',
    },
  ]);
  DB.set('students', [
    {
      id: 1,
      lrn: '100234567890',
      fname: 'Ana',
      lname: 'Mabasa',
      grade: '11',
      section: 'STEM-A',
      strand: 'STEM',
      branch: 'Patnubay',
      sy: SY_KEY,
      status: 'enrolled',
      balance: 12400,
      voucher: 'SHS',
      voucherAmt: 22400,
      discount: 'none',
    },
    {
      id: 2,
      lrn: '100234567891',
      fname: 'Carlo',
      lname: 'Reyes',
      grade: '12',
      section: 'ABM-A',
      strand: 'ABM',
      branch: 'Patnubay',
      sy: SY_KEY,
      status: 'enrolled',
      balance: 8750,
      voucher: 'SHS',
      voucherAmt: 22400,
      discount: 'none',
    },
    {
      id: 3,
      lrn: '100234567892',
      fname: 'Diana',
      lname: 'Lim',
      grade: '11',
      section: 'HUMSS-A',
      strand: 'HUMSS',
      branch: 'Patnubay',
      sy: SY_KEY,
      status: 'enrolled',
      balance: 6200,
      voucher: 'SHS',
      voucherAmt: 22400,
      discount: 'sibling',
    },
    {
      id: 4,
      lrn: '100234567893',
      fname: 'Ramon',
      lname: 'Santos',
      grade: '10',
      section: '10-A',
      strand: 'JHS',
      branch: 'Patnubay',
      sy: SY_KEY,
      status: 'enrolled',
      balance: 3500,
      voucher: 'ESC',
      voucherAmt: 18500,
      discount: 'none',
    },
    {
      id: 5,
      lrn: '100234567894',
      fname: 'Frances',
      lname: 'Garcia',
      grade: '12',
      section: 'AD-A',
      strand: 'Arts & Design',
      branch: 'Patnubay',
      sy: SY_KEY,
      status: 'enrolled',
      balance: 15000,
      voucher: 'SHS',
      voucherAmt: 22400,
      discount: 'none',
    },
    {
      id: 6,
      lrn: '100234567895',
      fname: 'Kevin',
      lname: 'Villanueva',
      grade: '7',
      section: '7-A',
      strand: 'JHS',
      branch: 'Patnubay',
      sy: SY_KEY,
      status: 'enrolled',
      balance: 0,
      voucher: 'ESC',
      voucherAmt: 18500,
      discount: 'none',
    },
    {
      id: 7,
      lrn: '100234567896',
      fname: 'Sophia',
      lname: 'Tan',
      grade: '9',
      section: '9-B',
      strand: 'JHS',
      branch: 'Noveleta',
      sy: SY_KEY,
      status: 'enrolled',
      balance: 2200,
      voucher: 'ESC',
      voucherAmt: 18500,
      discount: 'alumni',
    },
    {
      id: 8,
      lrn: '100234567897',
      fname: 'Miguel',
      lname: 'Flores',
      grade: '11',
      section: 'TVL-A',
      strand: 'TVL',
      branch: 'Patnubay',
      sy: SY_KEY,
      status: 'enrolled',
      balance: 4800,
      voucher: 'SHS',
      voucherAmt: 22400,
      discount: 'honor',
    },
  ]);
  DB.set('payments', [
    {
      id: 1,
      studentId: 1,
      studentName: 'Mabasa, Ana',
      amount: 14500,
      channel: 'cash',
      type: 'tuition',
      orNum: '2025-05-1821',
      date: '2025-05-22',
      notes: 'Partial payment May',
      branch: 'Patnubay',
      by: 'Maria Santos',
    },
    {
      id: 2,
      studentId: 6,
      studentName: 'Villanueva, Kevin',
      amount: 5000,
      channel: 'gcash',
      type: 'enrollment',
      orNum: '2025-05-1820',
      date: '2025-05-22',
      notes: 'Upon enrollment fee',
      branch: 'Patnubay',
      by: 'Maria Santos',
    },
    {
      id: 3,
      studentId: 2,
      studentName: 'Reyes, Carlo',
      amount: 8000,
      channel: 'bank',
      type: 'tuition',
      orNum: '2025-05-1819',
      date: '2025-05-21',
      notes: '',
      branch: 'Patnubay',
      by: 'Maria Santos',
    },
    {
      id: 4,
      studentId: 4,
      studentName: 'Santos, Ramon',
      amount: 3500,
      channel: 'cash',
      type: 'misc',
      orNum: '2025-05-1818',
      date: '2025-05-21',
      notes: 'Miscellaneous fees',
      branch: 'Patnubay',
      by: 'Maria Santos',
    },
  ]);
  DB.set('audit', [
    {
      id: 1,
      action: 'Payment posted',
      table: 'payments',
      recordId: 1,
      user: 'Maria Santos',
      ts: 'May 22, 10:42 AM',
      detail: 'OR #2025-05-1821 - ₱14,500 - Mabasa, Ana',
    },
    {
      id: 2,
      action: 'Student enrolled',
      table: 'students',
      recordId: 6,
      user: 'Jose Reyes',
      ts: 'May 22, 9:15 AM',
      detail: 'Villanueva, Kevin - Grade 7',
    },
    {
      id: 3,
      action: 'OR voided',
      table: 'payments',
      recordId: 0,
      user: 'Maria Santos',
      ts: 'May 21, 4:58 PM',
      detail: 'OR #2025-05-1817 - voided after approval',
    },
  ]);
  DB.set('pending_users', [
    {
      id: 101,
      fname: 'Teresa',
      lname: 'Macaraeg',
      email: 't.macaraeg@mtcgs.edu.ph',
      role: 'registrar',
      branch: 'Noveleta',
      password: 'password123',
      ts: '2025-05-21',
    },
  ]);
  DB.set('timetables', []);
  DB.set('notifications', [
    {
      id: 1,
      msg: 'Garcia, Frances - balance ₱15,000 overdue 62 days',
      type: 'alert',
      read: false,
      ts: 'May 22, 8:00 AM',
    },
    {
      id: 2,
      msg: '14 students pending voucher verification',
      type: 'info',
      read: false,
      ts: 'May 22, 7:30 AM',
    },
    {
      id: 3,
      msg: 'New registration request: Teresa Macaraeg',
      type: 'info',
      read: false,
      ts: 'May 21, 4:00 PM',
    },
  ]);
  DB.set('seeded', true);
}
