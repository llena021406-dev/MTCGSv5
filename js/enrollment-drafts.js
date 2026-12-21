'use strict';

// ENROLLMENT: drafts, LRN, guardians, siblings, removal
let enrollStep = 1;
let enrollData = {};
// LRNs come from a counter that only goes up, so removing a student can never cause a duplicate
function generateLRN(branch) {
  const all = getStudents().concat(DB.get('removed_students') || []);
  const used = all.map((s) => Number(String(s.lrn).slice(-4)) || 0);
  const seq = Math.max(DB.get('lrn_seq') || 0, ...used, 0) + 1;
  DB.set('lrn_seq', seq);
  const yr = String(new Date().getFullYear()).slice(-2);
  return `10900${branch === 'Noveleta' ? '2' : '1'}${yr}${String(seq).padStart(4, '0')}`;
}
const ENROLL_STEPS = [
  'Student Info',
  'Guardian & Family',
  'Requirements & Signatures',
  'Fees & Voucher',
  'Review & Confirm',
];
const draftKey = () => 'enroll_draft_' + (currentUser() ? currentUser().id : 'x');
let _draftTimer = null;
function saveEnrollDraft() {
  if (!currentUser()) return;
  DB.set(draftKey(), { step: enrollStep, data: enrollData, savedAt: new Date().toISOString() });
  const s = document.getElementById('draft-status');
  if (s)
    s.textContent =
      'Draft saved ' +
      new Date().toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
}
function autosaveEnroll() {
  clearTimeout(_draftTimer);
  _draftTimer = setTimeout(() => {
    if (document.getElementById('enroll-content')) {
      captureEnrollStep();
      saveEnrollDraft();
    }
  }, 350);
}
function renderEnroll() {
  const d = DB.get(draftKey());
  const restored = !!(d && d.data && (d.data['en-lrn-auto'] || d.data['en-lrn']));
  if (restored) {
    enrollData = d.data;
    const old = !enrollData['en-lrn-auto'];
    if (old) enrollData['en-lrn-auto'] = enrollData['en-lrn'];
    enrollStep = old ? 1 : d.step || 1;
  } /* drafts from before this update kept the LRN in en-lrn and restart at step 1, so every new check runs */
  else {
    enrollStep = 1;
    enrollData = { 'en-lrn-auto': generateLRN(enrollBranchDefault()) };
    saveEnrollDraft();
  }
  document.getElementById('main-content').innerHTML = `
      <div class="card fade-up">
        <div class="card-header"><div><div class="card-title">Student enrollment</div><div class="card-sub" id="draft-status" aria-live="polite">${restored ? 'Draft restored from ' + new Date(d.savedAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : 'Your progress saves automatically'}</div></div>
          <div class="row-actions"><span class="badge bg-gold">S.Y. ${SY}</span><button class="btn-outline btn-sm" onclick="discardEnrollDraft()">Start over</button></div></div>
        <div class="card-body">
          <div class="enroll-steps">
            ${ENROLL_STEPS.map(
              (s, i) => `
              <div class="enroll-step">
                <div class="step-num pending" id="step-num-${i + 1}">${i + 1}</div>
                <div class="step-label pending" id="step-lbl-${i + 1}">${s}</div>
                ${i < ENROLL_STEPS.length - 1 ? `<div class="step-connector" id="step-conn-${i + 1}"></div>` : ''}</div>`,
            ).join('')}
          </div>
          <div id="enroll-content" oninput="autosaveEnroll();refreshReqMarks()" onchange="autosaveEnroll();refreshReqMarks()"></div>
          <div class="enroll-nav">
            <button class="btn-outline" id="enroll-back" onclick="enrollBack()">← Back</button>
            <button class="btn-primary" id="enroll-next" onclick="enrollNext()">Continue →</button>
          </div>
        </div>
      </div>`;
  showEnrollStep();
}
function showEnrollStep() {
  const fns = [null, enroll1, enroll2, enroll3, enroll4, enroll5];
  document.getElementById('enroll-content').innerHTML = fns[enrollStep]();
  refreshEnrollStepUI();
  document.getElementById('enroll-back').style.visibility = enrollStep > 1 ? 'visible' : 'hidden';
  document.getElementById('enroll-next').textContent =
    enrollStep === 5 ? 'Confirm enrollment ✓' : 'Continue →';
  if (enrollStep === 3) mountSigPads();
  refreshReqMarks();
}
function discardEnrollDraft() {
  if (
    !confirm(
      'Discard this enrollment draft and start a new one? Uploaded files in the draft are removed too.',
    )
  )
    return;
  Object.keys(enrollData)
    .filter((k) => k.startsWith('en-doc-'))
    .forEach((k) => {
      const f = enrollData[k];
      if (f && f.id) FILES.del(f.id).catch(() => {});
    });
  DB.remove(draftKey());
  enrollData = {};
  renderEnroll();
}
function ev(id, def = '') {
  return enrollData[id] !== undefined && enrollData[id] !== null ? enrollData[id] : def;
}
function evSel(id, val) {
  return String(ev(id)) === String(val) ? 'selected' : '';
}
function evChecked(id) {
  return enrollData[id] ? 'checked' : '';
}
function captureEnrollStep() {
  document.querySelectorAll('#enroll-content [id^="en-"]').forEach((el) => {
    if (el.id === 'en-lrn') {
      if (!el.readOnly) enrollData['en-lrn-manual'] = el.value.trim();
      return;
    } /* only a transferee's typed LRN is read back; the system LRN never is */
    if (el.type === 'checkbox') enrollData[el.id] = el.checked;
    else if (el.type !== 'file' && el.tagName !== 'CANVAS' && el.tagName !== 'DIV')
      enrollData[el.id] = el.value;
  });
  const gc = document.getElementById('en-sig-guardian');
  const sc = document.getElementById('en-sig-student');
  if (gc && !isCanvasBlank(gc)) enrollData['en-guardian-sig'] = gc.toDataURL();
  if (sc && !isCanvasBlank(sc)) enrollData['en-student-sig'] = sc.toDataURL();
}
/* Requirements during enrollment: uploads may follow later (a file must be uploaded before the item can be ticked as checked).
       Both signatures are collected here and are required to continue. */
