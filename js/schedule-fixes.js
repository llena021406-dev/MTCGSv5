'use strict';

/* SCHEDULE ISSUES (typed, colour-coded)
       teacher  = a teacher booked in two classes at once
       room     = two classes in the same room at once
       homeroom = an adviser's flag ceremony / RHGP overlaps another class
       unassigned = a period with no teacher */
const ISSUE_LABEL = {
  teacher: 'Teacher clash',
  room: 'Room clash',
  homeroom: 'Homeroom clash',
  unassigned: 'No teacher',
};
function scheduleIssues(tts) {
  tts = tts || getTimetables();
  const secMap = new Map(getSections().map((s) => [s.id, s]));
  const ents = [];
  const rooms = [];
  const out = [];
  tts.forEach((tt) => {
    const sec = secMap.get(tt.sectionId);
    if (!sec) return;
    (tt.rows || []).forEach((r) => {
      if (r.k === 'flag') {
        if (sec.adviser)
          WEEKDAYS.forEach((d, i) =>
            ents.push({
              teacher: sec.adviser,
              day: i,
              s: r.s,
              e: r.e,
              label: i === 0 ? 'Flag Ceremony' : 'RHGP (homeroom)',
              sectionId: sec.id,
              kind: 'flag',
            }),
          );
        return;
      }
      if (r.k !== 'sub') return;
      (r.c || []).forEach((c, i) => {
        if (!c || !c.sub) return;
        const t = c.t === '@adviser' ? sec.adviser : c.t;
        const label = subjLabel(c.sub, sec);
        if (t)
          ents.push({
            teacher: t,
            day: i,
            s: r.s,
            e: r.e,
            label,
            sectionId: sec.id,
            kind: 'sub',
            room: c.room,
          });
        else
          out.push({
            type: 'unassigned',
            day: i,
            s: r.s,
            e: r.e,
            a: { label, sectionId: sec.id, s: r.s, e: r.e, day: i },
          });
        if (c.room)
          rooms.push({
            room: c.room.trim().toLowerCase(),
            roomName: c.room.trim(),
            day: i,
            s: r.s,
            e: r.e,
            label,
            sectionId: sec.id,
            teacher: t,
          });
      });
    });
  });
  findConflicts(ents).forEach((c) =>
    out.push({
      type: c.a.kind === 'flag' || c.b.kind === 'flag' ? 'homeroom' : 'teacher',
      teacher: c.teacher,
      day: c.day,
      s: Math.max(c.a.s, c.b.s),
      e: Math.min(c.a.e, c.b.e),
      a: c.a,
      b: c.b,
    }),
  );
  const byRoom = {};
  rooms.forEach((r) => (byRoom[r.room] = byRoom[r.room] || []).push(r));
  Object.values(byRoom).forEach((list) => {
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i],
          b = list[j];
        if (a.day === b.day && a.s < b.e && b.s < a.e && a.sectionId !== b.sectionId)
          out.push({
            type: 'room',
            room: a.roomName,
            day: a.day,
            s: Math.max(a.s, b.s),
            e: Math.min(a.e, b.e),
            a,
            b,
          });
      }
  });
  return out
    .filter((x) => inMyBranch(secMap.get(x.a.sectionId) || {}))
    .sort((x, y) => x.day - y.day || x.s - y.s);
}
const issueKey = (x) =>
  [
    x.type,
    x.teacher || x.room || '',
    x.day,
    x.a.sectionId,
    x.a.s,
    x.b ? x.b.sectionId : '',
    x.b ? x.b.s : '',
  ].join('|');
const issueWho = (x) =>
  x.type === 'room' ? `Room ${esc(x.room)}` : x.type === 'unassigned' ? '—' : esc(tName(x.teacher));
const issueClass = (e) =>
  e ? `${esc(e.label)} · ${esc(secLabel(sectionById(e.sectionId)))} (${fmtRange(e.s, e.e)})` : '';
