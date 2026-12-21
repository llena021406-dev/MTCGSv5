'use strict';

/* Requirements tracker
       Each requirement is Pending (no file) → Submitted (file uploaded) → Completed (original checked by staff).
       A requirement can never be Completed without an attachment. */
const REQ_KEY = { 'en-req-sf9': 'sf9', 'en-req-goodmoral': 'goodMoral', 'en-req-psa': 'psa' };
const REQS = [
  ['sf9', 'Report card (SF9)'],
  ['goodMoral', 'Good moral certificate'],
  ['psa', 'PSA birth certificate'],
];
const REQ_SHORT = { sf9: 'Report card', goodMoral: 'Good moral', psa: 'PSA' };
const REQ_LABEL = { pending: 'Pending', submitted: 'Submitted', completed: 'Completed' };
const reqNeeded = (s) => REQS; /* every student needs the same three documents */
const reqOf = (s, k) => (s.requirements || {})[k] || { status: 'pending' };
const reqDone = (s) => reqNeeded(s).every(([k]) => reqOf(s, k).status === 'completed');
const canEditReqs = () => ['registrar', 'branch'].includes(currentUser()?.role);
function renderRequirements() {
  const st = getStudents()
    .filter(inMyBranch)
    .sort((a, b) => a.lname.localeCompare(b.lname));
  const all = st.flatMap((s) => reqNeeded(s).map(([k]) => reqOf(s, k).status));
  document.getElementById('main-content').innerHTML = `
      <div class="stats-grid fade-up">
        <div class="stat-card sc-green"><div class="stat-label">Students complete</div><div class="stat-val">${st.filter(reqDone).length}<span class="stat-of"> / ${st.length}</span></div></div>
        <div class="stat-card sc-gold"><div class="stat-label">Submitted, to check</div><div class="stat-val">${all.filter((x) => x === 'submitted').length}</div><div class="stat-change sc-neutral">files waiting for the original to be checked</div></div>
        <div class="stat-card sc-red"><div class="stat-label">Still missing</div><div class="stat-val">${all.filter((x) => x === 'pending').length}</div><div class="stat-change sc-neutral">no file uploaded yet</div></div>
        <div class="stat-card sc-navy"><div class="stat-label">Completed items</div><div class="stat-val">${all.filter((x) => x === 'completed').length}</div></div>
      </div>
      <div class="card fade-up d2"><div class="card-header"><div><div class="card-title">Requirements tracker</div><div class="card-sub">Select a student to upload, preview or complete their documents</div></div>
        <div class="req-legend">${chip('req', 'pending', 'Pending: no file')} ${chip('req', 'submitted', 'Submitted: file uploaded')} ${chip('req', 'completed', 'Completed: original checked')}</div></div>
      <div class="card-body">${dataTable('req', {
        rows: st,
        caption: 'Requirements per student',
        placeholder: 'Search name, LRN…',
        search: stuSearch,
        filters: [
          gradeFilter,
          sectionFilter(),
          {
            k: 'state',
            label: 'Progress',
            opts: [
              ['complete', 'Complete'],
              ['incomplete', 'Incomplete'],
              ['tocheck', 'Has files to check'],
            ],
            test: (s, v) =>
              v === 'complete'
                ? reqDone(s)
                : v === 'incomplete'
                  ? !reqDone(s)
                  : reqNeeded(s).some(([k]) => reqOf(s, k).status === 'submitted'),
          },
          {
            k: 'missing',
            label: 'Missing',
            opts: REQS.map(([k, l]) => [k, l]),
            test: (s, v) =>
              reqNeeded(s).some(([k]) => k === v) && reqOf(s, v).status !== 'completed',
          },
        ],
        cols: [
          {
            h: 'Student',
            v: (s) =>
              `<button class="link-cell" onclick="openReqPanel(${s.id})">${stuName(s)}</button>`,
          },
          { h: 'Grade', v: (s) => gradeChip(s.grade) },
          { h: 'Section', v: (s) => sectionChip(sectionById(s.sectionId)) },
          {
            h: 'Progress',
            v: (s) => {
              const n = reqNeeded(s),
                d = n.filter(([k]) => reqOf(s, k).status === 'completed').length;
              return `<div class="req-prog" role="img" aria-label="${d} of ${n.length} completed"><div style="width:${Math.round((d / n.length) * 100)}%"></div></div><span class="td-muted">${d}/${n.length}</span>`;
            },
          },
          {
            h: 'Documents',
            v: (s) =>
              `<div class="req-pills">${REQS.map(([k]) => {
                const need = reqNeeded(s).some(([x]) => x === k);
                if (!need)
                  return `<span class="req-pill na" title="${REQ_SHORT[k]}: not required">${REQ_SHORT[k]}</span>`;
                const st_ = reqOf(s, k).status;
                return `<button class="req-pill tg c${CHIP_MAP.req[st_]}" onclick="openReqPanel(${s.id})" aria-label="${REQ_SHORT[k]}: ${REQ_LABEL[st_]}. Open documents of ${esc(s.fname)} ${esc(s.lname)}">${st_ === 'completed' ? '✓' : st_ === 'submitted' ? '●' : '○'} ${REQ_SHORT[k]}</button>`;
              }).join('')}</div>`,
          },
          {
            h: 'Status',
            v: (s) =>
              reqDone(s)
                ? '<span class="badge bg-green">Complete</span>'
                : '<span class="badge bg-warn">Incomplete</span>',
          },
        ],
      })}</div></div>`;
}
function openReqPanel(sid) {
  const s = studentById(sid);
  if (!s) return;
  const can = canEditReqs();
  openView(
    `Requirements · ${s.fname} ${s.lname}`,
    `<div class="chips" style="margin-bottom:.75rem">${gradeChip(s.grade)} ${sectionChip(sectionById(s.sectionId))} <span class="td-muted">LRN ${esc(s.lrn)}</span></div>
        <div class="req-list">${reqNeeded(s)
          .map(([k, label]) => {
            const r = reqOf(s, k);
            return `<div class="req-item">
          <div class="req-main"><div class="req-name">${esc(label)}</div><div class="req-state">${chip('req', r.status, REQ_LABEL[r.status])}${r.file ? ` <span class="td-muted">${esc(r.file.name)} · ${(r.file.size / 1024).toFixed(0)} KB · ${esc((r.updatedAt || '').slice(0, 10))}${r.completedBy ? ' · checked by ' + esc(r.completedBy) : ''}</span>` : ''}</div></div>
          <div class="row-actions">
            ${r.file ? `<button class="btn-outline btn-sm" onclick="openStoredFile('${r.file.id}')">Preview</button><button class="btn-outline btn-sm" onclick="openStoredFile('${r.file.id}',true)">Download</button>` : ''}
            ${can ? `<label class="btn-outline btn-sm req-up">${r.file ? 'Replace' : 'Upload'}<input type="file" class="sr-only" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" onchange="uploadRequirement(event,${sid},'${k}')"></label>` : ''}
            ${can && r.status === 'submitted' ? `<button class="btn-primary btn-sm" onclick="setReqStatus(${sid},'${k}','completed')">Mark completed</button>` : ''}
            ${can && r.status === 'completed' ? `<button class="btn-outline btn-sm" onclick="setReqStatus(${sid},'${k}','submitted')">Undo completed</button>` : ''}
            ${can && r.status === 'pending' ? `<button class="btn-primary btn-sm" disabled title="Upload a file first">Mark completed</button>` : ''}
          </div></div>`;
          })
          .join('')}</div>
        <p class="td-muted" style="margin-top:.6rem">Accepted: JPG, PNG, WEBP or PDF up to 5 MB. Replacing a file sets the item back to Submitted until the new original is checked.</p>`,
    { noPrint: true },
  );
}
async function uploadRequirement(e, sid, k) {
  const f = e.target.files[0];
  if (!f) return;
  if (!canEditReqs()) {
    toast('Your role cannot upload requirements.', 'error');
    return;
  }
  try {
    const meta = await storeUpload(f, { studentId: sid, req: k });
    const s = studentById(sid);
    const reqs = { ...(s.requirements || {}) };
    const old = reqs[k] && reqs[k].file;
    reqs[k] = {
      status: 'submitted',
      file: meta,
      updatedAt: new Date().toISOString(),
      by: fullName(currentUser()),
    };
    DB.update('students', sid, { requirements: reqs });
    if (old && old.id && old.id !== meta.id) FILES.del(old.id).catch(() => {});
    auditLog(
      old ? 'Requirement replaced' : 'Requirement uploaded',
      'students',
      sid,
      `${s.fname} ${s.lname}: ${REQ_SHORT[k]} (${f.name})`,
    );
    toast(`${REQ_SHORT[k]} uploaded for ${s.fname}.`);
  } catch (err) {
    toast(err.message, 'error');
  }
  openReqPanel(sid);
}
function setReqStatus(sid, k, status) {
  if (!canEditReqs()) return;
  const s = studentById(sid);
  const reqs = { ...(s.requirements || {}) };
  const r = reqs[k] || { status: 'pending' };
  if (status === 'completed' && !r.file) {
    toast('Upload the document before marking it completed.', 'error');
    return;
  }
  reqs[k] = {
    ...r,
    status,
    ...(status === 'completed'
      ? { completedBy: fullName(currentUser()), completedAt: new Date().toISOString() }
      : { completedBy: null, completedAt: null }),
  };
  DB.update('students', sid, { requirements: reqs });
  auditLog(
    status === 'completed' ? 'Requirement completed' : 'Requirement reopened',
    'students',
    sid,
    `${s.fname} ${s.lname}: ${REQ_SHORT[k]}`,
  );
  openReqPanel(sid);
}
const toggleReq = (sid, k) => openReqPanel(sid);
