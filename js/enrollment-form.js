'use strict';

// Enrollment
// enrollData helpers (fixes prior bug where field values reset between steps)
function isCanvasBlank(c) {
  const ctx = c.getContext('2d');
  if (!ctx) return true;
  const p = ctx.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < p.length; i += 4) {
    if (p[i] !== 0) return false;
  }
  return true;
}
const enrollBranchDefault = () =>
  currentUser() && currentUser().branch !== 'All Branches' ? currentUser().branch : 'Patnubay';
// staff tied to one branch can only enroll into that branch; only all-branch accounts get a choice
const enrollBranches = () =>
  currentUser() && currentUser().branch && currentUser().branch !== 'All Branches'
    ? [currentUser().branch]
    : ['Patnubay', 'Noveleta'];
function refillEnrollSections() {
  const el = document.getElementById('en-section');
  if (!el) return;
  el.innerHTML = sectionOptions(
    document.getElementById('en-grade').value,
    '',
    document.getElementById('en-branch')?.value || enrollBranchDefault(),
  );
  refreshReqMarks();
}
// Birthdate limits for a Junior / Senior High learner: 10 to 25 years old today
function dobLimits() {
  const d = new Date();
  return {
    max: ymd(new Date(d.getFullYear() - 10, d.getMonth(), d.getDate())),
    min: ymd(new Date(d.getFullYear() - 26, d.getMonth(), d.getDate() + 1)),
  };
}
function ageFrom(dob) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob || '')) return '';
  const b = new Date(dob + 'T00:00:00'),
    n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate()))
    a--;
  return a >= 0 ? String(a) : '';
}
const REQ_MARK = '<span class="req-mark" aria-hidden="true" title="Still needed">!</span>';
function enroll1() {
  const L = dobLimits(),
    tr = ev('en-transfer', 'no') === 'yes',
    vax = ev('en-vaccinated', 'no') === 'yes';
  return `
      <div class="alert-box alert-info" style="margin-bottom:1rem"><p>Student Information - matches the official MTCGS enrollment form</p><small>Bold labels are required. A red ${REQ_MARK} marks what still needs an answer.</small></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-grade">Grade level</label>
        <select class="form-input input-compact" id="en-grade" required onchange="refillEnrollSections()">${['7', '8', '9', '10', '11', '12'].map((g) => `<option ${evSel('en-grade', g)}>${g}</option>`).join('')}</select></div>
      <div class="form-group"><label class="form-label" for="en-transfer">Transferee?</label>
        <select class="form-input" id="en-transfer" required onchange="toggleTransferee()"><option value="no" ${evSel('en-transfer', 'no')}>No - returning/incoming</option><option value="yes" ${evSel('en-transfer', 'yes')}>Yes - transferee</option></select></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-lrn" id="lrn-lbl">${tr ? 'LRN (transferee)' : 'LRN (auto-generated)'}</label>
        <input class="form-input input-compact" id="en-lrn" required data-rule="digits" inputmode="numeric" maxlength="12" autocomplete="off" value="${esc(tr ? ev('en-lrn-manual') : ev('en-lrn-auto'))}" ${tr ? '' : 'readonly'} aria-describedby="lrn-hint" style="font-weight:600;letter-spacing:.04em"/>
        <div class="field-hint" id="lrn-hint">${tr ? 'Type the 12-digit DepEd LRN from the previous school.' : 'System-generated Learner Reference Number - no manual entry needed'}</div></div>
      <div class="form-group"><label class="form-label" for="en-scholarship">Scholarship grant (optional)</label>
        <select class="form-input" id="en-scholarship"><option value="" ${evSel('en-scholarship', '')}>None</option><option value="ESC" ${evSel('en-scholarship', 'ESC')}>ESC</option><option value="SHS" ${evSel('en-scholarship', 'SHS')}>SHS Voucher</option><option value="Other" ${evSel('en-scholarship', 'Other')}>Other</option></select></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-fname">First name</label><input class="form-input" id="en-fname" required data-rule="name" maxlength="50" placeholder="Maria" value="${esc(ev('en-fname'))}"/></div>
      <div class="form-group"><label class="form-label" for="en-lname">Last name</label><input class="form-input" id="en-lname" required data-rule="name" maxlength="50" placeholder="Santos" value="${esc(ev('en-lname'))}"/></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-strand">Track &amp; Strand</label>
        <select class="form-input" id="en-strand" required>${['JHS', 'STEM', 'ABM', 'HUMSS', 'TVL', 'Arts & Design'].map((s) => `<option ${evSel('en-strand', s)}>${esc(s)}</option>`).join('')}</select></div>
      <div class="form-group"><label class="form-label" for="en-section">Section</label>
        <select class="form-input" id="en-section" required>${sectionOptions(ev('en-grade', '7'), ev('en-section'), ev('en-branch') || enrollBranchDefault())}</select></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-gender">Gender</label>
        <select class="form-input input-compact" id="en-gender" required><option value="" ${evSel('en-gender', '')}>Select…</option><option value="Male" ${evSel('en-gender', 'Male')}>Male</option><option value="Female" ${evSel('en-gender', 'Female')}>Female</option></select></div>
      <div class="form-group"><label class="form-label" for="en-dob">Birthdate</label><input class="form-input" type="date" id="en-dob" required min="${L.min}" max="${L.max}" value="${esc(ev('en-dob'))}" onchange="syncAge(true)" aria-describedby="dob-hint"/><div class="field-hint" id="dob-hint">The student must be 10 to 25 years old.</div></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-age">Age (from birthdate)</label><input class="form-input" type="number" id="en-age" readonly tabindex="-1" value="${esc(ageFrom(ev('en-dob')) || ev('en-age'))}" aria-describedby="dob-hint"/></div>
      <div class="form-group"><label class="form-label" for="en-siblings">No. of siblings</label><input class="form-input" type="number" min="0" max="20" id="en-siblings" required value="${esc(ev('en-siblings'))}"/></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-birthplace">Birthplace</label><input class="form-input" id="en-birthplace" required maxlength="100" value="${esc(ev('en-birthplace'))}"/></div>
      <div class="form-group"><label class="form-label" for="en-religion">Religion</label><input class="form-input" id="en-religion" required maxlength="60" value="${esc(ev('en-religion'))}"/></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-schoollast">School last attended</label><input class="form-input" id="en-schoollast" required maxlength="120" value="${esc(ev('en-schoollast'))}"/></div>
      <div class="form-group"><label class="form-label" for="en-branch">Branch</label>
        <select class="form-input" id="en-branch" required onchange="refillEnrollSections()"${enrollBranches().length === 1 ? ' aria-describedby="en-branch-note"' : ''}>${enrollBranches()
          .map(
            (b) =>
              `<option ${(enrollBranches().includes(ev('en-branch')) ? ev('en-branch') : enrollBranchDefault()) === b ? 'selected' : ''}>${b}</option>`,
          )
          .join('')}</select>
        ${enrollBranches().length === 1 ? `<div class="field-hint" id="en-branch-note">Students you enroll are added to your branch, ${esc(enrollBranches()[0])}.</div>` : ''}</div></div>
      <div class="card" style="background:var(--cream);box-shadow:none;padding:.9rem 1rem;margin-top:.5rem">
        <div class="form-label" style="margin-bottom:.6rem">Vaccination record</div>
        <div class="form-group"><label class="form-label" for="en-vaccinated">Vaccinated?</label>
          <select class="form-input input-compact" id="en-vaccinated" required onchange="toggleVaxFields(this.value)"><option value="no" ${evSel('en-vaccinated', 'no')}>No</option><option value="yes" ${evSel('en-vaccinated', 'yes')}>Yes</option></select></div>
        <div id="vax-more" ${vax ? '' : 'hidden'}>
          <div class="form-group"><label class="form-label" for="en-vaxbrand">Brand</label><input class="form-input" id="en-vaxbrand" required maxlength="60" value="${esc(ev('en-vaxbrand'))}"/></div>
          <div class="form-row"><div class="form-group" style="margin-bottom:0"><label class="form-label" for="en-vaxdate1">Date of 1st dose</label><input class="form-input" type="date" id="en-vaxdate1" required max="${localDate()}" value="${esc(ev('en-vaxdate1'))}"/></div>
          <div class="form-group" style="margin-bottom:0"><label class="form-label" for="en-vaxdate2">Date of 2nd dose (optional)</label><input class="form-input" type="date" id="en-vaxdate2" max="${localDate()}" value="${esc(ev('en-vaxdate2'))}"/></div></div>
        </div>
      </div>`;
}
function toggleVaxFields(v) {
  const m = document.getElementById('vax-more');
  if (m) m.hidden = v !== 'yes';
  refreshReqMarks();
}
// Not a transferee: the system LRN, read-only. Transferee: cleared so the registrar types the learner's existing 12-digit LRN.
function toggleTransferee() {
  const yes = document.getElementById('en-transfer')?.value === 'yes',
    el = document.getElementById('en-lrn');
  if (!el) return;
  el.readOnly = !yes;
  el.value = yes ? '' : ev('en-lrn-auto');
  el.classList.remove('is-invalid');
  if (yes) {
    enrollData['en-lrn-manual'] = '';
    el.focus();
  }
  document.getElementById('lrn-lbl').firstChild.textContent = yes
    ? 'LRN (transferee)'
    : 'LRN (auto-generated)';
  document.getElementById('lrn-hint').textContent = yes
    ? 'Type the 12-digit DepEd LRN from the previous school.'
    : 'System-generated Learner Reference Number - no manual entry needed';
  refreshReqMarks();
}
// Age always follows the birthdate; a birthdate outside the 10–25 range is refused
function syncAge(fromUser) {
  const d = document.getElementById('en-dob'),
    a = document.getElementById('en-age');
  if (!d || !a) return;
  if (d.value && ((d.min && d.value < d.min) || (d.max && d.value > d.max))) {
    if (fromUser)
      toast(
        'That birthdate is outside the allowed range: the student must be 10 to 25 years old.',
        'error',
      );
    d.value = '';
    a.value = '';
    d.classList.add('is-invalid');
    return;
  }
  a.value = ageFrom(d.value);
}
const INCOME_BRACKETS = [
  'Below ₱10,000',
  '₱10,000 – ₱19,999',
  '₱20,000 – ₱39,999',
  '₱40,000 – ₱69,999',
  '₱70,000 – ₱99,999',
  '₱100,000 and above',
];
function enroll2() {
  return `
      <div class="alert-box alert-info" style="margin-bottom:1rem"><p>Guardian &amp; family information</p><small>The guardian's own email is kept for school notices. The guardian signs in with the username issued when enrollment is confirmed.</small></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-guardian-name">Name of guardian</label><input class="form-input" id="en-guardian-name" required data-rule="name" maxlength="80" value="${esc(ev('en-guardian-name'))}"/></div>
      <div class="form-group"><label class="form-label" for="en-guardian-relationship">Relationship to student</label><input class="form-input" id="en-guardian-relationship" required maxlength="40" placeholder="e.g. Mother, Aunt" value="${esc(ev('en-guardian-relationship'))}"/></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-guardian-email">Guardian's personal email</label><input class="form-input" type="email" id="en-guardian-email" required maxlength="80" placeholder="e.g. maria.santos@gmail.com" value="${esc(ev('en-guardian-email'))}"/></div>
      <div class="form-group"><label class="form-label" for="en-contact">Contact no.</label><input class="form-input input-compact" id="en-contact" required data-rule="digits" inputmode="numeric" maxlength="11" placeholder="09XXXXXXXXX" value="${esc(ev('en-contact'))}" aria-describedby="contact-hint"/><div class="field-hint" id="contact-hint">11-digit mobile number starting with 09</div></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-guardian-education">Highest educational attainment</label><input class="form-input" id="en-guardian-education" required maxlength="80" value="${esc(ev('en-guardian-education'))}"/></div>
      <div class="form-group"><label class="form-label" for="en-guardian-occupation">Occupation</label><input class="form-input" id="en-guardian-occupation" required maxlength="80" value="${esc(ev('en-guardian-occupation'))}"/></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-guardian-income">Monthly household income</label><select class="form-input input-compact" id="en-guardian-income" required><option value="">Select bracket…</option>${INCOME_BRACKETS.map((b) => `<option ${evSel('en-guardian-income', b)}>${b}</option>`).join('')}</select></div>
      <div class="form-group"><label class="form-label" for="en-address">Complete address</label><input class="form-input" id="en-address" required maxlength="200" value="${esc(ev('en-address'))}"/></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-mother-name">Mother's maiden name</label><input class="form-input" id="en-mother-name" required data-rule="name" maxlength="80" value="${esc(ev('en-mother-name'))}"/></div>
      <div class="form-group"><label class="form-label" for="en-mother-occupation">Mother's occupation</label><input class="form-input" id="en-mother-occupation" required maxlength="80" value="${esc(ev('en-mother-occupation'))}"/></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label" for="en-father-name">Father's name</label><input class="form-input" id="en-father-name" required data-rule="name" maxlength="80" value="${esc(ev('en-father-name'))}"/></div>
      <div class="form-group"><label class="form-label" for="en-father-occupation">Father's occupation</label><input class="form-input" id="en-father-occupation" required maxlength="80" value="${esc(ev('en-father-occupation'))}"/></div></div>`;
}
const ENROLL_REQS = [
  ['en-req-sf9', 'Report card (SF9)'],
  ['en-req-goodmoral', 'Good moral certificate'],
  ['en-req-psa', 'PSA birth certificate'],
];
function enroll5() {
  const u = currentUser(),
    tr = ev('en-transfer') === 'yes',
    v = ev('en-voucher'),
    amt = parseFloat(ev('en-pay-amt')) || 0;
  const row = (l, x) =>
    `<div class="sum-row"><span class="sum-label">${l}</span><span class="sum-val">${esc(x || '—')}</span></div>`;
  return `<div class="alert-box alert-success" style="margin-bottom:1rem"><p>✓ Ready to confirm enrollment</p><small>Review everything below. Use ← Back to correct anything before confirming.</small></div>
      ${row('Student name', `${ev('en-fname')} ${ev('en-lname')}`)}
      ${row('LRN', tr ? ev('en-lrn-manual') + ' (transferee)' : ev('en-lrn-auto'))}
      ${row('Grade level', `Grade ${ev('en-grade')} - ${ev('en-strand')}`)}
      ${row('Section', (sectionById(Number(ev('en-section'))) || {}).name)}
      ${row('Birthdate / age', `${ev('en-dob')} · ${ev('en-age')} years old`)}
      ${row('Branch', ev('en-branch'))}
      ${row('Guardian', `${ev('en-guardian-name')} (${ev('en-guardian-relationship')})`)}
      ${row('Guardian contact', `${ev('en-contact')} · ${ev('en-guardian-email')}`)}
      ${row('Voucher', v ? `${v} · ${ev('en-vground')}` : 'None')}
      ${row('Discount', DISCOUNT_LABEL[ev('en-discount', 'none')])}
      ${row('First payment', amt > 0 ? `${peso(amt)} · ${CHANNEL_LABEL[ev('en-pay-ch', 'cash')]}` : 'None')}
      ${row('School year', SY)}
      <div class="sig-review">${[
        ['en-guardian-sig', 'Parent / guardian signature'],
        ['en-student-sig', 'Student signature'],
      ]
        .map(([k, l]) =>
          enrollData[k]
            ? `<figure><img src="${enrollData[k]}" alt="${l}"><figcaption>${l}</figcaption></figure>`
            : '',
        )
        .join('')}</div>
      <div style="display:flex;align-items:center;gap:.6rem;margin-top:1rem;padding:.75rem;background:var(--cream);border-radius:var(--radius)">
        <input type="checkbox" id="en-verify" style="width:16px;height:16px;accent-color:var(--gold)">
        <label for="en-verify" style="font-size:14px">I, <strong>${esc(u ? u.fname + ' ' + u.lname : 'Registrar')}</strong>, certify this enrollment record is complete and accurate.</label>
      </div>`;
}
function mountSigPads() {
  initSigPad('en-sig-guardian', 'en-guardian-sig');
  initSigPad('en-sig-student', 'en-student-sig');
  refreshSigMarks();
}
function refreshSigMarks() {
  [
    ['en-sig-guardian', 'en-guardian-sig'],
    ['en-sig-student', 'en-student-sig'],
  ].forEach(([c, k]) => {
    const cv = document.getElementById(c),
      lab = document.querySelector(`label[for="${c}"]`);
    if (!cv || !lab) return;
    const has = !!enrollData[k] || !isCanvasBlank(cv);
    const m = lab.querySelector('.req-mark');
    if (!has && !m) lab.insertAdjacentHTML('beforeend', REQ_MARK);
    if (has) {
      if (m) m.remove();
      cv.classList.remove('is-invalid');
    }
  });
}
function initSigPad(canvasId, dataKey) {
  const c = document.getElementById(canvasId);
  if (!c) return;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  ctx.strokeStyle = '#1a1a2e';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  if (enrollData[dataKey]) {
    const img = new Image();
    img.onload = () => ctx.drawImage(img, 0, 0);
    img.src = enrollData[dataKey];
  }
  let drawing = false,
    last = null;
  const pos = (e) => {
    const r = c.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    return { x: t.clientX - r.left, y: t.clientY - r.top };
  };
  const start = (e) => {
    drawing = true;
    last = pos(e);
    e.preventDefault();
  };
  const move = (e) => {
    if (!drawing) return;
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last = p;
    e.preventDefault();
  };
  const end = () => {
    if (!drawing) return;
    drawing = false;
    captureEnrollStep();
    refreshSigMarks();
    saveEnrollDraft();
  };
  c.addEventListener('mousedown', start);
  c.addEventListener('mousemove', move);
  window.addEventListener('mouseup', end);
  c.addEventListener('touchstart', start, { passive: false });
  c.addEventListener('touchmove', move, { passive: false });
  c.addEventListener('touchend', end);
}
function clearSigPad(canvasId) {
  const c = document.getElementById(canvasId);
  if (!c) return;
  const ctx = c.getContext('2d');
  if (ctx) ctx.clearRect(0, 0, c.width, c.height);
  const key = canvasId === 'en-sig-guardian' ? 'en-guardian-sig' : 'en-student-sig';
  delete enrollData[key];
  refreshSigMarks();
  saveEnrollDraft();
}
function refreshEnrollStepUI() {
  for (let i = 1; i <= ENROLL_STEPS.length; i++) {
    const n = document.getElementById(`step-num-${i}`);
    const l = document.getElementById(`step-lbl-${i}`);
    const c = document.getElementById(`step-conn-${i}`);
    if (n)
      n.className =
        'step-num ' + (i < enrollStep ? 'done' : i === enrollStep ? 'active' : 'pending');
    if (l) l.className = 'step-label ' + (i <= enrollStep ? 'active' : 'pending');
    if (c) c.className = 'step-connector ' + (i < enrollStep ? 'done' : '');
  }
}
function renderLIS() {
  const students = (DB.get('students') || []).filter(inMyBranch);
  document.getElementById('main-content').innerHTML = `
      <div class="card fade-up">
        <div class="card-header"><div><div class="card-title">LIS / EBEIS Export</div><div class="card-sub">CSV files you can open in Excel and upload to the DepEd portals</div></div></div>
        <div class="card-body">
          <div class="grid-eq" style="margin-bottom:1rem">
            <div class="alert-box alert-info"><p>LIS learner list</p><small>One row per learner: LRN, name, sex, birth date, grade, section, strand, school year.</small></div>
            <div class="alert-box alert-success"><p>EBEIS enrolment summary</p><small>Learner counts per grade and sex, for the school statistical report.</small></div>
          </div>
          <div style="display:flex;gap:.65rem;margin-bottom:1.25rem;flex-wrap:wrap">
            <button class="btn-primary" onclick="exportLIS('lis')">Download LIS CSV</button>
            <button class="btn-outline" onclick="exportLIS('ebeis')">Download EBEIS CSV</button>
          </div>
          <table class="data-table"><caption class="sr-only">Learners included in the export</caption><thead><tr><th scope="col">LRN</th><th scope="col">Last Name</th><th scope="col">First Name</th><th scope="col">Grade</th><th scope="col">Section</th><th scope="col">Strand</th></tr></thead>
          <tbody>${students.map((s) => `<tr><td class="td-muted">${esc(s.lrn)}</td><td class="td-bold">${esc(s.lname)}</td><td>${esc(s.fname)}</td><td>G${s.grade}</td><td>${esc(s.section || '')}</td><td>${esc(s.strand)}</td></tr>`).join('')}</tbody></table>
        </div>
      </div>`;
}
function exportLIS(kind) {
  const st = (DB.get('students') || []).filter(inMyBranch);
  if (kind === 'lis')
    downloadCSV(
      'LIS_Learners.csv',
      [
        [
          'LRN',
          'Last name',
          'First name',
          'Sex',
          'Birth date',
          'Grade',
          'Section',
          'Strand',
          'School year',
        ],
      ].concat(
        st.map((s) => {
          const d = s.enrollmentDetails || {};
          return [
            s.lrn,
            s.lname,
            s.fname,
            d.gender || '',
            d.dob || '',
            s.grade,
            s.section || '',
            s.strand,
            s.sy || SY_KEY,
          ];
        }),
      ),
    );
  else {
    const sex = (s) => ((s.enrollmentDetails || {}).gender || '').toLowerCase();
    downloadCSV(
      'EBEIS_Enrolment_Summary.csv',
      [['Grade', 'Male', 'Female', 'Not recorded', 'Total']].concat(
        [7, 8, 9, 10, 11, 12].map((g) => {
          const x = st.filter((s) => Number(s.grade) === g);
          return [
            g,
            x.filter((s) => sex(s) === 'male').length,
            x.filter((s) => sex(s) === 'female').length,
            x.filter((s) => !['male', 'female'].includes(sex(s))).length,
            x.length,
          ];
        }),
      ),
    );
  }
  auditLog(
    'Report downloaded',
    'students',
    0,
    (kind === 'lis' ? 'LIS learner list' : 'EBEIS summary') + ' exported',
  );
}

