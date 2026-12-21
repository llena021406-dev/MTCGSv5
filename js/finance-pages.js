'use strict';

// FINANCE PAGES (search · filters · pagination)
const GRADE_OPTS = [7, 8, 9, 10, 11, 12].map((g) => [g, 'Grade ' + g]);
const sectionOpts = () => mySections().map((s) => [s.id, `G${s.grade} - ${s.name}`]);
const stuName = (s) =>
  `<div class="stu-cell"><div class="stu-av">${esc(initials(s.fname + ' ' + s.lname))}</div><div><div class="td-bold">${esc(s.lname)}, ${esc(s.fname)}</div><div class="td-muted">${esc(s.lrn)}</div></div></div>`;
const stuSearch = (s) => `${s.lname} ${s.fname} ${s.lrn} ${s.section || ''}`;
const isRO = () => ['parent', 'teacher'].includes(currentUser().role);
const STATUS_OPTS = [
  ['overdue', 'Overdue'],
  ['pending', 'Pending'],
  ['paid', 'Fully paid'],
  ['excess', 'Excess payment'],
];
const statFilter = { k: 'status', label: 'Status', opts: STATUS_OPTS, get: (s) => statusKey(s) };
const gradeFilter = { k: 'grade', label: 'Grade', opts: GRADE_OPTS, get: (s) => s.grade };
const sectionFilter = () => ({
  k: 'section',
  label: 'Section',
  opts: sectionOpts(),
  get: (s) => s.sectionId,
});
const monthOpts = (list) =>
  [...new Set(list.map((p) => (p.date || '').slice(0, 7)).filter(Boolean))]
    .sort()
    .reverse()
    .map((m) => [
      m,
      new Date(m + '-01T00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' }),
    ]);

