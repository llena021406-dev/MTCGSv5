'use strict';

/* Finance ledger
       A student's balance is never typed in. It is always:
         gross fees − discount − APPROVED voucher − verified payments + refunds already released
       Negative means the school owes the family money: that excess becomes one refund record. */
const FEES = { JHS: { tuition: 38000, misc: 3500 }, SHS: { tuition: 45000, misc: 3500 } };
const VOUCHER_AMT = { ESC: 18500, SHS: 22400 };
const VOUCHER_GROUNDS = [
  'Public School Completer',
  'ESC Grantee Certificate',
  'QVR / Qualified Voucher Recipient',
  'SHS Voucher Program Certificate',
];
const DISCOUNT_AMT = { none: 0, sibling: 5000, alumni: 3000, employee: 6000, honor: 2000 };
const feesFor = (g) => ({ ...FEES[levelOf(g)] });
const getStudents = () => DB.get('students') || [];
const studentById = (id) => getStudents().find((s) => s.id === id);
const getRefunds = () => DB.get('refunds') || [];
function ledger(s, pays, refunds) {
  pays = pays || (DB.get('payments') || []).filter((p) => p.studentId === s.id);
  refunds = refunds || getRefunds().filter((r) => r.studentId === s.id);
  const fees = s.fees || feesFor(s.grade);
  const gross = fees.tuition + fees.misc;
  const discount = Math.min(gross, DISCOUNT_AMT[s.discount || 'none'] || 0);
  const vAmt = s.voucher ? s.voucherAmt || VOUCHER_AMT[s.voucher] || 0 : 0;
  const voucher = s.voucherStatus === 'approved' ? Math.min(vAmt, gross - discount) : 0;
  const net = Math.max(0, gross - discount - voucher);
  const paid = pays.filter(countedPay).reduce((t, p) => t + p.amount, 0);
  const pendingPay = pays.filter((p) => p.status === 'pending').reduce((t, p) => t + p.amount, 0);
  const refunded = refunds.filter((r) => r.status === 'released').reduce((t, r) => t + r.amount, 0);
  const raw = net - (paid - refunded);
  return {
    fees,
    gross,
    discount,
    voucher,
    voucherPending: s.voucher && s.voucherStatus === 'pending' ? vAmt : 0,
    net,
    paid,
    pendingPay,
    refunded,
    balance: Math.max(0, raw),
    excess: Math.max(0, -raw),
  };
}
// Stores the derived numbers and keeps exactly one open refund record in step with the excess
function recomputeStudent(sid, reason) {
  const s = studentById(sid);
  if (!s) return null;
  const L = ledger(s);
  DB.update('students', sid, { balance: L.balance, excess: L.excess, netFee: L.net });
  const open = getRefunds().find((r) => r.studentId === sid && r.status === 'eligible');
  if (L.excess > 0) {
    if (!open) {
      const r = {
        id: DB.nextId('refunds'),
        studentId: sid,
        studentName: `${s.lname}, ${s.fname}`,
        guardianId: s.guardianId || null,
        amount: L.excess,
        status: 'eligible',
        reason: reason || 'Payments exceed the adjusted fees',
        createdAt: new Date().toISOString(),
        createdBy: currentUser() ? `${currentUser().fname} ${currentUser().lname}` : 'System',
        history: [],
      };
      DB.push('refunds', r);
      auditLog(
        'Refund eligibility recorded',
        'refunds',
        r.id,
        `${s.fname} ${s.lname}: excess payment ${peso(L.excess)} (${r.reason})`,
      );
    } else if (open.amount !== L.excess) {
      DB.update('refunds', open.id, {
        amount: L.excess,
        history: (open.history || []).concat({
          at: new Date().toISOString(),
          from: open.amount,
          to: L.excess,
          reason: reason || '',
        }),
      });
      auditLog(
        'Refund amount updated',
        'refunds',
        open.id,
        `${s.fname} ${s.lname}: ${peso(open.amount)} → ${peso(L.excess)}`,
      );
    }
  } else if (open) {
    DB.update('refunds', open.id, {
      status: 'cancelled',
      cancelledAt: new Date().toISOString(),
      cancelReason: reason || 'No longer in excess',
    });
    auditLog(
      'Refund eligibility cancelled',
      'refunds',
      open.id,
      `${s.fname} ${s.lname}: no excess payment remains`,
    );
  }
  return L;
}
function recordAdjustment(s, kind, before, after, note) {
  DB.push('fee_adjustments', {
    id: DB.nextId('fee_adjustments'),
    studentId: s.id,
    studentName: `${s.lname}, ${s.fname}`,
    kind,
    before,
    after,
    note: note || '',
    by: currentUser() ? `${currentUser().fname} ${currentUser().lname}` : 'System',
    at: new Date().toISOString(),
  });
}
const pStatus = (p) =>
  p.status === 'void' ? 'void' : p.status === 'pending' ? 'pending' : 'verified';