function renderSFReports() {
  const forms = [
    [
      'SF1',
      'School Register (Masterlist)',
      'sf1',
      'Every enrolled learner with LRN, sex, birth date, grade and section.',
    ],
    [
      'SF2',
      'Daily Attendance Report',
      null,
      'Needs daily attendance, which this system does not record yet.',
    ],
    [
      'SF3',
      'Books Issued & Returned',
      null,
      'Needs a textbook inventory, which this system does not record yet.',
    ],
    [
      'SF4',
      'Monthly Learner Movement',
      'sf4',
      'Enrolment counts per grade and section this school year.',
    ],
    [
      'SF5',
      'Report on Promotion & Proficiency',
      null,
      'Needs final grades, which this system does not record yet.',
    ],
    [
      'SF6',
      'Class Program',
      'sf6',
      'Every saved class program: time, subject, teacher, minutes per day and week.',
    ],
    [
      'SF7',
      'School Personnel Assignment',
      'sf7',
      "Each teacher's subjects, advisory class and weekly teaching minutes.",
    ],
    [
      'SF8',
      'Health & Nutrition Report',
      null,
      'Needs height and weight records, which this system does not record yet.',
    ],
    ['SF9', 'Report Card', null, 'Needs quarterly grades, which this system does not record yet.'],
    [
      'SF10',
      'Permanent Record',
      null,
      'Needs grades history, which this system does not record yet.',
    ],
  ];
  document.getElementById('main-content').innerHTML = `
      <div class="card fade-up">
        <div class="card-header"><div><div class="card-title">DepEd School Forms</div><div class="card-sub">Forms built from the records kept here download as CSV for Excel or Google Sheets</div></div></div>
        <div class="card-body"><div class="grid-eq">
          ${forms
            .map(
              ([
                code,
                name,
                fn,
                desc,
              ]) => `<div class="voucher-row" style="align-items:center;gap:.75rem">
            <div class="stu-av" style="background:var(--navy);color:var(--gold-light);font-size:10px;width:38px;height:38px;flex-shrink:0">${code}</div>
            <div style="flex:1"><div class="vou-label">${code} - ${name}</div><div class="td-muted">${desc}</div></div>
            ${fn ? `<button class="btn-outline btn-sm" onclick="exportSF('${fn}')">${ic('download')} Download</button>` : '<span class="badge bg-warn">Needs data</span>'}
          </div>`,
            )
            .join('')}
        </div></div>
      </div>`;
}
function exportSF(kind) {
  const studs = (DB.get('students') || []).filter(inMyBranch);
  const secs = mySections();
  const tag = (currentUser().branch || '').replace(/\s+/g, '');
  if (kind === 'sf1')
    downloadCSV(
      `SF1_School_Register_${tag}.csv`,
      [
        [
          'LRN',
          'Learner name',
          'Sex',
          'Birth date',
          'Grade',
          'Section',
          'Strand',
          'Branch',
          'School year',
        ],
      ].concat(
        studs.map((s) => {
          const d = s.enrollmentDetails || {};
          return [
            s.lrn,
            `${s.lname}, ${s.fname}`,
            d.gender || '',
            d.dob || '',
            s.grade,
            s.section || '',
            s.strand,
            s.branch,
            s.sy || SY_KEY,
          ];
        }),
      ),
    );
  if (kind === 'sf4')
    downloadCSV(
      `SF4_Learner_Movement_${tag}.csv`,
      [['Grade', 'Section', 'Enrolled learners']].concat(
        secs.map((s) => [s.grade, s.name, studs.filter((x) => x.sectionId === s.id).length]),
      ),
    );
  if (kind === 'sf6') {
    const rows = [
      [
        'Section',
        'Time',
        'Minutes per day',
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Minutes per week',
      ],
    ];
    secs.forEach((sec) => {
      const tt = getTimetables().find((t) => t.sectionId === sec.id);
      if (!tt) return;
      tt.rows.forEach((r) => {
        if (r.k === 'brk')
          rows.push([secLabel(sec), fmtRange(r.s, r.e), '', 'Break time', '', '', '', '', '']);
        else if (r.k === 'flag')
          rows.push([
            secLabel(sec),
            fmtRange(r.s, r.e),
            JHS_CREDIT.flagDay,
            'Flag Ceremony',
            'RHGP',
            'RHGP',
            'RHGP',
            'RHGP',
            JHS_CREDIT.flagWeek,
          ]);
        else
          rows.push([
            secLabel(sec),
            fmtRange(r.s, r.e),
            r.m,
            ...r.c.map((c) =>
              c && c.sub
                ? `${subjLabel(c.sub, sec)} (${tName(c.t === '@adviser' ? sec.adviser : c.t)})`
                : '',
            ),
            r.m * r.c.filter((c) => c && c.sub).length,
          ]);
      });
      const z = ttTotals(tt);
      rows.push([secLabel(sec), 'Total', z.day, '', '', '', '', '', z.week], []);
    });
    downloadCSV(`SF6_Class_Program_${tag}.csv`, rows);
  }
  if (kind === 'sf7') {
    const ents = allEntries();
    downloadCSV(
      `SF7_Personnel_Assignment_${tag}.csv`,
      [
        [
          'Teacher',
          'Specialization',
          'JHS subjects',
          'SHS subjects',
          'Advisory class',
          'Sections handled',
          'Credited minutes per week',
        ],
      ].concat(
        myTeachers().map((t) => {
          const ld = teacherLoad(t.id, ents);
          return [
            t.name,
            t.spec || '',
            (t.subjects || []).join('; '),
            (t.shs || []).join('; '),
            getSections()
              .filter((s) => s.adviser === t.id)
              .map(secLabel)
              .join('; '),
            ld.sections.map((i) => secLabel(sectionById(i))).join('; '),
            ld.week,
          ];
        }),
      ),
    );
  }
  auditLog('Report downloaded', 'reports', 0, kind.toUpperCase() + ' exported');
}