function renderCollections() {
  const pays = (DB.get('payments') || []).filter(inMyBranch).slice().reverse();
  const ok = pays.filter(countedPay);
  const sum = (a) => a.reduce((t, p) => t + p.amount, 0);
  document.getElementById('main-content').innerHTML = `
      <div class="stats-grid fade-up">
        <div class="stat-card sc-gold"><div class="stat-icon si-gold">${ic('dollar')}</div><div class="stat-label">Total collected (verified)</div><div class="stat-val">${peso(sum(ok))}</div></div>
        <div class="stat-card sc-navy"><div class="stat-icon si-navy">${ic('briefcase')}</div><div class="stat-label">Cash</div><div class="stat-val">${peso(sum(ok.filter((p) => p.channel === 'cash')))}</div></div>
        <div class="stat-card sc-green"><div class="stat-icon si-green">${ic('activity')}</div><div class="stat-label">GCash</div><div class="stat-val">${peso(sum(ok.filter((p) => p.channel === 'gcash')))}</div></div>
        <div class="stat-card sc-blue"><div class="stat-icon si-blue">${ic('trending-up')}</div><div class="stat-label">Bank transfer</div><div class="stat-val">${peso(sum(ok.filter((p) => p.channel === 'bank')))}</div><div class="stat-change sc-neutral">${pays.filter((p) => p.status === 'pending').length} awaiting verification</div></div>
      </div>
      <div class="card fade-up d2"><div class="card-header"><div class="card-title">Payments</div>
        <div class="row-actions">${['finance', 'branch'].includes(currentUser().role) ? `<button class="btn-primary btn-sm" onclick="openPaymentModal()">+ Record payment</button>` : ''}<button class="btn-outline btn-sm" onclick="dtExport('pay','mtcgs-payments.csv')">Export shown (CSV)</button></div></div>
      <div class="card-body">${dataTable('pay', {
        rows: pays,
        caption: 'Payments',
        placeholder: 'Search OR #, student, reference…',
        search: (p) => `${p.orNum} ${p.studentName} ${p.ref || ''} ${p.by}`,
        filters: [
          {
            k: 'channel',
            label: 'Channel',
            opts: [
              ['cash', 'Cash'],
              ['gcash', 'GCash'],
              ['paypal', 'PayPal'],
              ['bank', 'Bank transfer'],
            ],
            get: (p) => p.channel,
          },
          {
            k: 'status',
            label: 'Status',
            opts: [
              ['verified', 'Verified'],
              ['pending', 'Pending'],
              ['void', 'Voided'],
            ],
            get: pStatus,
          },
          {
            k: 'type',
            label: 'Type',
            opts: [
              ['tuition', 'Tuition'],
              ['misc', 'Miscellaneous'],
              ['enrollment', 'Upon enrollment'],
            ],
            get: (p) => p.type,
          },
          {
            k: 'month',
            label: 'Month',
            opts: monthOpts(pays),
            get: (p) => (p.date || '').slice(0, 7),
          },
        ],
        cols: [
          { h: 'OR #', v: (p) => `<span class="td-bold">${esc(p.orNum)}</span>` },
          { h: 'Date', v: (p) => esc(p.date) },
          { h: 'Student', v: (p) => esc(p.studentName) },
          {
            h: 'Amount',
            cls: 'n',
            v: (p) =>
              `<span style="font-weight:600;${p.status === 'void' ? 'text-decoration:line-through;color:var(--text-3)' : ''}">${peso(p.amount)}</span>`,
          },
          { h: 'Channel', v: (p) => channelChip(p.channel) },
          { h: 'Reference', v: (p) => `<span class="td-muted">${esc(p.ref || '—')}</span>` },
          {
            h: 'Status',
            v: (p) =>
              chip(
                'pstatus',
                pStatus(p),
                { verified: 'Verified', pending: 'Pending', void: 'Voided' }[pStatus(p)],
              ),
          },
          { h: 'Recorded by', v: (p) => `<span class="td-muted">${esc(p.by)}</span>` },
          {
            h: '<span class="sr-only">Actions</span>',
            label: false,
            v: (p) =>
              `<div class="row-actions"><button class="btn-icon" onclick="showOR(${p.id})" title="View receipt" aria-label="View receipt ${esc(p.orNum)}">${ic('printer')}</button>${p.status === 'pending' && ['finance', 'branch'].includes(currentUser().role) && p.byId !== currentUser().id ? `<button class="btn-gold btn-sm" onclick="verifyPayment(${p.id})">Verify</button>` : ''}</div>`,
          },
        ],
        csv: {
          h: ['OR #', 'Date', 'Student', 'Amount', 'Channel', 'Reference', 'Status', 'Recorded by'],
          v: (p) => [
            p.orNum,
            p.date,
            p.studentName,
            p.amount,
            CHANNEL_LABEL[p.channel],
            p.ref || '',
            pStatus(p),
            p.by,
          ],
        },
      })}</div></div>`;
}
function renderReceivables() {
  const all = getStudents().filter(inMyBranch);
  const wb = all.filter((s) => s.balance > 0).sort((a, b) => b.balance - a.balance);
  document.getElementById('main-content').innerHTML = `
      <div class="stats-grid fade-up">
        <div class="stat-card sc-red"><div class="stat-icon si-red">${ic('alert-triangle')}</div><div class="stat-label">Total receivables</div><div class="stat-val">${peso(wb.reduce((t, s) => t + s.balance, 0))}</div></div>
        <div class="stat-card sc-navy"><div class="stat-icon si-navy">${ic('users')}</div><div class="stat-label">Accounts with balance</div><div class="stat-val">${wb.length}</div></div>
        <div class="stat-card sc-red"><div class="stat-icon si-red">${ic('alert-triangle')}</div><div class="stat-label">Overdue (over ₱10k)</div><div class="stat-val">${wb.filter((s) => s.balance > 10000).length}</div></div>
        <div class="stat-card sc-green"><div class="stat-icon si-green">${ic('check-circle')}</div><div class="stat-label">Fully paid</div><div class="stat-val">${all.length - wb.length}</div></div>
      </div>
      <div class="card fade-up d2"><div class="card-header"><div class="card-title">Receivables by student</div><button class="btn-outline btn-sm" onclick="dtExport('rec','mtcgs-receivables.csv')">Export shown (CSV)</button></div>
      <div class="card-body">${dataTable('rec', {
        rows: wb,
        caption: 'Students with a balance',
        placeholder: 'Search name, LRN…',
        search: stuSearch,
        filters: [
          gradeFilter,
          sectionFilter(),
          {
            k: 'status',
            label: 'Status',
            opts: [
              ['overdue', 'Overdue'],
              ['pending', 'Pending'],
            ],
            get: statusKey,
          },
          {
            k: 'voucher',
            label: 'Voucher',
            opts: [
              ['ESC', 'ESC'],
              ['SHS', 'SHS'],
              ['none', 'None'],
            ],
            get: (s) => s.voucher || 'none',
          },
        ],
        rowAttr: (s) => `onclick="openStudentDetail(${s.id})" tabindex="0"`,
        cols: [
          { h: 'Student', v: stuName },
          { h: 'Grade', v: (s) => gradeChip(s.grade) },
          { h: 'Section', v: (s) => sectionChip(sectionById(s.sectionId)) },
          { h: 'Net fees', cls: 'n', v: (s) => peso(s.netFee || ledger(s).net) },
          {
            h: 'Balance',
            cls: 'n',
            v: (s) =>
              `<strong style="color:${s.balance > 10000 ? 'var(--red)' : 'var(--warn)'}">${peso(s.balance)}</strong>`,
          },
          { h: 'Voucher', v: (s) => voucherChip(s.voucher, s.voucherStatus) },
          { h: 'Status', v: acctBadge },
          {
            h: '<span class="sr-only">Actions</span>',
            label: false,
            v: (s) =>
              isRO()
                ? ''
                : `<button class="btn-primary btn-sm" onclick="event.stopPropagation();openPayment(${s.id})">Record payment</button>`,
          },
        ],
        csv: {
          h: ['Student', 'LRN', 'Grade', 'Section', 'Balance', 'Voucher', 'Status'],
          v: (s) => [
            `${s.lname}, ${s.fname}`,
            s.lrn,
            s.grade,
            s.section || '',
            s.balance,
            s.voucher || '',
            statusKey(s),
          ],
        },
      })}</div></div>`;
}
function renderReceipts() {
  const pays = (DB.get('payments') || []).filter(inMyBranch).slice().reverse();
  const canVoid = ['finance', 'branch'].includes(currentUser().role);
  document.getElementById('main-content').innerHTML = `
      <div class="card fade-up"><div class="card-header"><div><div class="card-title">Official receipts register</div><div class="card-sub">${pays.length} receipts · first-enrollment receipts print with an ENROLLED watermark</div></div>
        ${canVoid ? `<button class="btn-primary btn-sm" onclick="openPaymentModal()">+ Issue OR</button>` : ''}</div>
      <div class="card-body">${dataTable('ors', {
        rows: pays,
        caption: 'Official receipts',
        placeholder: 'Search OR #, student…',
        search: (p) => `${p.orNum} ${p.studentName} ${p.by}`,
        filters: [
          {
            k: 'channel',
            label: 'Channel',
            opts: [
              ['cash', 'Cash'],
              ['gcash', 'GCash'],
              ['paypal', 'PayPal'],
              ['bank', 'Bank transfer'],
            ],
            get: (p) => p.channel,
          },
          {
            k: 'status',
            label: 'Status',
            opts: [
              ['verified', 'Verified'],
              ['pending', 'Pending'],
              ['void', 'Voided'],
            ],
            get: pStatus,
          },
          {
            k: 'month',
            label: 'Month',
            opts: monthOpts(pays),
            get: (p) => (p.date || '').slice(0, 7),
          },
        ],
        cols: [
          {
            h: 'OR number',
            v: (p) =>
              `<span class="td-bold">${esc(p.orNum)}</span>${isFirstEnrollmentReceipt(p) ? ' <span class="tg c1">Enrollment</span>' : ''}`,
          },
          { h: 'Student', v: (p) => esc(p.studentName) },
          {
            h: 'Amount',
            cls: 'n',
            v: (p) =>
              `<span style="${p.status === 'void' ? 'text-decoration:line-through;color:var(--text-3)' : 'font-weight:600'}">${peso(p.amount)}</span>`,
          },
          { h: 'Channel', v: (p) => channelChip(p.channel) },
          {
            h: 'Status',
            v: (p) =>
              chip(
                'pstatus',
                pStatus(p),
                { verified: 'Verified', pending: 'Pending', void: 'Voided' }[pStatus(p)],
              ),
          },
          { h: 'Date', v: (p) => esc(p.date) },
          { h: 'Issued by', v: (p) => `<span class="td-muted">${esc(p.by)}</span>` },
          {
            h: '<span class="sr-only">Actions</span>',
            label: false,
            v: (p) =>
              `<div class="row-actions"><button class="btn-icon" onclick="showOR(${p.id})" title="View" aria-label="View receipt ${esc(p.orNum)}">${ic('eye')}</button><button class="btn-icon" onclick="printReceipt(${p.id})" title="Print" aria-label="Print receipt ${esc(p.orNum)}">${ic('printer')}</button>${canVoid && p.status !== 'void' ? `<button class="btn-icon" style="color:var(--red)" onclick="voidOR(${p.id})" title="Void OR" aria-label="Void receipt ${esc(p.orNum)}">${ic('trash')}</button>` : ''}</div>`,
          },
        ],
      })}</div></div>`;
}
function renderSOA() {
  const st = getStudents()
    .filter(inMyBranch)
    .sort((a, b) => a.lname.localeCompare(b.lname));
  document.getElementById('main-content').innerHTML = `
      <div class="card fade-up"><div class="card-header"><div class="card-title">Statement of accounts</div><div class="row-actions"><button class="btn-primary btn-sm" onclick="openSOAGenerator()">Generate SOA</button><button class="btn-outline btn-sm" onclick="dtExport('soa','mtcgs-soa.csv')">Export shown (CSV)</button></div></div>
      <div class="card-body">${dataTable('soa', {
        rows: st,
        caption: 'Statements of account',
        placeholder: 'Search name, LRN…',
        search: stuSearch,
        filters: [
          gradeFilter,
          sectionFilter(),
          statFilter,
          {
            k: 'discount',
            label: 'Discount',
            opts: Object.keys(DISCOUNT_AMT).map((k) => [k, DISCOUNT_LABEL[k]]),
            get: (s) => s.discount || 'none',
          },
          {
            k: 'vstatus',
            label: 'Voucher',
            opts: [
              ['approved', 'Approved'],
              ['pending', 'Pending'],
              ['rejected', 'Rejected'],
              ['none', 'No voucher'],
            ],
            get: (s) => (s.voucher ? s.voucherStatus || 'pending' : 'none'),
          },
        ],
        rowAttr: (s) => `onclick="openStudentDetail(${s.id})" tabindex="0"`,
        cols: [
          { h: 'Student', v: stuName },
          { h: 'Grade', v: (s) => gradeChip(s.grade) },
          { h: 'Section', v: (s) => sectionChip(sectionById(s.sectionId)) },
          { h: 'Tuition &amp; fees', cls: 'n', v: (s) => peso(ledger(s).gross) },
          {
            h: 'Discount',
            v: (s) =>
              s.discount && s.discount !== 'none'
                ? discountChip(s.discount)
                : '<span class="td-muted">—</span>',
          },
          { h: 'Voucher', v: (s) => voucherChip(s.voucher, s.voucherStatus) },
          { h: 'Paid', cls: 'n', v: (s) => peso(ledger(s).paid) },
          {
            h: 'Balance',
            cls: 'n',
            v: (s) =>
              s.excess
                ? `<span style="color:var(--blue,#1E40AF);font-weight:600">+${peso(s.excess)}</span>`
                : `<strong>${peso(s.balance)}</strong>`,
          },
          { h: 'Status', v: acctBadge },
          {
            h: '<span class="sr-only">Statement</span>',
            label: false,
            v: (s) =>
              `<button class="btn-icon" onclick="event.stopPropagation();openSOAGenerator(${s.id})" title="Generate SOA" aria-label="Generate statement of ${esc(s.fname)} ${esc(s.lname)}">${ic('printer')}</button>`,
          },
        ],
        csv: {
          h: [
            'Student',
            'LRN',
            'Grade',
            'Section',
            'Gross fees',
            'Discount',
            'Approved voucher',
            'Paid',
            'Balance',
            'Excess',
          ],
          v: (s) => {
            const L = ledger(s);
            return [
              `${s.lname}, ${s.fname}`,
              s.lrn,
              s.grade,
              s.section || '',
              L.gross,
              L.discount,
              L.voucher,
              L.paid,
              L.balance,
              L.excess,
            ];
          },
        },
      })}</div></div>`;
}
function renderVouchers() {
  const st = getStudents().filter(inMyBranch);
  const isBH = currentUser().role === 'branch';
  const withV = st.filter((s) => s.voucher);
  const approved = withV.filter((s) => s.voucherStatus === 'approved');
  const refunds = getRefunds().filter((r) =>
    inMyBranch(studentById(r.studentId) || { branch: r.branch }),
  );
  const adj = (DB.get('fee_adjustments') || []).slice().reverse();
  document.getElementById('main-content').innerHTML = `
      <div class="stats-grid fade-up">
        <div class="stat-card sc-blue"><div class="stat-icon si-blue">${ic('tag')}</div><div class="stat-label">ESC (JHS)</div><div class="stat-val">${withV.filter((s) => s.voucher === 'ESC').length}</div><div class="stat-change sc-neutral">₱18,500 per year</div></div>
        <div class="stat-card sc-gold"><div class="stat-icon si-gold">${ic('tag')}</div><div class="stat-label">SHS voucher</div><div class="stat-val">${withV.filter((s) => s.voucher === 'SHS').length}</div><div class="stat-change sc-neutral">₱22,400 per year</div></div>
        <div class="stat-card sc-red"><div class="stat-icon si-red">${ic('alert-triangle')}</div><div class="stat-label">Awaiting approval</div><div class="stat-val">${withV.filter((s) => s.voucherStatus === 'pending').length}</div></div>
        <div class="stat-card sc-green"><div class="stat-icon si-green">${ic('dollar')}</div><div class="stat-label">Approved subsidy</div><div class="stat-val">${peso(approved.reduce((t, s) => t + ledger(s).voucher, 0))}</div></div>
      </div>
      <div class="card fade-up d2" style="margin-bottom:1rem"><div class="card-header"><div><div class="card-title">Voucher registry</div><div class="card-sub">Approval by the Branch Head recalculates the student's fees automatically</div></div>${isBH ? '<span class="badge bg-gold">You approve vouchers</span>' : ''}</div>
      <div class="card-body">${dataTable('vou', {
        rows: st.sort(
          (a, b) =>
            (a.voucherStatus === 'pending' ? 0 : 1) - (b.voucherStatus === 'pending' ? 0 : 1) ||
            a.lname.localeCompare(b.lname),
        ),
        caption: 'Voucher registry',
        placeholder: 'Search name, LRN…',
        search: stuSearch,
        filters: [
          {
            k: 'type',
            label: 'Voucher',
            opts: [
              ['ESC', 'ESC'],
              ['SHS', 'SHS'],
              ['none', 'None'],
            ],
            get: (s) => s.voucher || 'none',
          },
          {
            k: 'vst',
            label: 'Status',
            opts: [
              ['pending', 'Pending'],
              ['approved', 'Approved'],
              ['rejected', 'Rejected'],
            ],
            get: (s) => (s.voucher ? s.voucherStatus || 'pending' : 'none'),
          },
          gradeFilter,
          sectionFilter(),
        ],
        cols: [
          { h: 'Student', v: stuName },
          { h: 'Grade', v: (s) => gradeChip(s.grade) },
          { h: 'Voucher', v: (s) => voucherChip(s.voucher) },
          {
            h: 'Amount',
            cls: 'n',
            v: (s) => (s.voucher ? peso(s.voucherAmt || VOUCHER_AMT[s.voucher]) : '—'),
          },
          {
            h: 'Ground & proof',
            v: (s) =>
              s.voucher
                ? `${s.voucherGround ? esc(s.voucherGround) : '<span class="td-muted">Not recorded</span>'}${s.voucherProof ? `<div style="margin-top:.3rem"><button class="btn-outline btn-sm" onclick="openStoredFile('${s.voucherProof.id}')" aria-label="Preview voucher proof of ${esc(s.fname)} ${esc(s.lname)}">${ic('eye')} Preview proof</button></div>` : '<div class="td-muted">No proof on file</div>'}`
                : '<span class="td-muted">—</span>',
          },
          {
            h: 'Status',
            v: (s) =>
              s.voucher
                ? chip(
                    'vstatus',
                    s.voucherStatus || 'pending',
                    { approved: 'Approved', pending: 'Pending', rejected: 'Rejected' }[
                      s.voucherStatus || 'pending'
                    ],
                  )
                : '<span class="td-muted">—</span>',
          },
          { h: 'Net fees', cls: 'n', v: (s) => peso(ledger(s).net) },
          {
            h: 'Approved by',
            v: (s) =>
              s.voucherApprovedBy
                ? `<span class="td-muted">${esc(s.voucherApprovedBy)}<br>${esc((s.voucherApprovedAt || '').slice(0, 10))}</span>`
                : '<span class="td-muted">—</span>',
          },
          {
            h: '<span class="sr-only">Actions</span>',
            label: false,
            v: (s) =>
              !s.voucher
                ? isRO()
                  ? ''
                  : `<button class="btn-outline btn-sm" onclick="assignVoucher(${s.id})">Record application</button>`
                : s.voucherStatus === 'pending' || !s.voucherStatus
                  ? isBH
                    ? `<div class="row-actions"><button class="btn-gold btn-sm" onclick="approveVoucher(${s.id})">Approve</button><button class="btn-outline btn-sm" onclick="rejectVoucher(${s.id})">Reject</button></div>`
                    : '<span class="td-muted">Awaiting Branch Head</span>'
                  : '',
          },
        ],
      })}</div></div>
      <div class="card fade-up d3" style="margin-bottom:1rem"><div class="card-header"><div><div class="card-title">Refunds</div><div class="card-sub">Created automatically when payments exceed adjusted fees</div></div></div>
      <div class="card-body">${dataTable('ref', {
        rows: refunds.slice().reverse(),
        caption: 'Refund records',
        placeholder: 'Search student…',
        search: (r) => r.studentName,
        empty:
          'No refunds yet. One appears here when a family has paid more than the fees after an adjustment.',
        filters: [
          {
            k: 'st',
            label: 'Status',
            opts: [
              ['eligible', 'Eligible (to claim)'],
              ['released', 'Released'],
              ['cancelled', 'Cancelled'],
            ],
            get: (r) => r.status,
          },
        ],
        cols: [
          { h: 'Student', v: (r) => esc(r.studentName) },
          { h: 'Amount', cls: 'n', v: (r) => `<strong>${peso(r.amount)}</strong>` },
          {
            h: 'Status',
            v: (r) =>
              chip(
                'refst',
                r.status,
                { eligible: 'Eligible to claim', released: 'Released', cancelled: 'Cancelled' }[
                  r.status
                ],
              ),
          },
          { h: 'Reason', v: (r) => `<span class="td-muted">${esc(r.reason || '')}</span>` },
          {
            h: 'Recorded',
            v: (r) => `<span class="td-muted">${esc((r.createdAt || '').slice(0, 10))}</span>`,
          },
          {
            h: 'Released',
            v: (r) =>
              r.status === 'released'
                ? `<span class="td-muted">${esc(r.releaseDate)} · ${esc(CHANNEL_LABEL[r.channel] || '')}<br>${esc(r.releasedBy || '')}</span>`
                : '—',
          },
          {
            h: '<span class="sr-only">Actions</span>',
            label: false,
            v: (r) =>
              r.status === 'eligible' && ['finance', 'branch'].includes(currentUser().role)
                ? `<button class="btn-primary btn-sm" onclick="releaseRefund(${r.id})">Release refund</button>`
                : '',
          },
        ],
      })}</div></div>
      <div class="card fade-up d4"><div class="card-header"><div><div class="card-title">Fee adjustment log</div><div class="card-sub">Every voucher decision and the fee change it caused</div></div></div>
      <div class="card-body">${dataTable('adj', {
        rows: adj,
        caption: 'Fee adjustments',
        placeholder: 'Search student…',
        search: (a) => a.studentName + ' ' + a.kind,
        empty: 'No adjustments yet.',
        cols: [
          {
            h: 'When',
            v: (a) =>
              `<span class="td-muted">${esc(new Date(a.at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }))}</span>`,
          },
          { h: 'Student', v: (a) => esc(a.studentName) },
          {
            h: 'Change',
            v: (a) => chip('acat', a.kind.includes('approved') ? 'Voucher' : 'Removal', a.kind),
          },
          {
            h: 'Fees before → after',
            cls: 'n',
            v: (a) => `${peso(a.before.net)} → <strong>${peso(a.after.net)}</strong>`,
          },
          {
            h: 'Result',
            v: (a) =>
              a.after.excess
                ? `<span class="tg c4">Excess ${peso(a.after.excess)}</span>`
                : `Balance ${peso(a.after.balance)}`,
          },
          { h: 'By', v: (a) => `<span class="td-muted">${esc(a.by)}</span>` },
        ],
      })}</div></div>`;
}
function renderDiscounts() {
  const st = getStudents()
    .filter(inMyBranch)
    .filter((s) => s.discount && s.discount !== 'none');
  const users = DB.get('users') || [];
  document.getElementById('main-content').innerHTML = `
      <div class="card fade-up" style="margin-bottom:1rem"><div class="card-header"><div class="card-title">Discount policy</div><span class="badge bg-gold">S.Y. ${SY}</span></div>
        <div class="card-body"><div class="grid-3" style="margin-bottom:.75rem">${Object.entries(
          DISCOUNT_AMT,
        )
          .filter(([k]) => k !== 'none')
          .map(
            ([k, v]) =>
              `<div class="voucher-row"><div class="vou-label">${discountChip(k)}</div><div><div class="vou-amt">${peso(v)}</div><div class="vou-sub">${st.filter((s) => s.discount === k).length} student(s)</div></div></div>`,
          )
          .join('')}</div>
        <div class="alert-box alert-info"><p>One discount per student. Sibling discounts require the siblings to be linked to the same guardian account.</p></div></div></div>
      <div class="card fade-up d2"><div class="card-header"><div class="card-title">Students with discounts</div><button class="btn-outline btn-sm" onclick="dtExport('disc','mtcgs-discounts.csv')">Export shown (CSV)</button></div>
      <div class="card-body">${dataTable('disc', {
        rows: st,
        caption: 'Students with discounts',
        placeholder: 'Search name, LRN…',
        search: stuSearch,
        filters: [
          {
            k: 'type',
            label: 'Discount',
            opts: Object.keys(DISCOUNT_AMT)
              .filter((k) => k !== 'none')
              .map((k) => [k, DISCOUNT_LABEL[k]]),
            get: (s) => s.discount,
          },
          gradeFilter,
          sectionFilter(),
          statFilter,
        ],
        rowAttr: (s) => `onclick="openStudentDetail(${s.id})" tabindex="0"`,
        cols: [
          { h: 'Student', v: stuName },
          { h: 'Grade', v: (s) => gradeChip(s.grade) },
          { h: 'Section', v: (s) => sectionChip(sectionById(s.sectionId)) },
          { h: 'Discount', v: (s) => discountChip(s.discount) },
          {
            h: 'Savings',
            cls: 'n',
            v: (s) =>
              `<span style="color:var(--green);font-weight:600">${peso(DISCOUNT_AMT[s.discount] || 0)}</span>`,
          },
          {
            h: 'Linked siblings',
            v: (s) => {
              const sib = s.guardianId
                ? getStudents().filter((x) => x.guardianId === s.guardianId && x.id !== s.id)
                : [];
              return sib.length
                ? sib.map((x) => esc(x.fname + ' ' + x.lname)).join('<br>')
                : '<span class="td-muted">—</span>';
            },
          },
          {
            h: 'Guardian',
            v: (s) => {
              const g = users.find((u) => u.id === s.guardianId);
              return g ? esc(g.fname + ' ' + g.lname) : '<span class="td-muted">—</span>';
            },
          },
          { h: 'Status', v: acctBadge },
        ],
        csv: {
          h: ['Student', 'LRN', 'Grade', 'Section', 'Discount', 'Savings'],
          v: (s) => [
            `${s.lname}, ${s.fname}`,
            s.lrn,
            s.grade,
            s.section || '',
            DISCOUNT_LABEL[s.discount],
            DISCOUNT_AMT[s.discount],
          ],
        },
      })}</div></div>`;
}