function enroll3() {
  return `
      <div class="alert-box alert-info" style="margin-bottom:1rem"><p>Requirements &amp; signatures</p><small>Document uploads are optional at this step: anything missing can be submitted later under Requirements. Both signatures are required to continue.</small></div>
      <h3 class="form-label" style="margin-bottom:.5rem">Documents (optional now)</h3>
      <div class="req-list">${ENROLL_REQS.map(([id, label]) => {
        const f = ev('en-doc-' + id, null);
        const done = f && enrollData[id];
        return `
        <div class="req-item">
          <div class="req-main"><div class="req-name">${esc(label)}</div>
            <div class="req-state">${done ? chip('req', 'completed', 'Completed') : f ? chip('req', 'submitted', 'Submitted') : chip('req', 'pending', 'Pending')}${f ? ` <button class="link-btn" onclick="openStoredFile('${f.id}')">${esc(f.name)}</button>` : ''}</div></div>
          <label class="req-check ${f ? '' : 'is-disabled'}"><input type="checkbox" id="${id}" ${done ? 'checked' : ''} ${f ? '' : 'disabled'} aria-describedby="hint-${id}"> Original checked</label>
          <span class="sr-only" id="hint-${id}">${f ? '' : 'Upload a file first'}</span>
          <label class="btn-outline btn-sm req-up">${f ? 'Replace' : 'Upload'}<input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" class="sr-only" onchange="handleReqUpload(event,'${id}')"></label>
        </div>`;
      }).join('')}</div>
      <p class="field-hint">Upload each requirement as an image (JPG, PNG, WEBP) or PDF, up to 5 MB. Tick “Original checked” only after seeing the original document.</p>
      <div class="form-row" style="margin-top:1.1rem">
        <div class="form-group"><label class="form-label req" for="en-sig-guardian">Parent's / Guardian's signature</label>
          <canvas id="en-sig-guardian" class="sig-pad" width="360" height="130" role="img" aria-label="Signature pad for the parent or guardian"></canvas>
          <button type="button" class="btn-outline btn-sm" style="margin-top:.4rem" onclick="clearSigPad('en-sig-guardian')">Clear</button></div>
        <div class="form-group"><label class="form-label req" for="en-sig-student">Student's signature</label>
          <canvas id="en-sig-student" class="sig-pad" width="360" height="130" role="img" aria-label="Signature pad for the student"></canvas>
          <button type="button" class="btn-outline btn-sm" style="margin-top:.4rem" onclick="clearSigPad('en-sig-student')">Clear</button></div>
      </div>`;
}
async function handleReqUpload(e, reqId) {
  const f = e.target.files[0];
  if (!f) return;
  captureEnrollStep();
  try {
    const old = enrollData['en-doc-' + reqId];
    const meta = await storeUpload(f, { draftOf: currentUser().id, req: reqId });
    enrollData['en-doc-' + reqId] = meta;
    enrollData[reqId] = false;
    if (old && old.id) FILES.del(old.id).catch(() => {});
    saveEnrollDraft();
    toast(`${f.name} uploaded.`);
  } catch (err) {
    toast(err.message, 'error');
  }
  document.getElementById('enroll-content').innerHTML = enroll3();
  mountSigPads();
  refreshReqMarks();
}
function enroll4() {
  const grade = ev('en-grade', '7');
  const fees = feesFor(grade);
  const v = ev('en-voucher');
  const d = ev('en-discount', 'none');
  const pf = ev('en-doc-vproof', null);
  const gross = fees.tuition + fees.misc,
    disc = Math.min(gross, DISCOUNT_AMT[d] || 0),
    net = gross - disc;
  return `
      <div class="form-row">
        <div class="form-group"><label class="form-label" for="en-voucher">Voucher (optional)</label>
          <select class="form-input" id="en-voucher" onchange="captureEnrollStep();document.getElementById('enroll-content').innerHTML=enroll4();refreshReqMarks()"><option value="" ${evSel('en-voucher', '')}>None / not yet applied</option>${levelOf(grade) === 'JHS' ? `<option value="ESC" ${evSel('en-voucher', 'ESC')}>ESC grant (JHS) · ${peso(VOUCHER_AMT.ESC)}</option>` : `<option value="SHS" ${evSel('en-voucher', 'SHS')}>SHS Government Voucher · ${peso(VOUCHER_AMT.SHS)}</option>`}</select></div>
        <div class="form-group"><label class="form-label" for="en-discount">Discount (optional)</label>
          <select class="form-input" id="en-discount" onchange="captureEnrollStep();document.getElementById('enroll-content').innerHTML=enroll4();refreshReqMarks()">${Object.keys(
            DISCOUNT_AMT,
          )
            .map(
              (k) =>
                `<option value="${k}" ${evSel('en-discount', k)}>${DISCOUNT_LABEL[k]}${DISCOUNT_AMT[k] ? ' (' + peso(DISCOUNT_AMT[k]) + ' off)' : ''}</option>`,
            )
            .join('')}</select></div>
      </div>
      ${
        v
          ? `<fieldset class="avail-set"><legend>${esc(v)} voucher eligibility</legend>
        <div class="form-group"><label class="form-label" for="en-vground">Eligibility ground</label><select class="form-input" id="en-vground" required><option value="">Select ground…</option>${VOUCHER_GROUNDS.map((g) => `<option ${evSel('en-vground', g)}>${esc(g)}</option>`).join('')}</select></div>
        <div class="req-item"><div class="req-main"><div class="req-name">Supporting proof / certificate${pf ? '' : REQ_MARK}</div><div class="req-state">${pf ? `${chip('req', 'submitted', 'Uploaded')} <button type="button" class="link-btn" onclick="openStoredFile('${pf.id}')">${esc(pf.name)}</button>` : chip('req', 'pending', 'Required')}</div></div>
          <label class="btn-outline btn-sm req-up">${pf ? 'Replace' : 'Upload proof'}<input type="file" class="sr-only" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" onchange="handleVoucherProof(event)"></label></div>
        <p class="field-hint">JPG, PNG, WEBP or PDF up to 5 MB. The Branch Head checks it before approving the voucher.</p></fieldset>`
          : ''
      }
      ${d === 'sibling' ? '<div class="alert-box alert-info" style="margin-bottom:.75rem"><p>Sibling discount</p><small>On confirmation you will pick the enrolled sibling. Both students are then linked to the same guardian account.</small></div>' : ''}
      <div class="fee-box">
        <div class="sum-row"><span class="sum-label">Tuition fee (${levelOf(grade)})</span><span class="sum-val">${peso(fees.tuition)}</span></div>
        <div class="sum-row"><span class="sum-label">Miscellaneous fees</span><span class="sum-val">${peso(fees.misc)}</span></div>
        ${disc ? `<div class="sum-row"><span class="sum-label">${esc(DISCOUNT_LABEL[d])} discount</span><span class="sum-val" style="color:var(--green)">− ${peso(disc)}</span></div>` : ''}
        ${v ? `<div class="sum-row"><span class="sum-label">${esc(v)} voucher (pending approval)</span><span class="sum-val td-muted">${peso(VOUCHER_AMT[v])} not yet deducted</span></div>` : ''}
        <div class="sum-row"><span>Amount due now</span><span>${peso(net)}</span></div>
        ${v ? `<p class="td-muted" style="margin-top:.4rem">If the voucher is approved after payments, the fees drop by ${peso(VOUCHER_AMT[v])} and any overpayment becomes a refund.</p>` : ''}
      </div>
      <fieldset class="avail-set"><legend>First payment (optional)</legend>
        <div class="form-row"><div class="form-group" style="margin:0"><label class="form-label" for="en-pay-amt">Amount (₱)</label><input class="form-input" id="en-pay-amt" type="number" min="0" step="0.01" value="${esc(ev('en-pay-amt'))}" placeholder="e.g. 5000"></div>
        <div class="form-group" style="margin:0"><label class="form-label" for="en-pay-ch">Channel</label><select class="form-input input-compact" id="en-pay-ch"><option value="cash" ${evSel('en-pay-ch', 'cash')}>Cash</option><option value="gcash" ${evSel('en-pay-ch', 'gcash')}>GCash</option><option value="bank" ${evSel('en-pay-ch', 'bank')}>Bank transfer</option></select></div></div>
        <div class="form-group" style="margin:.6rem 0 0"><label class="form-label" for="en-pay-ref">Reference no. (GCash / bank)</label><input class="form-input input-compact" id="en-pay-ref" value="${esc(ev('en-pay-ref'))}" maxlength="40"></div>
        <p class="td-muted" style="margin-top:.4rem">The receipt for this first enrollment payment prints with an “ENROLLED” watermark.</p>
      </fieldset>`;
}
async function handleVoucherProof(e) {
  const f = e.target.files[0];
  if (!f) return;
  captureEnrollStep();
  try {
    const old = enrollData['en-doc-vproof'];
    const meta = await storeUpload(f, { draftOf: currentUser().id, req: 'voucher-proof' });
    enrollData['en-doc-vproof'] = meta;
    if (old && old.id) FILES.del(old.id).catch(() => {});
    saveEnrollDraft();
    toast(`${f.name} uploaded.`);
  } catch (err) {
    toast(err.message, 'error');
  }
  document.getElementById('enroll-content').innerHTML = enroll4();
  refreshReqMarks();
}
/* Required fields of the current step. Empty ones always show a red ! on their label; after a blocked
       Continue, invalid ones also get a red border until they are fixed. Hidden fields are skipped. */