function renderMultiBranch() {
  const branches = ['Patnubay', 'Noveleta'];
  const students = DB.get('students') || [];
  const payments = DB.get('payments') || [];
  document.getElementById('main-content').innerHTML = `
      <div class="stats-grid fade-up">
        <div class="stat-card sc-gold"><div class="stat-icon si-gold">${ic('map')}</div><div class="stat-label">Total Branches</div><div class="stat-val">2</div></div>
        <div class="stat-card sc-green"><div class="stat-icon si-green">${ic('users')}</div><div class="stat-label">Total Students</div><div class="stat-val">${students.length}</div></div>
        <div class="stat-card sc-navy"><div class="stat-icon si-navy">${ic('dollar')}</div><div class="stat-label">Total Collections</div><div class="stat-val">${peso(payments.filter(countedPay).reduce((s, p) => s + p.amount, 0))}</div></div>
        <div class="stat-card sc-red"><div class="stat-icon si-red">${ic('file-text')}</div><div class="stat-label">Total Receivables</div><div class="stat-val">${peso(students.reduce((s, st) => s + st.balance, 0))}</div></div>
      </div>
      <div class="card fade-up d2">
        <div class="card-header"><div class="card-title">Branch Performance</div><span class="badge bg-gold">S.Y. ${SY}</span></div>
        <div class="card-body">
          <table class="data-table">
            <thead><tr><th>Branch</th><th>Students</th><th>Collected</th><th>Receivables</th><th>Grantees</th><th>Collection Rate</th></tr></thead>
            <tbody>${branches
              .map((b) => {
                const bs = students.filter((s) => s.branch === b);
                const bp = payments.filter((p) => p.branch === b);
                const coll = bp.filter(countedPay).reduce((s, p) => s + p.amount, 0);
                const recv = bs.reduce((s, st) => s + st.balance, 0);
                const rate = coll + recv > 0 ? Math.round((coll / (coll + recv)) * 100) : 0;
                return `<tr>
                <td class="td-bold">${b.split('-')[0].trim()}</td><td>${bs.length}</td>
                <td style="color:var(--green);font-weight:500">${peso(coll)}</td>
                <td style="color:var(--red);font-weight:500">${peso(recv)}</td>
                <td>${bs.filter((s) => s.voucher).length}</td>
                <td><div>${rate}%</div><div class="prog-bar" style="width:100px"><div class="prog-fill pf-gold" style="width:${rate}%"></div></div></td>
              </tr>`;
              })
              .join('')}
            </tbody>
          </table>
        </div>
      </div>`;
}