function viewAllClashes() {
  const list = scheduleIssues();
  const manage = canManageSchool();
  TBL.clash = TBL.clash || { q: '', f: {}, page: 1, size: 25 };
  openView(
    'All schedule clashes',
    `
        <div class="clash-legend">${Object.entries(ISSUE_LABEL)
          .map(
            ([k, l]) =>
              `${chip('conflict', k, l)} <span class="td-muted">${list.filter((x) => x.type === k).length}</span>`,
          )
          .join(' ')}</div>
        ${dataTable('clash', {
          rows: list,
          caption: 'Schedule clashes',
          placeholder: 'Search teacher, room, subject, section…',
          empty: 'No schedule clashes. Every teacher and room is booked once per time slot.',
          search: (x) =>
            `${ISSUE_LABEL[x.type]} ${x.type === 'room' ? x.room : x.teacher ? tName(x.teacher) : ''} ${x.a.label} ${secLabel(sectionById(x.a.sectionId))} ${x.b ? x.b.label + ' ' + secLabel(sectionById(x.b.sectionId)) : ''}`,
          filters: [
            { k: 'type', label: 'Type', opts: Object.entries(ISSUE_LABEL), get: (x) => x.type },
            { k: 'day', label: 'Day', opts: WEEKDAYS.map((d, i) => [i, d]), get: (x) => x.day },
            {
              k: 'sec',
              label: 'Section',
              opts: sectionOpts(),
              test: (x, v) =>
                String(x.a.sectionId) === String(v) || (x.b && String(x.b.sectionId) === String(v)),
            },
          ],
          cols: [
            { h: 'Type', v: (x) => chip('conflict', x.type, ISSUE_LABEL[x.type]) },
            { h: 'Teacher / room', v: (x) => `<strong>${issueWho(x)}</strong>` },
            { h: 'Day', v: (x) => WEEKDAYS[x.day] },
            { h: 'Overlap', v: (x) => `<span class="mono">${fmtRange(x.s, x.e)}</span>` },
            { h: 'Class A', v: (x) => issueClass(x.a) },
            {
              h: 'Class B',
              v: (x) => (x.b ? issueClass(x.b) : '<span class="td-muted">needs a teacher</span>'),
            },
            {
              h: '<span class="sr-only">Fix</span>',
              label: false,
              v: (x) =>
                `<div class="row-actions">${[x.a.sectionId]
                  .concat(x.b ? [x.b.sectionId] : [])
                  .filter((v, i, a) => a.indexOf(v) === i)
                  .map(
                    (id) =>
                      `<button class="btn-outline btn-sm" onclick="closeModal('modal-view');${manage ? `openTTEditor(${id})` : `viewSectionTT(${id})`}">${manage ? 'Edit' : 'Open'} ${esc(sectionById(id) ? sectionById(id).name : '')}</button>`,
                  )
                  .join('')}</div>`,
            },
          ],
        })}`,
    { noPrint: true },
  );
}
function issuesSummaryHTML(list, manage) {
  if (!list.length)
    return '<div class="alert-box alert-success"><p>✓ No clashes: every teacher and room is booked once per time slot, and every period has a teacher.</p></div>';
  const by = (k) => list.filter((x) => x.type === k);
  return `<div class="clash-cards">${Object.keys(ISSUE_LABEL)
    .filter((k) => by(k).length)
    .map(
      (k) =>
        `<div class="clash-card cc-${k}"><div class="clash-num">${by(k).length}</div><div>${chip('conflict', k, ISSUE_LABEL[k])}</div></div>`,
    )
    .join('')}</div>
        <ul class="clash-list">${list
          .slice(0, 5)
          .map(
            (x) =>
              `<li>${chip('conflict', x.type, ISSUE_LABEL[x.type])} <strong>${issueWho(x)}</strong> · ${WEEKDAYS[x.day]} ${fmtRange(x.s, x.e)} — ${issueClass(x.a)}${x.b ? ` <span aria-hidden="true">⇄</span><span class="sr-only">and</span> ${issueClass(x.b)}` : ''}</li>`,
          )
          .join('')}</ul>
        <div class="row-actions"><button class="btn-primary btn-sm" onclick="viewAllClashes()">View all schedule clashes (${list.length})</button>${manage ? '<button class="btn-gold btn-sm" onclick="fixOverlaps()">✦ Regenerate to fix overlaps</button>' : ''}${manage && list.some((x) => x.type === 'teacher' || x.type === 'unassigned') ? '<button class="btn-outline btn-sm" onclick="resolveClashesNow()">Reassign teachers to clear clashes</button>' : ''}</div>`;
}

/* Manual timetable editing
       Edits happen on a copy. Saving is refused while the edits add a clash, and the version
       before the first manual edit is kept so it can be restored. */