function fieldLabel(el) {
  return (
    document.querySelector(`#enroll-content label[for="${el.id}"]`) ||
    el.closest('.form-group')?.querySelector('.form-label')
  );
}
function fieldProblem(el) {
  const v = String(el.value || '').trim();
  if (!v) return 'is required';
  if (el.dataset.rule === 'name' && !NAME_OK(v))
    return 'may contain letters, spaces, hyphens and periods only';
  if (el.id === 'en-contact' && !PHONE_OK(v))
    return 'must be an 11-digit mobile number starting with 09';
  if (el.type === 'email' && !EMAIL_OK(v)) return 'must be a valid email address';
  if (el.id === 'en-lrn') {
    if (!/^\d{12}$/.test(v)) return 'must be exactly 12 digits';
    if (!el.readOnly && getStudents().some((s) => s.lrn === v))
      return 'already belongs to an enrolled student';
  }
  if (el.type === 'date' && ((el.min && v < el.min) || (el.max && v > el.max)))
    return el.id === 'en-dob'
      ? 'must make the student 10 to 25 years old'
      : 'cannot be a future date';
  if (
    el.type === 'number' &&
    (isNaN(+v) || (el.min !== '' && +v < +el.min) || (el.max !== '' && +v > +el.max))
  )
    return 'is out of range';
  return '';
}
function refreshReqMarks(show) {
  let first = null;
  document.querySelectorAll('#enroll-content [required]').forEach((el) => {
    const lab = fieldLabel(el);
    if (!lab) return;
    lab.classList.add('req');
    const bad = el.closest('[hidden]') ? '' : fieldProblem(el);
    if (show) el.classList.toggle('is-invalid', !!bad);
    else if (!bad) el.classList.remove('is-invalid');
    const flag = !!bad && (!String(el.value || '').trim() || el.classList.contains('is-invalid'));
    const m = lab.querySelector('.req-mark');
    if (flag && !m) lab.insertAdjacentHTML('beforeend', REQ_MARK);
    if (!flag && m) m.remove();
    el.setAttribute('aria-invalid', flag ? 'true' : 'false');
    if (bad && !first) first = { el, lab, bad };
  });
  return first;
}
function validateEnrollStep() {
  const f = refreshReqMarks(true);
  if (f) {
    toast(`${f.lab.textContent.replace(/!\s*$/, '').trim()} ${f.bad}.`, 'error');
    f.el.focus();
    return false;
  }
  if (enrollStep === 3) {
    const miss = [
      ['en-sig-guardian', 'en-guardian-sig', "parent's / guardian's signature"],
      ['en-sig-student', 'en-student-sig', "student's signature"],
    ].filter(([c, k]) => {
      const bad = !enrollData[k];
      document.getElementById(c)?.classList.toggle('is-invalid', bad);
      return bad;
    });
    refreshSigMarks();
    if (miss.length) {
      toast(`Draw the ${miss.map((x) => x[2]).join(' and the ')} before continuing.`, 'error');
      return false;
    }
  }
  if (enrollStep === 4) {
    if (ev('en-voucher') && !ev('en-doc-vproof', null)) {
      toast('Upload the supporting proof or certificate for the voucher.', 'error');
      return false;
    }
    const amt = parseFloat(ev('en-pay-amt')) || 0;
    if (amt < 0) {
      toast('The first payment cannot be negative.', 'error');
      return false;
    }
    if (
      amt > 0 &&
      ev('en-pay-ch', 'cash') !== 'cash' &&
      String(ev('en-pay-ref')).trim().length < 4
    ) {
      toast('Enter the GCash or bank reference number for the first payment.', 'error');
      return false;
    }
  }
  if (enrollStep === 5 && !document.getElementById('en-verify')?.checked) {
    toast('Tick the certification box before confirming.', 'error');
    return false;
  }
  return true;
}
function enrollNext() {
  captureEnrollStep();
  if (enrollStep === 1) {
    const br = document.getElementById('en-branch')?.value || enrollBranchDefault(),
      gr = document.getElementById('en-grade')?.value;
    if (!enrollBranches().includes(br)) {
      toast(`You can only enroll students into ${enrollBranches().join(' or ')}.`, 'error');
      return;
    }
    if (!getSections().some((s) => String(s.grade) === String(gr) && s.branch === br)) {
      toast(
        `${br} has no Grade ${gr} section yet, so the student would not appear in any class. A Branch Head can add one under Sections; your form is saved.`,
        'error',
      );
      return;
    }
  }
  if (!validateEnrollStep()) return;
  if (enrollStep < 5) {
    enrollStep++;
    saveEnrollDraft();
    showEnrollStep();
    return;
  }
  askGuardianDecision();
}
function enrollBack() {
  if (enrollStep > 1) {
    captureEnrollStep();
    enrollStep--;
    saveEnrollDraft();
    showEnrollStep();
  }
}
// Siblings: same last name → ask; siblings may share one guardian account
function askGuardianDecision() {
  const lname = String(ev('en-lname')).trim(),
    branch = enrollBranches().includes(ev('en-branch')) ? ev('en-branch') : enrollBranchDefault();
  const same = getStudents().filter(
    (s) => s.lname.trim().toLowerCase() === lname.toLowerCase() && s.branch === branch,
  );
  const sib = ev('en-discount', 'none') === 'sibling';
  if (!same.length) {
    if (sib) {
      toast(
        `A sibling discount needs a sibling already enrolled in ${branch}. No enrolled student is named ${lname}. Choose another discount in step 4.`,
        'error',
      );
      return;
    }
    finalizeEnrollment({ mode: 'new' });
    return;
  }
  const users = DB.get('users') || [];
  openForm(
    'Possible siblings found',
    `
        <p>${same.length === 1 ? 'One enrolled student has' : `${same.length} enrolled students have`} the last name <strong>${esc(lname)}</strong>:</p>
        <ul class="sib-list">${same
          .map((s) => {
            const g = users.find((u) => u.id === s.guardianId);
            return `<li><strong>${esc(s.fname)} ${esc(s.lname)}</strong> · Grade ${s.grade}${s.section ? ' - ' + esc(s.section) : ''}<br><span class="td-muted">Guardian account: ${g ? esc(fullName(g)) + ' (' + esc(g.username) + ')' : 'none yet'}</span></li>`;
          })
          .join('')}</ul>
        <fieldset class="avail-set"><legend>Is ${esc(ev('en-fname'))} a sibling of ${same.length === 1 ? 'this student' : 'one of them'}?</legend>
          <label class="radio-row"><input type="radio" name="gd-sib" value="yes" onchange="gdRefresh()" ${sib ? 'checked' : ''}> Yes, they are siblings</label>
          <label class="radio-row"><input type="radio" name="gd-sib" value="no" onchange="gdRefresh()" ${sib ? 'disabled' : ''}> No, not related${sib ? ' (not possible with a sibling discount)' : ''}</label></fieldset>
        <div id="gd-more" ${sib ? '' : 'hidden'}>
          <div class="form-group"><label class="form-label" for="gd-which">Sibling</label><select class="form-input" id="gd-which" onchange="gdRefresh()">${same.map((s) => `<option value="${s.id}">${esc(s.fname)} ${esc(s.lname)} (Grade ${s.grade})</option>`).join('')}</select></div>
          <fieldset class="avail-set"><legend>Guardian account</legend>
            <label class="radio-row"><input type="radio" name="gd-acct" value="existing" checked onchange="gdRefresh()"> <span id="gd-existing-label">Use the sibling's guardian account</span></label>
            <label class="radio-row"><input type="radio" name="gd-acct" value="new" onchange="gdRefresh()" ${sib ? 'disabled' : ''}> Create a separate guardian account${sib ? ' (not allowed with a sibling discount)' : ''}</label></fieldset>
        </div><div id="gd-msg" role="alert"></div>`,
    [
      ['Back', 'btn-outline', "closeModal('modal-form')"],
      ['Confirm enrollment', 'btn-primary', 'gdSubmit()'],
    ],
  );
  gdRefresh();
}
function gdRefresh() {
  const yes = (document.querySelector('input[name=gd-sib]:checked') || {}).value === 'yes';
  const more = document.getElementById('gd-more');
  if (more) more.hidden = !yes;
  const s = studentById(Number((document.getElementById('gd-which') || {}).value));
  const g = s && s.guardianId ? (DB.get('users') || []).find((u) => u.id === s.guardianId) : null;
  const lab = document.getElementById('gd-existing-label');
  if (lab)
    lab.textContent = g
      ? `Use the existing account of ${fullName(g)} (${g.username})`
      : `${s ? s.fname : 'The sibling'} has no guardian account yet: create one shared account for both`;
}
function gdSubmit() {
  const ans = (document.querySelector('input[name=gd-sib]:checked') || {}).value;
  if (!ans) {
    document.getElementById('gd-msg').innerHTML =
      '<div class="alert-box alert-danger"><p>Choose whether the students are siblings.</p></div>';
    return;
  }
  if (ans === 'no') {
    closeModal('modal-form');
    finalizeEnrollment({ mode: 'new' });
    return;
  }
  const sibId = Number(document.getElementById('gd-which').value);
  const acct = (document.querySelector('input[name=gd-acct]:checked') || {}).value || 'existing';
  closeModal('modal-form');
  finalizeEnrollment({ mode: acct === 'new' ? 'new' : 'link', siblingId: sibId });
}
async function finalizeEnrollment(decision) {
  const btn = document.getElementById('enroll-next');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving…';
  }
  try {
    const fname = String(ev('en-fname')).trim(),
      lname = String(ev('en-lname')).trim();
    const grade = ev('en-grade', '7'),
      strand = ev('en-strand', 'JHS'),
      branch = enrollBranches().includes(ev('en-branch')) ? ev('en-branch') : enrollBranchDefault();
    const transferee = ev('en-transfer') === 'yes';
    const lrn = transferee ? String(ev('en-lrn-manual')).trim() : ev('en-lrn-auto');
    if (!/^\d{12}$/.test(lrn || '')) throw new Error('The LRN must be exactly 12 digits (step 1).');
    if (getStudents().some((s) => s.lrn === lrn))
      throw new Error(
        transferee
          ? 'This LRN already belongs to an enrolled student (step 1).'
          : 'This LRN is already used. Start over to get a new one.',
      );
    const voucher = ev('en-voucher'),
      discount = ev('en-discount', 'none');
    const sibling = decision.siblingId ? studentById(decision.siblingId) : null;
    const sibGuardian =
      sibling && sibling.guardianId
        ? (DB.get('users') || []).find((u) => u.id === sibling.guardianId)
        : null;
    const needNew = decision.mode === 'new' || (decision.mode === 'link' && !sibGuardian);
    const pw = needNew ? SEC.randomPassword() : null;
    const hash = needNew ? await SEC.hash(pw) : null;
    const reqs = {};
    ENROLL_REQS.forEach(([id]) => {
      const f = enrollData['en-doc-' + id];
      reqs[REQ_KEY[id]] = f
        ? {
            status: enrollData[id] ? 'completed' : 'submitted',
            file: f,
            updatedAt: new Date().toISOString(),
            by: fullName(currentUser()),
          }
        : { status: 'pending' };
    });
    const details = {
      gender: ev('en-gender'),
      dob: ev('en-dob'),
      birthplace: ev('en-birthplace'),
      religion: ev('en-religion'),
      age: ev('en-age'),
      siblings: ev('en-siblings'),
      transferee: ev('en-transfer'),
      schoolLastAttended: ev('en-schoollast'),
      scholarshipGrant: ev('en-scholarship'),
      vaccinated: ev('en-vaccinated'),
      vaxBrand: ev('en-vaxbrand'),
      vaxDate1: ev('en-vaxdate1'),
      vaxDate2: ev('en-vaxdate2'),
      guardianName: ev('en-guardian-name'),
      guardianEmail: String(ev('en-guardian-email')).trim().toLowerCase(),
      guardianRelationship: ev('en-guardian-relationship'),
      guardianEducation: ev('en-guardian-education'),
      guardianOccupation: ev('en-guardian-occupation'),
      guardianIncome: ev('en-guardian-income'),
      address: ev('en-address'),
      contact: ev('en-contact'),
      motherName: ev('en-mother-name'),
      motherOccupation: ev('en-mother-occupation'),
      fatherName: ev('en-father-name'),
      fatherOccupation: ev('en-father-occupation'),
      guardianSignature: enrollData['en-guardian-sig'] || '',
      studentSignature: enrollData['en-student-sig'] || '',
      verifiedBy: fullName(currentUser()),
      verifiedAt: now(),
    };
    const creds = [];
    let sid,
      pid = null;
    DB.tx(() => {
      const users = DB.get('users') || [];
      let gid = sibGuardian && decision.mode === 'link' ? sibGuardian.id : null;
      if (needNew) {
        const g = guardianRecord(
          {
            name: ev('en-guardian-name'),
            relationship: ev('en-guardian-relationship'),
            contact: ev('en-contact'),
            email: String(ev('en-guardian-email')).trim().toLowerCase(),
            studentLname: lname,
            lrn,
            branch,
          },
          hash,
          users,
        );
        DB.push('users', g);
        gid = g.id;
        creds.push({
          title: `${fullName(g)} (guardian)`,
          username: g.username,
          password: pw,
          students: [fname + ' ' + lname]
            .concat(
              decision.mode === 'link' && sibling ? [sibling.fname + ' ' + sibling.lname] : [],
            )
            .join(', '),
        });
        auditLog(
          'Guardian account created',
          'users',
          g.id,
          `${fullName(g)} (${g.username}) for ${fname} ${lname}`,
        );
        if (decision.mode === 'link' && sibling) {
          DB.update('students', sibling.id, { guardianId: g.id });
          auditLog(
            'Guardian linked',
            'students',
            sibling.id,
            `${sibling.fname} ${sibling.lname} linked to ${g.username}`,
          );
        }
      } else {
        auditLog(
          'Guardian linked',
          'users',
          gid,
          `${fname} ${lname} added to existing guardian account ${sibGuardian.username}`,
        );
      }
      const chosen = sectionById(Number(ev('en-section')));
      const sec =
        chosen && chosen.branch === branch && String(chosen.grade) === String(grade)
          ? chosen
          : pickSection(grade, branch, strand); /* never a section from another branch or grade */
      if (!sec)
        throw new Error(
          `${branch} has no Grade ${grade} section yet. Add one under Sections, then confirm again.`,
        );
      sid = DB.nextId('students');
      DB.push('students', {
        id: sid,
        lrn,
        fname,
        lname,
        grade,
        sectionId: sec ? sec.id : null,
        section: sec ? sec.name : '',
        strand,
        branch,
        sy: SY_KEY,
        status: 'enrolled',
        fees: feesFor(grade),
        voucher: voucher || '',
        voucherAmt: voucher ? VOUCHER_AMT[voucher] : 0,
        voucherStatus: voucher ? 'pending' : 'none',
        discount,
        ...(voucher
          ? {
              voucherGround: ev('en-vground'),
              voucherProof: enrollData['en-doc-vproof'] || null,
              voucherAppliedAt: new Date().toISOString(),
            }
          : {}),
        guardianId: gid,
        requirements: reqs,
        enrollmentDetails: details,
        enrolledAt: new Date().toISOString(),
        enrolledBy: fullName(currentUser()),
        balance: 0,
      });
      recomputeStudent(sid);
      if (discount === 'sibling' && sibling && sibling.discount !== 'sibling') {
        // the sibling keeps their own discount; the link itself is what the policy requires
      }
      auditLog(
        'Student enrolled',
        'students',
        sid,
        `${fname} ${lname} - Grade ${grade} ${strand} · LRN ${lrn}`,
      );
      const amt = parseFloat(ev('en-pay-amt')) || 0;
      if (amt > 0)
        pid = postPayment({
          sid,
          amount: Math.round(amt * 100) / 100,
          channel: ev('en-pay-ch', 'cash'),
          type: 'enrollment',
          notes: 'First payment at enrollment',
          ref: String(ev('en-pay-ref')).trim(),
        });
    });
    if (!voucher && enrollData['en-doc-vproof'])
      FILES.del(enrollData['en-doc-vproof'].id).catch(
        () => {},
      ); /* proof uploaded, then voucher dropped */
    DB.remove(draftKey());
    enrollData = {};
    enrollStep = 1;
    navigate(
      'enroll',
    ); /* a fresh form under the pop-up, so closing it any way (not only Done) leaves no stuck "Saving…" button */
    window.__lastCreds = creds;
    const s = studentById(sid);
    openForm(
      'Enrollment complete',
      `<div class="alert-box alert-success"><p>✓ ${esc(fname)} ${esc(lname)} is enrolled</p><small>LRN ${esc(lrn)} · Grade ${esc(grade)}${s.section ? ' - ' + esc(s.section) : ''} · balance ${peso(s.balance)}</small></div>
          ${creds.length ? `<h3 class="form-label" style="margin-top:1rem">Guardian sign-in</h3>${credentialsHTML(creds)}` : `<p style="margin-top:.75rem">Linked to the existing guardian account <strong>${esc(sibGuardian.username)}</strong>. The guardian sees both students on their dashboard.</p>`}`,
      [
        ...(creds.length
          ? [['Print guardian slip', 'btn-outline', 'printCredentials(window.__lastCreds)']]
          : []),
        ...(pid
          ? [['View receipt', 'btn-outline', `closeModal('modal-form');showOR(${pid})`]]
          : []),
        [
          'Done',
          'btn-primary',
          "window.__lastCreds=null;closeModal('modal-form');navigate('students')",
        ],
      ],
    );
  } catch (e) {
    toast('Enrollment was not saved: ' + e.message, 'error');
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Confirm enrollment ✓';
    }
  }
}

