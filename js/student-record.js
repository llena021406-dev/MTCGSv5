'use strict';

// Student record
const canRemoveStudents = () => ['registrar', 'branch'].includes(currentUser()?.role);
function openStudentDetail(sid) {
  const s = studentById(sid);
  if (!s) return;
  const L = ledger(s);
  const sec = sectionById(s.sectionId);
  const g = s.guardianId ? (DB.get('users') || []).find((u) => u.id === s.guardianId) : null;
  const kids = g ? getStudents().filter((x) => x.guardianId === g.id && x.id !== s.id) : [];
  const sPay = (DB.get('payments') || []).filter((p) => p.studentId === sid);
  const ro = isRO();
  document.getElementById('modal-student-title').textContent = `${s.lname}, ${s.fname}`;
  document.getElementById('modal-student-save').style.display = 'none';
  document.getElementById('modal-student-body').innerHTML = `
      <div class="chips" style="margin-bottom:.75rem">${gradeChip(s.grade)} ${sectionChip(sec)} ${chip('strand', strandKey(s.strand), s.strand || 'JHS')} ${voucherChip(s.voucher, s.voucherStatus)} ${s.discount && s.discount !== 'none' ? discountChip(s.discount) : ''} ${acctBadge(s)}</div>
      <div class="grid-eq" style="margin-bottom:1rem">
        <div>
          <div class="sum-row"><span class="sum-label">LRN</span><span class="sum-val">${esc(s.lrn)} <span class="td-muted">(locked)</span></span></div>
          <div class="sum-row"><span class="sum-label">Branch</span><span class="sum-val">${esc(s.branch)}</span></div>
          <div class="sum-row"><span class="sum-label">Guardian</span><span class="sum-val">${g ? `${esc(g.fname)} ${esc(g.lname)}<br><span class="td-muted">login: ${esc(g.username || g.email)}</span>` : '<span class="td-muted">No guardian account</span>'}</span></div>
          ${kids.length ? `<div class="sum-row"><span class="sum-label">Siblings (same guardian)</span><span class="sum-val">${kids.map((k) => esc(k.fname + ' ' + k.lname)).join(', ')}</span></div>` : ''}
        </div>
        <div>
          <div class="sum-row"><span class="sum-label">Total tuition &amp; fees</span><span class="sum-val">${peso(L.gross)}</span></div>
          ${L.discount ? `<div class="sum-row"><span class="sum-label">Discount</span><span class="sum-val">− ${peso(L.discount)}</span></div>` : ''}
          ${L.voucher ? `<div class="sum-row"><span class="sum-label">Approved voucher</span><span class="sum-val">− ${peso(L.voucher)}</span></div>` : ''}
          ${L.voucherPending ? `<div class="sum-row"><span class="sum-label">Voucher pending</span><span class="sum-val td-muted">${peso(L.voucherPending)} (not yet deducted)</span></div>` : ''}
          <div class="sum-row"><span class="sum-label">Payments (verified)</span><span class="sum-val" style="color:var(--green)">${peso(L.paid)}</span></div>
          ${L.refunded ? `<div class="sum-row"><span class="sum-label">Refunded</span><span class="sum-val">${peso(L.refunded)}</span></div>` : ''}
          <div class="sum-row"><span>${L.excess ? 'Excess payment (refundable)' : 'Outstanding balance'}</span><span style="color:${L.excess ? 'var(--blue,#1E40AF)' : 'var(--red)'}">${peso(L.excess || L.balance)}</span></div>
        </div>
      </div>
      <div style="font-weight:600;font-size:13px;margin-bottom:.5rem;color:var(--navy)">Payment history</div>
      ${
        sPay.length === 0
          ? `<div class="td-muted">No payments recorded yet.</div>`
          : `<div class="table-scroll"><table class="data-table"><thead><tr><th>OR #</th><th>Amount</th><th>Channel</th><th>Status</th><th>Date</th><th></th></tr></thead>
        <tbody>${sPay.map((p) => `<tr><td class="td-bold">${esc(p.orNum)}</td><td>${peso(p.amount)}</td><td>${channelChip(p.channel)}</td><td>${chip('pstatus', pStatus(p), pStatus(p))}</td><td class="td-muted">${esc(p.date)}</td><td><button class="btn-icon" onclick="closeModal('modal-student');showOR(${p.id})" title="View receipt" aria-label="View receipt ${esc(p.orNum)}">${ic('printer')}</button></td></tr>`).join('')}</tbody></table></div>`
      }
      <div class="row-actions" style="margin-top:.85rem">
        ${!ro ? `<button class="btn-primary btn-sm" onclick="closeModal('modal-student');openPayment(${s.id})">Record payment</button>` : ''}
        ${!ro && ledger(s).balance > 0 ? `<button class="btn-outline btn-sm" onclick="closeModal('modal-student');GcashQr.open(${s.id})">GCash QR</button><button class="btn-outline btn-sm" onclick="closeModal('modal-student');PaypalPay.open(${s.id})">PayPal</button>` : ''}
        <button class="btn-outline btn-sm" onclick="closeModal('modal-student');openSOAGenerator(${s.id})">Generate SOA</button>
        ${!ro && currentUser().role !== 'finance' ? `<button class="btn-outline btn-sm" onclick="closeModal('modal-student');openStudentForm(${s.id})">Edit record</button>` : ''}
        ${canRemoveStudents() ? `<button class="btn-danger btn-sm" onclick="closeModal('modal-student');removeStudent(${s.id})">Remove student</button>` : ''}
      </div>`;
  openModal('modal-student');
}
function openStudentForm(sid) {
  const s = sid ? studentById(sid) : null;
  if (!s) {
    navigate('enroll');
    return;
  } /* new students go through the enrollment wizard (LRN, guardian account, fees) */
  document.getElementById('modal-student-title').textContent = 'Edit Student Record';
  document.getElementById('modal-student-save').style.display = '';
  document.getElementById('modal-student-save').textContent = 'Save Changes';
  document.getElementById('modal-student-save').onclick = () => submitStudentForm(sid);
  document.getElementById('modal-student-body').innerHTML = `
      <div class="form-row">
        <div class="form-group"><label class="form-label" for="sf-fname">First name</label><input class="form-input" id="sf-fname" data-rule="name" maxlength="50" value="${esc(s.fname)}"/></div>
        <div class="form-group"><label class="form-label" for="sf-lname">Last name</label><input class="form-input" id="sf-lname" data-rule="name" maxlength="50" value="${esc(s.lname)}"/></div>
      </div>
      <div class="form-row">
        <div class="form-group"><span class="form-label">LRN</span><div class="form-input locked-field" aria-label="LRN ${esc(s.lrn)}, cannot be changed">${esc(s.lrn)} <span class="td-muted">· assigned, cannot be changed</span></div></div>
        <div class="form-group"><label class="form-label" for="sf-grade">Grade</label>
          <select class="form-input" id="sf-grade" onchange="document.getElementById('sf-section').innerHTML=sectionOptions(this.value,'','${esc(s.branch)}')">${[7, 8, 9, 10, 11, 12].map((g) => `<option ${s.grade == g ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label class="form-label" for="sf-strand">Strand</label>
          <select class="form-input" id="sf-strand">${['JHS', 'STEM', 'ABM', 'HUMSS', 'TVL', 'Arts & Design'].map((st) => `<option ${s.strand === st ? 'selected' : ''}>${st}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="sf-section">Section</label><select class="form-input" id="sf-section">${sectionOptions(s.grade, s.sectionId, s.branch)}</select></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label class="form-label" for="sf-discount">Discount</label><select class="form-input" id="sf-discount">${Object.keys(
          DISCOUNT_AMT,
        )
          .map(
            (k) =>
              `<option value="${k}" ${(s.discount || 'none') === k ? 'selected' : ''}>${DISCOUNT_LABEL[k]}${DISCOUNT_AMT[k] ? ' (' + peso(DISCOUNT_AMT[k]) + ')' : ''}</option>`,
          )
          .join('')}</select></div>
        <div class="form-group"><span class="form-label">Balance</span><div class="form-input locked-field">${peso(s.balance)} <span class="td-muted">· calculated from fees and payments</span></div></div>
      </div>`;
  openModal('modal-student');
}
function submitStudentForm(sid) {
  const s = studentById(sid);
  if (!s) return;
  const fname = document.getElementById('sf-fname').value.trim(),
    lname = document.getElementById('sf-lname').value.trim();
  const grade = document.getElementById('sf-grade').value,
    strand = document.getElementById('sf-strand').value,
    discount = document.getElementById('sf-discount').value;
  const secObj = sectionById(Number(document.getElementById('sf-section').value));
  if (!NAME_OK(fname) || !NAME_OK(lname)) {
    toast(
      "Enter the student's first and last name using letters only (spaces, hyphens and periods are allowed).",
      'error',
    );
    return;
  }
  if (
    discount === 'sibling' &&
    !(s.guardianId && getStudents().some((x) => x.guardianId === s.guardianId && x.id !== sid))
  ) {
    toast(
      'A sibling discount needs a sibling linked to the same guardian account. Link the siblings first.',
      'error',
    );
    return;
  }
  DB.tx(() => {
    const gradeChanged = String(grade) !== String(s.grade);
    DB.update('students', sid, {
      fname,
      lname,
      grade,
      strand,
      discount,
      sectionId: secObj ? secObj.id : null,
      section: secObj ? secObj.name : '',
      ...(gradeChanged ? { fees: feesFor(grade) } : {}),
    });
    recomputeStudent(sid, 'Record updated');
    auditLog('Student updated', 'students', sid, `${fname} ${lname}`);
  });
  closeModal('modal-student');
  toast('Student record saved.');
  navigate(currentPage || 'students');
}