const statusKey = (s) =>
  s.excess > 0 ? 'excess' : s.balance <= 0 ? 'paid' : s.balance > 10000 ? 'overdue' : 'pending';
function acctBadge(s) {
  const k = statusKey(s);
  return k === 'excess'
    ? '<span class="badge bg-blue">Excess payment</span>'
    : statusBadge(s.balance);
}

// Vouchers: the Branch Head approves; approval recalculates fees and can create a refund
function approveVoucher(sid) {
  if (currentUser().role !== 'branch') {
    toast('Only the Branch Head can approve vouchers.', 'error');
    return;
  }
  const s = studentById(sid);
  if (!s || !s.voucher) return;
  const before = ledger(s);
  const vAmt = s.voucherAmt || VOUCHER_AMT[s.voucher];
  if (
    !confirm(
      `Approve the ${s.voucher} voucher (${peso(vAmt)}) for ${s.fname} ${s.lname}?\nGround: ${s.voucherGround || 'not recorded'}${s.voucherProof ? ' (proof on file)' : ' (no proof on file)'}\n\nTuition due goes from ${peso(before.net)} to ${peso(Math.max(0, before.net - vAmt))}.${before.paid - before.refunded > Math.max(0, before.net - vAmt) ? `\nPayments so far (${peso(before.paid - before.refunded)}) will be more than the new fees, so the difference becomes a refund the guardian can claim.` : ''}`,
    )
  )
    return;
  try {
    DB.tx(() => {
      DB.update('students', sid, {
        voucherStatus: 'approved',
        voucherAmt: vAmt,
        voucherApprovedBy: `${currentUser().fname} ${currentUser().lname}`,
        voucherApprovedAt: new Date().toISOString(),
      });
      const after = recomputeStudent(sid, `${s.voucher} voucher approved after payment`);
      recordAdjustment(
        s,
        'Voucher approved',
        { net: before.net, balance: before.balance, excess: before.excess },
        { net: after.net, balance: after.balance, excess: after.excess },
        `${s.voucher} voucher ${peso(vAmt)}`,
      );
      auditLog(
        'Voucher approved',
        'students',
        sid,
        `${s.voucher} voucher (${peso(vAmt)}) approved for ${s.fname} ${s.lname}; fees ${peso(before.net)} → ${peso(after.net)}${after.excess ? `; excess ${peso(after.excess)} refundable` : ''}`,
      );
      if (after.excess)
        toast(
          `Approved. ${s.fname} has an excess payment of ${peso(after.excess)}; the guardian will see a refund reminder.`,
        );
      else toast(`Voucher approved. New balance: ${peso(after.balance)}.`);
    });
  } catch (e) {
    toast('Approval failed and nothing was changed: ' + e.message, 'error');
  }
  if (currentPage) navigate(currentPage);
}
function rejectVoucher(sid) {
  if (currentUser().role !== 'branch') return;
  const s = studentById(sid);
  if (!s) return;
  const why = prompt(
    `Reason for rejecting the ${s.voucher} voucher of ${s.fname} ${s.lname}:`,
    'Documents incomplete',
  );
  if (why === null) return;
  DB.tx(() => {
    const before = ledger(s);
    DB.update('students', sid, { voucherStatus: 'rejected', voucherRejectReason: why });
    const after = recomputeStudent(sid, 'Voucher rejected');
    recordAdjustment(
      s,
      'Voucher rejected',
      { net: before.net, balance: before.balance },
      { net: after.net, balance: after.balance },
      why,
    );
    auditLog(
      'Voucher rejected',
      'students',
      sid,
      `${s.voucher} voucher rejected for ${s.fname} ${s.lname}: ${why}`,
    );
  });
  navigate(currentPage);
}
const verifyVoucher = approveVoucher;
function assignVoucher(sid) {
  const s = studentById(sid);
  if (!s) return;
  const type = levelOf(s.grade) === 'SHS' ? 'SHS' : 'ESC';
  openForm(
    'Voucher application',
    `<p>${esc(s.fname)} ${esc(s.lname)} is in Grade ${s.grade}, so the applicable voucher is the <strong>${type === 'SHS' ? 'SHS Government Voucher' : 'ESC grant'}</strong> worth ${peso(VOUCHER_AMT[type])}.</p><p class="td-muted" style="margin-top:.5rem">It is recorded as pending. Fees change only after the Branch Head approves it.</p>
        <div class="form-group" style="margin-top:.85rem"><label class="form-label req" for="vg-ground">Eligibility ground</label><select class="form-input" id="vg-ground" required><option value="">Select ground…</option>${VOUCHER_GROUNDS.map((g) => `<option>${esc(g)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label req" for="vg-proof">Proof / certificate</label><input class="form-input" type="file" id="vg-proof" required accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" aria-describedby="vg-hint"><div class="field-hint" id="vg-hint">JPG, PNG, WEBP or PDF up to 5 MB.</div></div>`,
    [
      ['Cancel', 'btn-outline', "closeModal('modal-form')"],
      ['Record application', 'btn-primary', `doAssignVoucher(${sid},'${type}')`],
    ],
  );
}
async function doAssignVoucher(sid, type) {
  const g = document.getElementById('vg-ground')?.value,
    f = document.getElementById('vg-proof')?.files[0];
  if (!VOUCHER_GROUNDS.includes(g)) {
    toast('Choose the eligibility ground for the voucher.', 'error');
    return;
  }
  if (!f) {
    toast('Upload the proof or certificate for the voucher.', 'error');
    return;
  }
  let proof;
  try {
    proof = await storeUpload(f, { studentId: sid, req: 'voucher-proof' });
  } catch (err) {
    toast(err.message, 'error');
    return;
  }
  const old = studentById(sid)?.voucherProof;
  if (old && old.id) FILES.del(old.id).catch(() => {});
  DB.update('students', sid, {
    voucher: type,
    voucherAmt: VOUCHER_AMT[type],
    voucherStatus: 'pending',
    voucherGround: g,
    voucherProof: proof,
    voucherAppliedAt: new Date().toISOString(),
  });
  recomputeStudent(sid);
  auditLog(
    'Voucher application recorded',
    'students',
    sid,
    `${type} voucher (${g}) pending Branch Head approval`,
  );
  closeModal('modal-form');
  toast('Voucher application recorded as pending.');
  navigate(currentPage || 'vouchers');
}
function releaseRefund(rid) {
  if (!['finance', 'branch'].includes(currentUser().role)) {
    toast('Only Finance or the Branch Head can release refunds.', 'error');
    return;
  }
  const r = getRefunds().find((x) => x.id === rid);
  if (!r || r.status !== 'eligible') return;
  openForm(
    'Release refund',
    `<p>Release <strong>${peso(r.amount)}</strong> to the guardian of ${esc(r.studentName)}?</p>
        <div class="form-group" style="margin-top:.75rem"><label class="form-label" for="rf-ch">Paid out by</label><select class="form-input" id="rf-ch"><option value="cash">Cash</option><option value="gcash">GCash</option><option value="bank">Bank transfer</option></select></div>
        <div class="form-group"><label class="form-label" for="rf-ref">Reference / acknowledgement no.</label><input class="form-input" id="rf-ref" maxlength="40"></div>`,
    [
      ['Cancel', 'btn-outline', "closeModal('modal-form')"],
      ['Confirm release', 'btn-primary', `doReleaseRefund(${rid})`],
    ],
  );
}
function doReleaseRefund(rid) {
  const r = getRefunds().find((x) => x.id === rid);
  if (!r || r.status !== 'eligible') return;
  const ch = document.getElementById('rf-ch').value,
    ref = document.getElementById('rf-ref').value.trim();
  if (ch !== 'cash' && ref.length < 4) {
    toast('Enter the GCash or bank reference number.', 'error');
    return;
  }
  DB.tx(() => {
    DB.update('refunds', rid, {
      status: 'released',
      releasedAt: new Date().toISOString(),
      releaseDate: localDate(),
      channel: ch,
      ref,
      releasedBy: `${currentUser().fname} ${currentUser().lname}`,
      branch: (studentById(r.studentId) || {}).branch,
    });
    recomputeStudent(r.studentId, 'Refund released');
    auditLog(
      'Refund released',
      'refunds',
      rid,
      `${peso(r.amount)} refunded for ${r.studentName} via ${CHANNEL_LABEL[ch]}`,
    );
  });
  closeModal('modal-form');
  toast('Refund recorded as released.');
  navigate(currentPage);
}

// Payments
// true when a GCash / bank reference number is already on a payment of any student
function refLogged(ref) {
  return (DB.get('payments') || []).some((p) => p.ref && p.ref.toLowerCase() === ref.toLowerCase());
}
// shared by the payment dialog (payment-form.js) and the enrollment wizard
// verifiedBy: set when a payment processor already confirmed the money (GCash QR via PayMongo)
function postPayment({ sid, amount, channel, type, notes, ref, verifiedBy }) {
  const s = studentById(sid);
  const prior = (DB.get('payments') || []).filter(
    (p) => p.studentId === sid && p.status !== 'void',
  );
  const status = channel === 'cash' || verifiedBy ? 'verified' : 'pending';
  const orNum = `${new Date().getFullYear()}-${String(DB.nextId('payments')).padStart(5, '0')}`;
  const payment = {
    id: DB.nextId('payments'),
    studentId: sid,
    studentName: `${s.lname}, ${s.fname}`,
    amount,
    channel,
    type,
    orNum,
    date: localDate(),
    ts: new Date().toISOString(),
    notes: notes || '',
    ref: channel === 'cash' ? '' : ref,
    status,
    branch: s.branch,
    byId: currentUser().id,
    by: `${currentUser().fname} ${currentUser().lname}`,
    firstEnrollment: prior.length === 0,
    ...(verifiedBy ? { verifiedBy, verifiedAt: new Date().toISOString() } : {}),
  };
  DB.tx(() => {
    DB.push('payments', payment);
    recomputeStudent(sid, 'Payment exceeds fees');
    auditLog(
      'Payment posted',
      'payments',
      payment.id,
      `OR ${orNum} - ${peso(amount)} (${CHANNEL_LABEL[channel]}) - ${s.fname} ${s.lname}`,
    );
  });
  return payment.id;
}
function verifyPayment(pid) {
  if (!['finance', 'branch'].includes(currentUser().role)) return;
  const p = (DB.get('payments') || []).find((x) => x.id === pid);
  if (!p || p.status !== 'pending' || p.byId === currentUser().id) return;
  if (
    !confirm(
      `Confirm that ${peso(p.amount)} (${CHANNEL_LABEL[p.channel]}, ref ${p.ref}) was received?`,
    )
  )
    return;
  DB.tx(() => {
    DB.update('payments', pid, {
      status: 'verified',
      verifiedBy: `${currentUser().fname} ${currentUser().lname}`,
      verifiedAt: new Date().toISOString(),
    });
    recomputeStudent(p.studentId, 'Payment exceeds fees');
    auditLog(
      'Payment verified',
      'payments',
      pid,
      `${peso(p.amount)} ref ${p.ref} verified by ${currentUser().fname} ${currentUser().lname}`,
    );
  });
  toast('Payment verified.');
  navigate(currentPage);
}
function voidOR(pid) {
  const p = (DB.get('payments') || []).find((x) => x.id === pid);
  if (!p || p.status === 'void') return;
  if (
    !confirm(
      `Void OR #${p.orNum} for ${peso(p.amount)}?${countedPay(p) ? " The amount will be added back to the student's balance." : ''} This is logged in the audit trail and cannot be undone.`,
    )
  )
    return;
  DB.tx(() => {
    DB.update('payments', pid, {
      status: 'void',
      voidedBy: `${currentUser().fname} ${currentUser().lname}`,
      voidedAt: new Date().toISOString(),
    });
    recomputeStudent(p.studentId, 'Payment voided');
    auditLog(
      'OR voided',
      'payments',
      pid,
      `OR #${p.orNum} (${peso(p.amount)}, ${p.studentName}) voided by ${currentUser().fname} ${currentUser().lname}`,
    );
  });
  toast('Receipt voided.');
  if (currentPage) navigate(currentPage);
}
function exportPayments() {
  const rows = [
    ['OR #', 'Student', 'Amount', 'Channel', 'Reference', 'Status', 'Type', 'Date', 'Recorded by'],
  ].concat(
    (DB.get('payments') || [])
      .filter(inMyBranch)
      .map((p) => [
        p.orNum,
        p.studentName,
        p.amount,
        CHANNEL_LABEL[p.channel],
        p.ref || '',
        pStatus(p),
        p.type,
        p.date,
        p.by,
      ]),
  );
  downloadCSV('mtcgs-collections.csv', rows);
  auditLog('Report downloaded', 'payments', 0, 'Collections CSV');
}