function renderProfile() {
  const user = currentUser();
  document.getElementById('main-content').innerHTML = `
      <div class="profile-header fade-up">
        <div class="profile-av-lg">${user.initials || user.fname[0] + user.lname[0]}</div>
        <div><div class="profile-name">${user.fname} ${user.lname}</div><div class="profile-role">${ROLE_LABELS[user.role] || user.role} · ${user.branch}</div></div>
      </div>
      <div class="grid-eq fade-up d2">
        <div class="card">
          <div class="card-header"><div class="card-title">Account Details</div></div>
          <div class="card-body">
            <div class="sum-row"><span class="sum-label">Full name</span><span class="sum-val">${user.fname} ${user.lname}</span></div>
            <div class="sum-row"><span class="sum-label">Portal login</span><span class="sum-val mono">${esc(user.username || user.email)}</span></div>
            <div class="sum-row"><span class="sum-label">Personal email</span><span class="sum-val">${esc(user.personalEmail || '—')}</span></div>
            <div class="sum-row"><span class="sum-label">Role</span><span class="sum-val">${ROLE_LABELS[user.role] || user.role}</span></div>
            <div class="sum-row"><span class="sum-label">Branch</span><span class="sum-val">${user.branch}</span></div>
            <div class="sum-row"><span class="sum-label">Status</span><span><span class="badge bg-green">Active</span></span></div>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Change Password</div></div>
          <div class="card-body">
            <div class="form-group"><label class="form-label" for="cur-pwd">Current password</label><input type="password" class="form-input" id="cur-pwd" placeholder="••••••••" autocomplete="current-password"/></div>
            <div class="form-group"><label class="form-label" for="new-pwd">New password</label><input type="password" class="form-input" id="new-pwd" placeholder="••••••••" maxlength="15" autocomplete="new-password"/></div>
            <div class="form-group"><label class="form-label" for="new-pwd2">Confirm new password</label><input type="password" class="form-input" id="new-pwd2" placeholder="••••••••" maxlength="15" autocomplete="new-password"/></div>
            <p class="td-muted" style="margin:-.25rem 0 .75rem">8–15 characters, with an uppercase letter, a lowercase letter and a number.</p>
            <button class="btn-primary" onclick="changePassword()">Update Password</button>
          </div>
        </div>
      </div>`;
}

// Payment
// openPayment / openPaymentModal: see payment-form.js
// Student detail / form
// Timetable