// Removing a student: reasons are required and kept; the guardian account goes only if nobody else uses it
const REMOVAL_REASONS = [
  'Transferred to another school',
  'Stopped schooling / dropped out',
  'Family relocated',
  'Financial reasons',
  'Health reasons',
  'Duplicate or wrong record',
];
function removeStudent(sid) {
  if (!canRemoveStudents()) {
    toast('Your role cannot remove students.', 'error');
    return;
  }
  const s = studentById(sid);
  if (!s) return;
  const g = s.guardianId ? (DB.get('users') || []).find((u) => u.id === s.guardianId) : null;
  const others = g ? guardianStudents(g.id).filter((x) => x.id !== sid) : [];
  openForm(
    `Remove ${s.fname} ${s.lname}?`,
    `
        <p>This removes the student from the enrollment list. Payments and receipts stay in the records, and the removal is logged.</p>
        <fieldset class="avail-set"><legend>Reason for removal (choose at least one)</legend>
          ${REMOVAL_REASONS.map((r, i) => `<label class="radio-row"><input type="checkbox" class="rm-r" value="${esc(r)}"> ${esc(r)}</label>`).join('')}
          <label class="radio-row"><input type="checkbox" id="rm-other-cb" onchange="document.getElementById('rm-other').disabled=!this.checked;if(this.checked)document.getElementById('rm-other').focus()"> Others (please specify)</label>
          <label class="sr-only" for="rm-other">Other reason</label><input class="form-input" id="rm-other" disabled maxlength="200" placeholder="Describe the reason">
        </fieldset>
        <div class="alert-box ${others.length ? 'alert-info' : 'alert-warn'}"><p>Guardian account</p><small>${!g ? 'This student has no guardian account.' : others.length ? `${esc(fullName(g))} (${esc(g.username)}) stays active because it is still linked to ${others.map((o) => esc(o.fname + ' ' + o.lname)).join(', ')}. Only ${esc(s.fname)} is unlinked.` : `${esc(fullName(g))} (${esc(g.username)}) has no other students, so the account will be deleted.`}</small></div>
        ${s.excess > 0 ? `<div class="alert-box alert-warn"><p>Refund still owed: ${peso(s.excess)}</p><small>The refund record is kept so it can still be released.</small></div>` : ''}
        <div id="rm-msg" role="alert"></div>`,
    [
      ['Cancel', 'btn-outline', "closeModal('modal-form')"],
      ['Remove student', 'btn-danger', `doRemoveStudent(${sid})`],
    ],
  );
}
function doRemoveStudent(sid) {
  const s = studentById(sid);
  if (!s) return;
  const reasons = [...document.querySelectorAll('.rm-r:checked')].map((x) => x.value);
  const otherOn = document.getElementById('rm-other-cb').checked,
    other = document.getElementById('rm-other').value.trim();
  const msg = (t) => {
    document.getElementById('rm-msg').innerHTML =
      `<div class="alert-box alert-danger"><p>${t}</p></div>`;
  };
  if (!reasons.length && !otherOn) return msg('Choose at least one reason.');
  if (otherOn && other.length < 3) return msg('Describe the other reason.');
  const all = otherOn ? reasons.concat('Others: ' + other) : reasons;
  try {
    DB.tx(() => {
      const g = s.guardianId ? (DB.get('users') || []).find((u) => u.id === s.guardianId) : null;
      const others = g ? guardianStudents(g.id).filter((x) => x.id !== sid) : [];
      DB.push('removed_students', {
        ...s,
        removalId: DB.nextId('removed_students'),
        reasons: all,
        removedAt: new Date().toISOString(),
        removedBy: fullName(currentUser()),
        removedById: currentUser().id,
        removedByRole: currentUser().role,
        guardianDeleted: !!(g && !others.length),
      });
      DB.delete('students', sid);
      auditLog(
        'Student removed',
        'students',
        sid,
        `${s.fname} ${s.lname} (LRN ${s.lrn}) · reason: ${all.join('; ')}`,
      );
      if (g && !others.length) {
        DB.delete('users', g.id);
        auditLog(
          'Guardian account deleted',
          'users',
          g.id,
          `${fullName(g)} (${g.username}): no students linked`,
        );
      } else if (g)
        auditLog(
          'Guardian account kept',
          'users',
          g.id,
          `${g.username} still linked to ${others.map((o) => o.fname + ' ' + o.lname).join(', ')}`,
        );
      notifyBranchHead(
        s.branch,
        `Student removed: ${s.fname} ${s.lname} (Grade ${s.grade}) — ${all.join('; ')}`,
      );
    });
  } catch (e) {
    return msg('Nothing was removed: ' + e.message);
  }
  closeModal('modal-form');
  toast(`${s.fname} ${s.lname} was removed.`);
  navigate('students');
}