// Receipts
function pesoWords(n) {
  const o = [
    '',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
    'eleven',
    'twelve',
    'thirteen',
    'fourteen',
    'fifteen',
    'sixteen',
    'seventeen',
    'eighteen',
    'nineteen',
  ];
  const t = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const h = (x) =>
    x < 20
      ? o[x]
      : x < 100
        ? t[Math.floor(x / 10)] + (x % 10 ? '-' + o[x % 10] : '')
        : o[Math.floor(x / 100)] + ' hundred' + (x % 100 ? ' ' + h(x % 100) : '');
  const w = (x) =>
    x === 0
      ? 'zero'
      : [
          [1e6, 'million'],
          [1e3, 'thousand'],
          [1, ''],
        ].reduce((acc, [d, l]) => {
          const q = Math.floor(x / d) % 1000;
          return q ? acc + (acc ? ' ' : '') + h(q) + (l ? ' ' + l : '') : acc;
        }, '');
  const whole = Math.floor(n),
    c = Math.round((n - whole) * 100);
  const s = w(whole) + ' pesos' + (c ? ' and ' + w(c) + ' centavos' : '') + ' only';
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const isFirstEnrollmentReceipt = (p) => !!p.firstEnrollment && p.status !== 'void';
function receiptHTML(p) {
  const s = studentById(p.studentId) || {};
  const sec = sectionById(s.sectionId);
  const g = s.guardianId ? (DB.get('users') || []).find((u) => u.id === s.guardianId) : null;
  return (
    docHead('OFFICIAL RECEIPT', `OR No. <strong>${esc(p.orNum)}</strong><br>Date: ${esc(p.date)}`) +
    `
        <div class="kv"><div><span>Received from</span><strong>${esc(g ? g.fname + ' ' + g.lname : p.studentName)}</strong></div><div><span>Student</span><strong>${esc(p.studentName)}</strong></div>
        <div><span>LRN</span><span>${esc(s.lrn || '')}</span></div><div><span>Grade / section</span><span>${s.grade ? `Grade ${s.grade}${sec ? ' - ' + esc(sec.name) : ''}` : ''}</span></div></div>
        <table><thead><tr><th>Particulars</th><th class="n">Amount</th></tr></thead><tbody>
          <tr><td>${esc({ tuition: 'Tuition fee', misc: 'Miscellaneous fees', enrollment: 'Upon-enrollment fee' }[p.type] || p.type)}${p.notes ? ` — ${esc(p.notes)}` : ''}</td><td class="n">${peso(p.amount)}</td></tr>
          <tr class="tot"><td>TOTAL AMOUNT RECEIVED</td><td class="n">${peso(p.amount)}</td></tr></tbody></table>
        <p style="margin:2pt 0 8pt"><em>${esc(pesoWords(p.amount))}</em></p>
        <div class="kv"><div><span>Payment channel</span><span>${esc(CHANNEL_LABEL[p.channel] || p.channel)}</span></div><div><span>Reference no.</span><span>${esc(p.ref || '—')}</span></div>
        <div><span>Status</span><span>${p.status === 'void' ? 'VOIDED' : p.status === 'pending' ? 'Pending verification' : 'Verified'}</span></div><div><span>Balance after this payment</span><span>${peso(s.balance || 0)}</span></div></div>
        <div class="sig"><div>${esc(p.by)}<br>Cashier / authorized representative</div><div>Received by (payor)</div></div>
        <p class="note">This receipt is computer-generated by the MTCGS system. Keep it for your records.</p>`
  );
}
function showOR(pid) {
  const p = (DB.get('payments') || []).find((x) => x.id === pid);
  if (!p) return;
  document.getElementById('or-content').innerHTML =
    `<div class="receipt-screen${isFirstEnrollmentReceipt(p) ? ' has-wm' : ''}">${isFirstEnrollmentReceipt(p) ? '<div class="screen-wm" aria-hidden="true">ENROLLED</div>' : ''}${receiptHTML(p)}</div>`;
  document.getElementById('or-print').onclick = () => printReceipt(pid);
  openModal('modal-or');
}
function printReceipt(pid) {
  const p = (DB.get('payments') || []).find((x) => x.id === pid);
  if (!p) return;
  printDoc(`OR ${p.orNum}`, receiptHTML(p), {
    watermark: isFirstEnrollmentReceipt(p) ? 'ENROLLED' : null,
  });
  auditLog('Receipt printed', 'payments', pid, `OR #${p.orNum}`);
}
function soaPeriods() {
  const y = Number(SY_KEY.slice(0, 4)),
    d = (yy, m) => `${yy}-${String(m).padStart(2, '0')}-01`;
  return [
    ['sy', `Whole school year (S.Y. ${SY})`, '', ''],
    ['q1', '1st quarter · June–August', d(y, 6), d(y, 9)],
    ['q2', '2nd quarter · September–November', d(y, 9), d(y, 12)],
    ['q3', '3rd quarter · December–February', d(y, 12), d(y + 1, 3)],
    ['q4', '4th quarter · March–May', d(y + 1, 3), d(y + 1, 6)],
  ];
}
const longDate = (x) =>
  new Date(x + (String(x).length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
// o: {period, due, remarks} from the SOA generator; the balance is always the whole-year position as of today
function soaHTML(s, o = {}) {
  const P = soaPeriods().find((p) => p[0] === o.period) || soaPeriods()[0],
    inP = (p) => !P[2] || (p.date >= P[2] && p.date < P[3]);
  const L = ledger(s);
  const sec = sectionById(s.sectionId);
  const pays = (DB.get('payments') || []).filter((p) => p.studentId === s.id).filter(inP);
  const refs = getRefunds().filter((r) => r.studentId === s.id && r.status !== 'cancelled');
  return (
    docHead(
      'STATEMENT OF ACCOUNT',
      `As of ${esc(longDate(new Date().toISOString()))}<br>${esc(P[1])}${o.due ? `<br>Due ${esc(longDate(o.due))}` : ''}`,
    ) +
    `
        <div class="kv"><div><span>Student</span><strong>${esc(s.lname)}, ${esc(s.fname)}</strong></div><div><span>LRN</span><span>${esc(s.lrn)}</span></div>
        <div><span>Grade / section</span><span>Grade ${s.grade}${sec ? ' - ' + esc(sec.name) : ''}</span></div><div><span>Strand</span><span>${esc(s.strand || 'JHS')}</span></div></div>
        <h2>Assessment</h2><table><tbody>
          <tr><td>Tuition fee</td><td class="n">${peso(L.fees.tuition)}</td></tr><tr><td>Miscellaneous fees</td><td class="n">${peso(L.fees.misc)}</td></tr>
          <tr class="tot"><td>Total tuition and fees</td><td class="n">${peso(L.gross)}</td></tr>
          ${L.discount ? `<tr><td>Less: ${esc(DISCOUNT_LABEL[s.discount])} discount</td><td class="n">(${peso(L.discount)})</td></tr>` : ''}
          ${L.voucher ? `<tr><td>Less: ${esc(s.voucher)} voucher (approved)</td><td class="n">(${peso(L.voucher)})</td></tr>` : ''}
          <tr class="tot"><td>Net amount due</td><td class="n">${peso(L.net)}</td></tr></tbody></table>
        ${L.voucherPending ? `<p class="note">A ${esc(s.voucher)} voucher of ${peso(L.voucherPending)} is pending approval and is not yet deducted.</p>` : ''}
        <h2>Payment history${P[2] ? ' · ' + esc(P[1]) : ''}</h2><table><thead><tr><th>Date</th><th>OR no.</th><th>Channel</th><th>Reference</th><th>Status</th><th class="n">Amount</th></tr></thead><tbody>
          ${pays.map((p) => `<tr><td>${esc(p.date)}</td><td>${esc(p.orNum)}</td><td>${esc(CHANNEL_LABEL[p.channel])}</td><td>${esc(p.ref || '—')}</td><td>${p.status === 'void' ? 'Voided' : p.status === 'pending' ? 'Pending' : 'Verified'}</td><td class="n">${p.status === 'void' ? '—' : peso(p.amount)}</td></tr>`).join('') || `<tr><td colspan="6">No payments ${P[2] ? 'in this period' : 'yet'}.</td></tr>`}
          <tr class="tot"><td colspan="5">${P[2] ? 'Verified payments in this period' : 'Total verified payments'}</td><td class="n">${peso(P[2] ? pays.filter(countedPay).reduce((t, p) => t + p.amount, 0) : L.paid)}</td></tr></tbody></table>
        ${refs.length ? `<h2>Refunds</h2><table><tbody>${refs.map((r) => `<tr><td>${r.status === 'released' ? 'Released ' + esc(r.releaseDate || '') : 'Eligible for refund'}</td><td class="n">${peso(r.amount)}</td></tr>`).join('')}</tbody></table>` : ''}
        <table><tbody>${P[2] ? `<tr><td>Total verified payments for the school year</td><td class="n">${peso(L.paid)}</td></tr>` : ''}<tr class="tot"><td>${L.excess ? 'EXCESS PAYMENT (refundable)' : 'BALANCE DUE AS OF TODAY'}</td><td class="n">${peso(L.excess || L.balance)}</td></tr>${o.due && L.balance ? `<tr><td>Please pay on or before</td><td class="n">${esc(longDate(o.due))}</td></tr>` : ''}</tbody></table>
        ${o.remarks ? `<h2>Remarks</h2><p>${esc(o.remarks)}</p>` : ''}
        <h2>How to pay</h2><ul class="note">
          <li>Cash: pay at the ${esc(s.branch || 'school')} finance office and keep the official receipt (OR).</li>
          <li>GCash or bank transfer: use only the school accounts posted at the finance office. Put the student's name and LRN (${esc(s.lrn)}) in the message, then give the reference number to Finance.</li>
          <li>Online payments appear on this statement once Finance verifies them.</li></ul>
        <div class="sig"><div>Prepared by: ${esc(currentUser() ? currentUser().fname + ' ' + currentUser().lname : '')}</div><div>Received by (parent / guardian)</div></div>`
  );
}
function printSOA(sid) {
  const s = studentById(sid);
  if (!s) return;
  printDoc(`SOA ${s.lname}`, soaHTML(s));
  auditLog('SOA printed', 'students', sid, `${s.fname} ${s.lname}`);
}
function openSOAGenerator(sid) {
  // roles without the Statement of Accounts page (teachers) may only see the student whose record they opened
  const st = allowedPages(currentUser().role).has('soa')
    ? getStudents()
        .filter(inMyBranch)
        .sort((a, b) => a.lname.localeCompare(b.lname) || a.fname.localeCompare(b.fname))
    : [studentById(sid)].filter(Boolean);
  if (!st.length) {
    toast('There are no students to bill yet.', 'error');
    return;
  }
  openForm(
    'Generate statement of account',
    `<div class="soa-gen" oninput="soaPreview()" onchange="soaPreview()"><div>
        <div class="form-group"><label class="form-label" for="soa-stu">Student</label><select class="form-input" id="soa-stu">${st.map((s) => `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${esc(s.lname)}, ${esc(s.fname)} · ${esc(s.lrn)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="soa-sy">School year</label><select class="form-input" id="soa-sy"><option>${SY}</option></select></div>
        <div class="form-group"><label class="form-label" for="soa-period">Billing period</label><select class="form-input" id="soa-period">${soaPeriods()
          .map((p) => `<option value="${p[0]}">${esc(p[1])}</option>`)
          .join('')}</select></div>
        <div class="form-group"><label class="form-label" for="soa-due">Due date (optional)</label><input class="form-input" type="date" id="soa-due" min="${localDate()}"></div>
        <div class="form-group"><label class="form-label" for="soa-rem">Remarks (optional)</label><textarea class="form-input" id="soa-rem" rows="3" maxlength="300"></textarea></div>
      </div><div class="soa-preview receipt-screen" id="soa-prev" role="region" aria-label="Statement preview"></div></div>`,
    [
      ['Cancel', 'btn-outline', "closeModal('modal-form')"],
      ['Download SOA', 'btn-outline', 'soaOut(true)'],
      ['Print / Save as PDF', 'btn-primary', 'soaOut(false)'],
    ],
  );
  soaPreview();
}
const soaOpts = () => ({
  sid: Number(document.getElementById('soa-stu')?.value),
  period: document.getElementById('soa-period')?.value,
  due: document.getElementById('soa-due')?.value || '',
  remarks: (document.getElementById('soa-rem')?.value || '').trim(),
});
function soaPreview() {
  const o = soaOpts(),
    s = studentById(o.sid),
    el = document.getElementById('soa-prev');
  if (el && s) el.innerHTML = soaHTML(s, o);
}
function soaOut(download) {
  const o = soaOpts(),
    s = studentById(o.sid);
  if (!s) return;
  if (o.due && o.due < localDate()) {
    toast('The due date cannot be in the past.', 'error');
    return;
  }
  const html = soaHTML(s, o),
    name = `SOA_${s.lname}_${s.lrn}`.replace(/[^\w-]+/g, '_');
  if (download) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob(
        [
          `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(name)}</title><style>${PRINT_CSS}</style></head><body><div class="doc">${html}</div></body></html>`,
        ],
        { type: 'text/html' },
      ),
    );
    a.download = name + '.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } else printDoc(name, html);
  auditLog(
    download ? 'SOA downloaded' : 'SOA printed',
    'students',
    s.id,
    `${s.fname} ${s.lname} · ${(soaPeriods().find((p) => p[0] === o.period) || [])[1] || ''}`,
  );
}