let _ttEdit = null;
function openTTEditor(secId) {
  if (!canManageSchool()) {
    toast('Only the Branch Head can edit class programs.', 'error');
    return;
  }
  const tt = getTimetables().find((t) => t.sectionId === secId);
  if (!tt) {
    toast('This section has no class program yet. Generate one first.', 'error');
    return;
  }
  _ttEdit = {
    sectionId: secId,
    rows: JSON.parse(JSON.stringify(tt.rows)),
    changes: 0,
    base: new Set(
      scheduleIssues()
        .filter((x) => x.a.sectionId === secId || (x.b && x.b.sectionId === secId))
        .map(issueKey),
    ),
  };
  if (currentPage !== 'timetable') navigate('timetable');
  else renderTimetablePage();
  setTimeout(
    () =>
      document.getElementById('tt-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    50,
  );
}
const editTTs = () => {
  const others = getTimetables().filter((t) => t.sectionId !== _ttEdit.sectionId);
  const tt = getTimetables().find((t) => t.sectionId === _ttEdit.sectionId);
  return others.concat({ ...tt, rows: _ttEdit.rows });
};
const editIssues = () =>
  scheduleIssues(editTTs()).filter(
    (x) => x.a.sectionId === _ttEdit.sectionId || (x.b && x.b.sectionId === _ttEdit.sectionId),
  );
function ttEditorHTML() {
  const sec = sectionById(_ttEdit.sectionId);
  const tt = getTimetables().find((t) => t.sectionId === _ttEdit.sectionId);
  const iss = editIssues();
  const added = iss.filter((x) => !_ttEdit.base.has(issueKey(x)));
  const bad = new Map();
  iss.forEach((x) =>
    [x.a, x.b].filter(Boolean).forEach((e) => {
      if (e.sectionId === _ttEdit.sectionId) bad.set(e.day + '|' + e.s, x.type);
    }),
  );
  return `<div class="card fade-up tt-editor" id="tt-editor" style="margin-bottom:1rem;border:2px solid var(--navy)">
        <div class="card-header"><div><div class="card-title">Editing: ${esc(secLabel(sec))}</div><div class="card-sub">${_ttEdit.changes} change${_ttEdit.changes === 1 ? '' : 's'} not saved yet · select any class to change its subject, teacher, room, day or time</div></div>
          <div class="row-actions"><div class="seg" role="group" aria-label="Class program mode"><button type="button" aria-pressed="false" onclick="ttToView(${sec.id})">View</button><button type="button" class="active" aria-pressed="true">Edit</button></div><button class="btn-primary btn-sm" onclick="saveTTEdit()" ${added.length || !_ttEdit.changes ? 'disabled' : ''}>Save changes</button><button class="btn-outline btn-sm" onclick="cancelTTEdit()">Cancel</button>${tt.original ? `<button class="btn-outline btn-sm" onclick="revertTT(${sec.id})">Revert to ${tt.originalSource === 'generated' ? 'AI-generated' : 'original'} version</button>` : ''}</div></div>
        <div class="card-body">
          ${
            added.length
              ? `<div class="alert-box alert-danger" style="margin-bottom:.75rem"><p>⚠ ${added.length} new clash${added.length > 1 ? 'es' : ''}: fix ${added.length > 1 ? 'them' : 'it'} before saving</p><small>${added.map((x) => `${chip('conflict', x.type, ISSUE_LABEL[x.type])} ${issueWho(x)} · ${WEEKDAYS[x.day]} ${fmtRange(x.s, x.e)}: ${issueClass(x.a)}${x.b ? ' and ' + issueClass(x.b) : ''}`).join('<br>')}</small></div>`
              : iss.length
                ? `<div class="alert-box alert-warn" style="margin-bottom:.75rem"><p>${iss.length} clash${iss.length > 1 ? 'es were' : ' was'} already in the saved program</p><small>Saving is allowed because your edits add none. ${iss
                    .slice(0, 3)
                    .map(
                      (x) =>
                        `${ISSUE_LABEL[x.type]}: ${issueWho(x)} ${WEEKDAYS[x.day]} ${fmtRange(x.s, x.e)}`,
                    )
                    .join('; ')}</small></div>`
                : '<div class="alert-box alert-success" style="margin-bottom:.75rem"><p>✓ No clashes with these edits</p></div>'
          }
          ${ttGridHTML({ ...tt, rows: _ttEdit.rows }, { edit: true, bad })}
        </div></div>`;
}
function editCell(ri, d) {
  const r = _ttEdit.rows[ri];
  const c = r.c[d] || {};
  const sec = sectionById(_ttEdit.sectionId);
  const subs =
    sec.level === 'JHS'
      ? JHS_SUBJECTS
      : [...new Set(_ttEdit.rows.flatMap((x) => (x.c || []).filter(Boolean).map((y) => y.sub)))];
  const teachers = myTeachers();
  const cur = c.t === '@adviser' ? sec.adviser : c.t;
  const slots = _ttEdit.rows
    .map((x, i) => [x, i])
    .filter(([x]) => x.k === 'sub' && x.e - x.s === r.e - r.s);
  const rooms = [
    ...new Set(
      getTimetables().flatMap((t) =>
        t.rows.flatMap((x) => (x.c || []).filter((y) => y && y.room).map((y) => y.room)),
      ),
    ),
  ];
  openForm(
    `${WEEKDAYS[d]} ${fmtRange(r.s, r.e)} · ${secLabel(sec)}`,
    `
        <div class="form-row"><div class="form-group"><label class="form-label" for="ce-sub">Subject</label><select class="form-input" id="ce-sub" onchange="cellPreview(${ri},${d})"><option value="">— Free period —</option>${subs.map((s) => `<option ${s === c.sub ? 'selected' : ''} value="${esc(s)}">${esc(subjLabel(s, sec))}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="ce-t">Teacher</label><select class="form-input" id="ce-t" onchange="cellPreview(${ri},${d})"><option value="">— No teacher —</option>${teachers.map((t) => `<option value="${t.id}" ${t.id === cur ? 'selected' : ''}>${esc(t.name)}${(t.subjects || []).includes(c.sub) ? ' ✓' : ''}</option>`).join('')}</select></div></div>
        <div class="form-row"><div class="form-group"><label class="form-label" for="ce-room">Room (optional)</label><input class="form-input" id="ce-room" list="ce-rooms" value="${esc(c.room || '')}" maxlength="30" oninput="cellPreview(${ri},${d})" placeholder="e.g. Room 204"><datalist id="ce-rooms">${rooms.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
        <div class="form-group"><label class="form-label" for="ce-apply">Apply to</label><select class="form-input" id="ce-apply" onchange="cellPreview(${ri},${d})"><option value="day">${WEEKDAYS[d]} only</option><option value="week">Every weekday at ${fmtRange(r.s, r.e)}</option></select></div></div>
        <fieldset class="avail-set"><legend>Move this class (swaps with whatever is there)</legend><div class="form-row">
          <div class="form-group" style="margin:0"><label class="form-label" for="ce-day">Day</label><select class="form-input" id="ce-day" onchange="cellPreview(${ri},${d})">${WEEKDAYS.map((w, i) => `<option value="${i}" ${i === d ? 'selected' : ''}>${w}</option>`).join('')}</select></div>
          <div class="form-group" style="margin:0"><label class="form-label" for="ce-slot">Time slot</label><select class="form-input" id="ce-slot" onchange="cellPreview(${ri},${d})">${slots.map(([x, i]) => `<option value="${i}" ${i === ri ? 'selected' : ''}>${fmtRange(x.s, x.e)}</option>`).join('')}</select></div></div></fieldset>
        <div id="ce-check" role="status" aria-live="polite"></div>`,
    [
      ['Cancel', 'btn-outline', "closeModal('modal-form')"],
      ['Apply change', 'btn-primary', `applyCell(${ri},${d})`],
    ],
  );
  cellPreview(ri, d);
}
// builds the candidate rows for the dialog's current values (does not touch _ttEdit)
function cellCandidate(ri, d) {
  const rows = JSON.parse(JSON.stringify(_ttEdit.rows));
  const sub = document.getElementById('ce-sub').value,
    t = document.getElementById('ce-t').value || null,
    room = document.getElementById('ce-room').value.trim();
  const apply = document.getElementById('ce-apply').value,
    nd = Number(document.getElementById('ce-day').value),
    nri = Number(document.getElementById('ce-slot').value);
  const cell = sub ? { sub, t, ...(room ? { room } : {}) } : null;
  const days = apply === 'week' ? [0, 1, 2, 3, 4] : [d];
  if (nd !== d || nri !== ri) {
    if (apply === 'week')
      return {
        rows: null,
        err: 'Moving applies to one day at a time. Choose “' + WEEKDAYS[d] + ' only”.',
      };
    const other = rows[nri].c[nd] || null;
    rows[nri].c[nd] = cell;
    rows[ri].c[d] = other;
  } else
    days.forEach((x) => {
      rows[ri].c[x] = cell ? { ...cell } : null;
    });
  return {
    rows,
    targets:
      nd !== d || nri !== ri
        ? [
            [nri, nd],
            [ri, d],
          ]
        : days.map((x) => [ri, x]),
  };
}
function cellPreview(ri, d) {
  const box = document.getElementById('ce-check');
  const cand = cellCandidate(ri, d);
  if (cand.err) {
    box.innerHTML = `<div class="alert-box alert-warn"><p>${esc(cand.err)}</p></div>`;
    return;
  }
  const keep = _ttEdit.rows;
  _ttEdit.rows = cand.rows;
  const iss = editIssues();
  _ttEdit.rows = keep;
  const hit = iss.filter(
    (x) =>
      !_ttEdit.base.has(issueKey(x)) &&
      [x.a, x.b]
        .filter(Boolean)
        .some(
          (e) =>
            e.sectionId === _ttEdit.sectionId &&
            cand.targets.some(([i, dd]) => cand.rows[i].s === e.s && dd === e.day),
        ),
  );
  box.innerHTML = hit.length
    ? `<div class="alert-box alert-danger"><p>⚠ This change causes ${hit.length} clash${hit.length > 1 ? 'es' : ''}</p><small>${hit.map((x) => `${chip('conflict', x.type, ISSUE_LABEL[x.type])} ${issueWho(x)} · ${WEEKDAYS[x.day]} ${fmtRange(x.s, x.e)}: ${issueClass(x.b && x.b.sectionId !== _ttEdit.sectionId ? x.b : x.a)}`).join('<br>')}</small></div>`
    : '<div class="alert-box alert-success"><p>✓ No clash for this change</p></div>';
}
function applyCell(ri, d) {
  const cand = cellCandidate(ri, d);
  if (cand.err) {
    toast(cand.err, 'error');
    return;
  }
  _ttEdit.rows = cand.rows;
  _ttEdit.changes++;
  closeModal('modal-form');
  const box = document.getElementById('tt-editor');
  if (box) box.outerHTML = ttEditorHTML();
}
function cancelTTEdit() {
  if (_ttEdit && _ttEdit.changes && !confirm('Discard your unsaved changes to this class program?'))
    return;
  _ttEdit = null;
  renderTimetablePage();
}
function ttToView(secId) {
  cancelTTEdit();
  if (!_ttEdit) viewSectionTT(secId);
}
function saveTTEdit() {
  if (!_ttEdit) return;
  const iss = editIssues();
  const added = iss.filter((x) => !_ttEdit.base.has(issueKey(x)));
  if (added.length) {
    toast('Fix the new clashes before saving.', 'error');
    return;
  }
  const sec = sectionById(_ttEdit.sectionId);
  if (
    !confirm(
      `Save ${_ttEdit.changes} change${_ttEdit.changes === 1 ? '' : 's'} to ${secLabel(sec)}?`,
    )
  )
    return;
  const tts = getTimetables();
  const i = tts.findIndex((t) => t.sectionId === _ttEdit.sectionId);
  const tt = tts[i];
  tts[i] = {
    ...tt,
    rows: _ttEdit.rows,
    edited: true,
    editedAt: new Date().toISOString(),
    editedBy: fullName(currentUser()),
    original: tt.original || JSON.parse(JSON.stringify(tt.rows)),
    originalSource: tt.originalSource || tt.source || 'imported',
  };
  DB.set('timetables', tts);
  auditLog(
    'Timetable edited',
    'timetables',
    tt.id,
    `${secLabel(sec)}: ${_ttEdit.changes} manual change(s)`,
  );
  _ttEdit = null;
  toast('Class program saved.');
  renderTimetablePage();
}
function revertTT(secId) {
  const tts = getTimetables();
  const i = tts.findIndex((t) => t.sectionId === secId);
  const tt = tts[i];
  if (!tt || !tt.original) return;
  const others = tts.filter((t) => t.sectionId !== secId);
  const after = scheduleIssues(others.concat({ ...tt, rows: tt.original })).filter(
    (x) => x.a.sectionId === secId || (x.b && x.b.sectionId === secId),
  );
  if (
    !confirm(
      `Restore the ${tt.originalSource === 'generated' ? 'AI-generated' : 'original'} version of ${secLabel(sectionById(secId))}? All manual edits are lost.${after.length ? `\n\nNote: the restored version has ${after.length} clash${after.length > 1 ? 'es' : ''} with the current schedules.` : ''}`,
    )
  )
    return;
  tts[i] = {
    ...tt,
    rows: tt.original,
    source: tt.originalSource || tt.source,
    edited: false,
    original: null,
    originalSource: null,
    editedAt: null,
    editedBy: null,
  };
  DB.set('timetables', tts);
  auditLog(
    'Timetable reverted',
    'timetables',
    tt.id,
    `${secLabel(sectionById(secId))} restored to the ${tt.originalSource || 'original'} version`,
  );
  _ttEdit = null;
  toast('Original version restored.');
  renderTimetablePage();
}
/* Resolve schedule clashes
       Clears teacher clashes and empty periods with as little change as possible:
       1. a clashing class (Junior High side first) or an empty period is given to another teacher
          who is qualified, free at every one of that class's meetings, in the same branch, and stays
          within 6 hours (360 min) of teaching a day (Magna Carta for Public School Teachers, RA 4670);
       2. only if nobody fits is a new teacher added for that subject.
       A class keeps one teacher for the whole week, so a subject is reassigned for all its days at once. */
const DAY_CAP = 360;
const SHS_ALIAS = [
  [/PRACTICAL\s*RESEARCH/i, 'Practical Research 2'],
  [/GEN[.,\s]*BIO/i, 'General Biology'],
  [/GEN[.,\s]*CHEM/i, 'General Chemistry'],
  [/GEN[.,\s]*PHYS/i, 'General Physics'],
  [/ELSCI|EARTH\s*(AND|&)\s*LIFE/i, 'Earth and Life Science'],
  [/BARTENDING/i, 'Bartending'],
  [/ORG[.\s]*MAN/i, 'Organization and Management'],
  [/BUS[.\s]*FIN/i, 'Business Finance'],
  [/BUS[.\s]*MATH/i, 'Business Math'],
  [/IWRB/i, 'IWRB'],
  [/UCSP/i, 'UCSP'],
  [/DIASS/i, 'DIASS'],
  [/PHILO/i, 'Intro to Philosophy'],
  [/KOMUNIKASYON|KOMPAN/i, 'Komunikasyon at Pananaliksik'],
  [/ORAL\s*COM/i, 'Oral Communication'],
  [/\bMIL\b|MEDIA\s*AND\s*INFO/i, 'MIL'],
  [/EMP[.\s]*TECH/i, 'Empowerment Technologies'],
  [/PRE[-\s]*CAL/i, 'Pre-Calculus'],
  [/GEN[.,\s]*MATH/i, 'General Mathematics'],
  [/FABM/i, 'FABM 2'],
  [/CREATIVE\s*WRIT/i, 'Creative Writing'],
  [/\bPPG\b/i, 'PPG'],
];
const isPE = (sub) => /(^|[^A-Z])P\.?\s?E\.?($|[^A-Z])/i.test(' ' + sub + ' ');
function shsSubjectOf(sub) {
  const hit = SHS_ALIAS.find(([re]) => re.test(sub));
  return hit ? hit[1] : isPE(sub) ? 'PE' : String(sub).replace(/\s+/g, ' ').trim();
}
function teacherQualified(t, sub, sec) {
  if (sec.level === 'JHS' || Number(sec.grade) <= 10) return (t.subjects || []).includes(sub);
  const want = shsSubjectOf(sub).toLowerCase();
  if (want === 'pe')
    return (t.subjects || []).includes('MAPEH') || (t.shs || []).some((x) => /\bPE\b/i.test(x));
  return (t.shs || []).some(
    (x) => x.toLowerCase().includes(want) || want.includes(x.toLowerCase()),
  );
}
// every booked minute, per teacher, across all branches (a teacher cannot be in two places in any branch)
function bookings(tts, skip) {
  const secMap = new Map(getSections().map((s) => [s.id, s]));
  const out = [];
  tts.forEach((tt) => {
    const sec = secMap.get(tt.sectionId);
    if (!sec) return;
    (tt.rows || []).forEach((r, ri) => {
      if (r.k === 'flag' && sec.adviser) {
        WEEKDAYS.forEach((_, d) =>
          out.push({ teacher: sec.adviser, day: d, s: r.s, e: r.e, mins: r.e - r.s }),
        );
        return;
      }
      if (r.k !== 'sub') return;
      (r.c || []).forEach((c, d) => {
        if (!c || !c.sub || (skip && skip(tt.sectionId, ri, d))) return;
        const t = c.t === '@adviser' ? sec.adviser : c.t;
        if (t) out.push({ teacher: t, day: d, s: r.s, e: r.e, mins: r.e - r.s });
      });
    });
  });
  return out;
}
// the class a cell belongs to: same section, same subject, same teacher (or no teacher), every day
function classGroup(tt, sec, sub, teacher) {
  const cells = [];
  const jhs = Number(sec.grade) <= 10;
  const key = (x) =>
    jhs
      ? x
      : shsSubjectOf(
          x,
        ); /* Senior High labels vary by day ("ORG. MAN- ABM/GAS" vs "... IN 3 PLUS 1"), so match the subject itself */
  (tt.rows || []).forEach((r, ri) => {
    if (r.k !== 'sub') return;
    (r.c || []).forEach((c, d) => {
      if (!c || key(c.sub) !== key(sub)) return;
      const t = c.t === '@adviser' ? sec.adviser : c.t;
      if ((t || null) === (teacher || null)) cells.push({ ri, d, s: r.s, e: r.e });
    });
  });
  return cells;
}
function availableFor(t, sec, cells, busy) {
  if (t.branch && sec.branch && t.branch !== sec.branch) return false;
  const mine = busy.filter((b) => b.teacher === t.id);
  for (const c of cells) {
    if (mine.some((b) => b.day === c.d && b.s < c.e && c.s < b.e)) return false;
    const bt = BATCHES[sec.batch];
    const pi = bt ? bt.periods.findIndex((p) => p[0] === c.s) : -1;
    if (pi >= 0 && t.avail && t.avail[sec.batch] && t.avail[sec.batch][pi] === false) return false;
  }
  for (let d = 0; d < 5; d++) {
    const add = cells.filter((c) => c.d === d).reduce((a, c) => a + (c.e - c.s), 0);
    if (!add) continue;
    if (mine.filter((b) => b.day === d).reduce((a, b) => a + b.mins, 0) + add > DAY_CAP)
      return false;
  }
  return true;
}
const NEW_TEACHER_NAMES = [
  'Ms. Camille Reyes',
  'Sir Dominic Santos',
  'Ms. Patricia Lim',
  'Sir Rafael Cruz',
  'Ms. Jasmine Tan',
  'Sir Nathan Garcia',
  'Ms. Bianca Ramos',
  'Sir Paolo Mendoza',
];
function addCoverTeacher(sub, sec) {
  const teachers = getTeachers();
  const users = DB.get('users') || [];
  const name =
    NEW_TEACHER_NAMES.find((n) => !teachers.some((t) => t.name === n)) ||
    `New ${sub} teacher ${teachers.length + 1}`;
  let id = teacherSlug(name);
  while (teachers.some((t) => t.id === id)) id += '2';
  const jhs = sec.level === 'JHS' || Number(sec.grade) <= 10;
  const shsName = jhs ? null : shsSubjectOf(sub);
  const t = {
    id,
    name,
    spec: `${jhs ? sub : shsName} teacher`,
    subjects: jhs ? [sub] : shsName === 'PE' ? ['MAPEH'] : [],
    shs: jhs || shsName === 'PE' ? [] : [shsName],
    dept: [jhs ? 'JHS' : 'SHS'],
    avail: defaultAvail(),
    branch: sec.branch,
    email: teacherSlug(name) + '@mtcgs.edu.ph',
    note: `Added so ${jhs ? sub : shsName} classes no longer clash.`,
  };
  DB.push('teachers', t);
  const u = makeTeacherUser(t, users);
  delete u.password; /* no password until the Branch Head or Admin issues one */
  DB.push('users', u);
  return t;
}
function resolveScheduleIssues() {
  const done = { moved: [], added: [], left: 0 };
  let guard = 0;
  while (guard++ < 80) {
    const issues = scheduleIssues().filter((i) => i.type === 'teacher' || i.type === 'unassigned');
    if (!issues.length) break;
    const tts = getTimetables();
    const iss = issues[0];
    const sides =
      iss.type === 'unassigned'
        ? [iss.a]
        : [iss.a, iss.b]
            .filter((x) => x.kind === 'sub')
            .sort(
              (x, y) =>
                (Number(sectionById(x.sectionId).grade) <= 10 ? 0 : 1) -
                (Number(sectionById(y.sectionId).grade) <= 10 ? 0 : 1),
            );
    let fixed = false;
    for (const side of sides) {
      const ti = tts.findIndex((t) => t.sectionId === side.sectionId);
      const tt = tts[ti];
      const sec = sectionById(side.sectionId);
      const r = tt.rows.find((r) => r.k === 'sub' && r.s === side.s);
      const cell = r && r.c[side.day];
      if (!cell) continue;
      const from = iss.type === 'unassigned' ? null : iss.teacher;
      const cells = classGroup(tt, sec, cell.sub, from);
      const key = new Set(cells.map((c) => c.ri + ':' + c.d));
      const busy = bookings(tts, (sid, ri, d) => sid === side.sectionId && key.has(ri + ':' + d));
      const load = (id) => busy.filter((b) => b.teacher === id).reduce((a, b) => a + b.mins, 0);
      const jhs = Number(sec.grade) <= 10;
      const pick = getTeachers()
        .filter(
          (t) =>
            t.id !== from &&
            teacherQualified(t, cell.sub, sec) &&
            availableFor(t, sec, cells, busy),
        )
        .sort(
          (a, b) =>
            (b.dept || []).includes(jhs ? 'JHS' : 'SHS') -
              (a.dept || []).includes(jhs ? 'JHS' : 'SHS') || load(a.id) - load(b.id),
        )[0];
      if (!pick) continue;
      cells.forEach((c) => {
        tt.rows[c.ri].c[c.d] = { ...tt.rows[c.ri].c[c.d], t: pick.id };
      });
      tts[ti] = { ...tt, source: tt.edited ? tt.source : 'adjusted', adjustedAt: now() };
      DB.set('timetables', tts);
      done.moved.push({
        section: secLabel(sec),
        subject: subjLabel(cell.sub, sec),
        from: from ? tName(from) : 'no teacher',
        to: pick.name,
        days: new Set(cells.map((c) => c.d)).size,
      });
      fixed = true;
      break;
    }
    if (fixed) continue;
    // nobody fits: add a teacher for the first side's subject and let the next pass assign them
    const side = sides[0];
    const tt = tts.find((t) => t.sectionId === side.sectionId);
    const sec = sectionById(side.sectionId);
    const cell = tt.rows.find((r) => r.k === 'sub' && r.s === side.s).c[side.day];
    const nt = addCoverTeacher(cell.sub, sec);
    done.added.push({ name: nt.name, subject: nt.spec });
  }
  done.left = scheduleIssues().filter(
    (i) => i.type === 'teacher' || i.type === 'unassigned',
  ).length;
  if (done.moved.length || done.added.length)
    auditLog(
      'Schedule clashes resolved',
      'timetables',
      null,
      `${done.moved.length} class${done.moved.length === 1 ? '' : 'es'} reassigned${done.added.length ? `, ${done.added.length} teacher${done.added.length > 1 ? 's' : ''} added (${done.added.map((a) => a.name).join(', ')})` : ''}; ${done.left} issue${done.left === 1 ? '' : 's'} left`,
    );
  return done;
}
function resolveClashesNow() {
  if (!canManageSchool()) return toast('Only the Branch Head can change class programs.', 'error');
  if (
    !confirm(
      'Resolve the remaining teacher clashes and empty periods?\n\nEach affected class is given to a qualified teacher who is free at all its meetings and stays within 6 teaching hours a day. If no one fits, a new teacher is added for that subject, and you can rename them under Teachers.',
    )
  )
    return;
  const r = resolveScheduleIssues();
  openView(
    'Schedule clashes resolved',
    `<p>${r.moved.length} class${r.moved.length === 1 ? '' : 'es'} reassigned${r.added.length ? ` and ${r.added.length} teacher${r.added.length > 1 ? 's' : ''} added` : ''}. ${r.left ? `<strong>${r.left} issue${r.left > 1 ? 's' : ''} still need a manual decision.</strong>` : 'No teacher clashes or empty periods remain.'}</p>
        ${r.moved.length ? `<div class="table-scroll"><table class="data-table"><thead><tr><th>Class</th><th>Subject</th><th>From</th><th>To</th></tr></thead><tbody>${r.moved.map((m) => `<tr><td>${esc(m.section)}</td><td>${esc(m.subject)}</td><td>${esc(m.from)}</td><td>${esc(m.to)}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${r.added.length ? `<p style="margin-top:.75rem">New teachers: ${r.added.map((a) => `<strong>${esc(a.name)}</strong> (${esc(a.subject)})`).join(', ')}. They have no password yet; issue one from User Management.</p>` : ''}`,
    { noPrint: true },
  );
  renderTimetablePage();
}
