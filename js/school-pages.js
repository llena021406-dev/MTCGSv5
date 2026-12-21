'use strict';

// SCHOOL PAGES (updated)
function ttEntries(tt) {
  const sec = sectionById(tt.sectionId);
  if (!sec) return [];
  const out = [];
  (tt.rows || []).forEach((r) => {
    if (r.k === 'flag') {
      if (sec.adviser)
        WEEKDAYS.forEach((d, i) =>
          out.push({
            teacher: sec.adviser,
            day: i,
            s: r.s,
            e: r.e,
            mins: i === 0 ? 0 : JHS_CREDIT.flagDay,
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
      if (!t) return;
      out.push({
        teacher: t,
        day: i,
        s: r.s,
        e: r.e,
        mins: r.m,
        label: subjLabel(c.sub, sec),
        sectionId: sec.id,
        kind: 'sub',
        room: c.room || '',
      });
    });
  });
  return out;
}
// opts.edit: cells become buttons; opts.bad: Map "day|start" → issue type; otherwise issues are looked up
function ttGridHTML(tt, opts = {}) {
  const sec = sectionById(tt.sectionId);
  const tot = ttTotals(tt);
  let bad = opts.bad;
  if (!bad) {
    bad = new Map();
    (opts.issues || []).forEach((x) =>
      [x.a, x.b].filter(Boolean).forEach((e) => {
        if (e.sectionId === tt.sectionId) bad.set(e.day + '|' + e.s, x.type);
      }),
    );
  }
  const B = sec && BATCHES[sec.batch];
  const body = (tt.rows || [])
    .map((r, ri) => {
      const time = `<th scope="row" class="ttx-time">${fmtRange(r.s, r.e)}</th>`;
      if (r.k === 'brk') return `<tr class="ttx-brk">${time}<td colspan="7">Break time</td></tr>`;
      if (r.k === 'flag')
        return `<tr class="ttx-flagrow">${time}<td class="n">${JHS_CREDIT.flagDay}</td><td class="ttx-flag${bad.get('0|' + r.s) ? ' ttx-c-' + bad.get('0|' + r.s) : ''}">Flag Ceremony</td><td colspan="4" class="ttx-rhgp${bad.get('1|' + r.s) ? ' ttx-c-' + bad.get('1|' + r.s) : ''}">RHGP<span class="ttx-t">${esc(sec && sec.adviser ? tName(sec.adviser) : 'Adviser not set')}</span></td><td class="n">${JHS_CREDIT.flagWeek}</td></tr>`;
      const wk = r.m * (r.c || []).filter((c) => c && c.sub).length;
      return `<tr${r.warn ? ' class="ttx-warnrow"' : ''}>${time}<td class="n">${r.m}</td>${(
        r.c || []
      )
        .map((c, d) => {
          const type =
            bad.get(d + '|' + r.s) ||
            (c && c.sub && !(c.t === '@adviser' ? sec && sec.adviser : c.t) ? 'unassigned' : null);
          const inner =
            !c || !c.sub
              ? '<span class="ttx-empty">—</span>'
              : `<span class="ttx-sub">${esc(subjLabel(c.sub, sec))}</span><span class="ttx-t">${esc((c.t === '@adviser' ? sec && sec.adviser : c.t) ? tName(c.t === '@adviser' ? sec.adviser : c.t) : 'No teacher yet')}</span>${c.room ? `<span class="ttx-room">${esc(c.room)}</span>` : ''}${type ? `<span class="ttx-flagtxt">${ISSUE_LABEL[type]}</span>` : ''}`;
          const cls = type ? ` ttx-c-${type}` : '';
          return opts.edit
            ? `<td class="ttx-edit${cls}"><button type="button" onclick="editCell(${ri},${d})" aria-label="${WEEKDAYS[d]} ${fmtRange(r.s, r.e)}: ${c && c.sub ? esc(subjLabel(c.sub, sec)) : 'free period'}. Edit">${inner}</button></td>`
            : `<td class="${cls.trim()}">${inner}</td>`;
        })
        .join('')}<td class="n">${wk}</td></tr>`;
    })
    .join('');
  const src = tt.edited
    ? 'Edited manually'
    : tt.source === 'generated'
      ? 'AI generated'
      : tt.source === 'adjusted'
        ? 'Adjusted to fix overlaps'
        : 'From school file';
  return `<div class="ttx-wrap">
        <div class="ttx-head"><div><div class="ttx-title">${esc(secLabel(sec))}</div>
          <div class="ttx-meta">${sec ? esc(sec.level === 'SHS' ? sec.strand || 'Senior High' : 'Junior High') : ''}${B ? ' · ' + B.label : ''} · Adviser: ${esc(sec && sec.adviser ? tName(sec.adviser) : 'not set')} · S.Y. ${SY}</div></div>
          <span class="badge ${tt.edited ? 'bg-purple' : tt.source === 'generated' ? 'bg-gold' : tt.source === 'adjusted' ? 'bg-blue' : 'bg-navy'}">${src}</span></div>
        <div class="table-scroll"><table class="ttx"><caption class="sr-only">Class program of ${esc(secLabel(sec))}</caption>
          <thead><tr><th scope="col">Time</th><th scope="col">No. of minutes per day</th>${WEEKDAYS.map((d) => `<th scope="col">${d}</th>`).join('')}<th scope="col">No. of minutes per week</th></tr></thead>
          <tbody>${body}</tbody>
          <tfoot><tr><th scope="row">Total no. of minutes per day</th><td class="n">${tot.day}</td><th scope="row" colspan="5" class="ttx-wklabel">Total number of minutes per week</th><td class="n">${tot.week}</td></tr></tfoot>
        </table></div>
        ${sec && sec.level === 'JHS' ? '<p class="ttx-note">Minutes are credited per the Region IV-A harmonized template: 45 per subject period, 15 per day for flag ceremony/RHGP.</p>' : ''}
      </div>`;
}
let _viewPrint = null;
function openView(title, html, opts = {}) {
  document.getElementById('view-title').textContent = title;
  document.getElementById('view-body').innerHTML = html;
  const pb = document.getElementById('view-print');
  if (pb) pb.style.display = opts.noPrint ? 'none' : '';
  _viewPrint = { title, html: opts.printHTML || html };
  openModal('modal-view');
}
function printView() {
  if (_viewPrint) printDoc(_viewPrint.title, _viewPrint.html);
}
function viewSectionTT(secId) {
  const tt = getTimetables().find((t) => t.sectionId === secId);
  const sec = sectionById(secId);
  if (!tt) {
    openView(
      secLabel(sec),
      '<div class="empty-state"><h3>No class program yet</h3><p>Generate one from the AI Timetable page.</p></div>',
      { noPrint: true },
    );
    return;
  }
  const mode = canManageSchool()
    ? `<div class="seg mode-toggle no-print" role="group" aria-label="Class program mode"><button type="button" class="active" aria-pressed="true">View</button><button type="button" aria-pressed="false" onclick="closeModal('modal-view');openTTEditor(${secId})">Edit</button></div>`
    : '';
  openView('Class program', mode + ttGridHTML(tt, { issues: scheduleIssues() }), {
    printHTML: ttGridHTML(tt),
  });
}

function renderTimetablePage() {
  const teacher =
    currentUser().role ===
    'teacher'; /* teachers see their own schedule first, then every class program read-only */
  const secs = mySections();
  const tts = getTimetables();
  const issues = scheduleIssues();
  const jhs = secs.filter((s) => s.level === 'JHS'),
    shs = secs.filter((s) => s.level === 'SHS');
  const manage = canManageSchool();
  const nIss = (id) => issues.filter((x) => x.a.sectionId === id || (x.b && x.b.sectionId === id));
  const progCfg = (id, list, cap) =>
    dataTable(id, {
      rows: list,
      caption: cap,
      placeholder: 'Search section or adviser…',
      search: (s) => `${secLabel(s)} ${s.strand || ''} ${s.adviser ? tName(s.adviser) : ''}`,
      filters: [
        gradeFilter,
        {
          k: 'batch',
          label: 'Batch',
          opts: [
            ['morning', 'Morning'],
            ['afternoon', 'Afternoon'],
          ],
          get: (s) => s.batch,
        },
        {
          k: 'iss',
          label: 'Clashes',
          opts: [
            ['yes', 'Has clashes'],
            ['no', 'No clashes'],
          ],
          test: (s, v) => nIss(s.id).length > 0 === (v === 'yes'),
        },
      ],
      cols: [
        {
          h: 'Section',
          v: (s) =>
            `<span class="td-bold">${esc(secLabel(s))}</span>${s.strand ? `<div>${chip('strand', strandKey(s.strand), s.strand)}</div>` : ''}`,
        },
        { h: 'Batch', v: (s) => batchChip(s.batch) },
        {
          h: 'Homeroom adviser',
          v: (s) =>
            s.adviser ? esc(tName(s.adviser)) : '<span class="badge bg-warn">Not set</span>',
        },
        {
          h: 'Program',
          v: (s) => {
            const tt = tts.find((t) => t.sectionId === s.id);
            return !tt
              ? '<span class="badge bg-warn">None</span>'
              : tt.edited
                ? '<span class="badge bg-purple">Edited</span>'
                : tt.source === 'generated'
                  ? '<span class="badge bg-gold">AI generated</span>'
                  : tt.source === 'adjusted'
                    ? '<span class="badge bg-blue">Adjusted</span>'
                    : '<span class="badge bg-navy">School file</span>';
          },
        },
        {
          h: 'Min/day',
          cls: 'n',
          v: (s) => {
            const tt = tts.find((t) => t.sectionId === s.id);
            return tt ? ttTotals(tt).day : '—';
          },
        },
        {
          h: 'Min/week',
          cls: 'n',
          v: (s) => {
            const tt = tts.find((t) => t.sectionId === s.id);
            return tt ? ttTotals(tt).week : '—';
          },
        },
        {
          h: 'Clashes',
          v: (s) => {
            const l = nIss(s.id);
            if (!l.length) return '<span class="badge bg-green">None</span>';
            const by = {};
            l.forEach((x) => (by[x.type] = (by[x.type] || 0) + 1));
            return Object.entries(by)
              .map(([k, n]) => chip('conflict', k, `${n} ${ISSUE_LABEL[k].toLowerCase()}`))
              .join(' ');
          },
        },
        {
          h: '<span class="sr-only">Actions</span>',
          label: false,
          v: (s) =>
            `<div class="row-actions"><button class="btn-primary btn-sm" onclick="viewSectionTT(${s.id})" aria-label="View class program of ${esc(secLabel(s))}">${ic('eye')} View</button>${manage ? (tts.some((t) => t.sectionId === s.id) ? `<button class="btn-gold btn-sm" onclick="openTTEditor(${s.id})" aria-label="Edit class program of ${esc(secLabel(s))}">${ic('edit')} Edit</button>` : `<button class="btn-gold btn-sm" disabled title="No class program yet: generate one first">${ic('edit')} Edit</button>`) : ''}${canEditSections() ? `<button class="btn-outline btn-sm" onclick="openSectionForm(${s.id},true)">Rename</button>` : ''}${manage && s.level === 'JHS' ? `<button class="btn-outline btn-sm" onclick="runGenerate('sec:${s.id}')">Regenerate</button>` : ''}</div>`,
        },
      ],
    });
  const progCards = `<div class="card fade-up d3" style="margin-bottom:1rem"><div class="card-header"><div class="card-title">Junior High class programs</div><span class="badge bg-navy">${jhs.length} sections</span></div><div class="card-body">${progCfg('ttj', jhs, 'Junior High sections')}</div></div>
      <div class="card fade-up d4"><div class="card-header"><div class="card-title">Senior High class programs</div><span class="badge bg-navy">${shs.length} sections</span></div><div class="card-body">${progCfg('tts', shs, 'Senior High sections')}<p class="ttx-note">Senior High programs come from the school's schedule file. They can be edited by hand and count in every clash check.</p></div></div>`;
  if (teacher) {
    renderMySchedule();
    document.getElementById('main-content').insertAdjacentHTML('beforeend', progCards);
    return;
  }
  document.getElementById('main-content').innerHTML = `
      ${_ttEdit ? ttEditorHTML() : ''}
      ${
        manage
          ? `<div class="ai-panel fade-up">
        <div class="ai-panel-title">✦ AI Timetable Generator — Junior High (Grades 7–10)</div>
        <div class="ai-panel-sub">Builds class programs on the harmonized template: morning batch 6:15–11:50 and afternoon batch 12:30–6:05, Monday flag ceremony and RHGP, eight 45-minute subjects with a 15-minute break. It uses each section's preferred teachers, teacher availability, and every saved JHS and SHS schedule so no teacher is booked twice. Generated programs can then be edited by hand.</div>
        <div class="tt-gen-row">
          <label class="sr-only" for="tt-scope">Sections to generate</label>
          <select class="form-input" id="tt-scope">
            <option value="all">All JHS sections (${jhs.length})</option>
            <option value="morning">Morning batch — ${[...new Set(jhs.filter((s) => s.batch === 'morning').map((s) => s.grade))].map((g) => 'Grade ' + g).join(', ') || 'none'}</option>
            <option value="afternoon">Afternoon batch — ${[...new Set(jhs.filter((s) => s.batch === 'afternoon').map((s) => s.grade))].map((g) => 'Grade ' + g).join(', ') || 'none'}</option>
            ${jhs.map((s) => `<option value="sec:${s.id}">${esc(secLabel(s))} only</option>`).join('')}
          </select>
          <button class="btn-gold" onclick="runGenerate(document.getElementById('tt-scope').value)" ${jhs.length ? '' : 'disabled'}>✦ Generate</button>
        </div>
      </div>`
          : ''
      }
      <div id="tt-draft">${_ttDraft ? draftHTML() : ''}</div>
      <div class="card fade-up d2" style="margin-bottom:1rem">
        <div class="card-header"><div><div class="card-title">Schedule check</div><div class="card-sub">Teacher, room and homeroom clashes across every saved JHS and SHS program</div></div><button class="btn-outline btn-sm" onclick="viewAllClashes()">View all schedule clashes</button></div>
        <div class="card-body">${issuesSummaryHTML(issues, manage)}</div>
      </div>
      ${progCards}`;
}

function renderTeachers() {
  const list = myTeachers();
  const ents = allEntries();
  const secs = getSections();
  const users = DB.get('users') || [];
  const manage = canManageSchool();
  document.getElementById('main-content').innerHTML = `
      <div class="stats-grid fade-up">
        <div class="stat-card sc-gold"><div class="stat-icon si-gold">${ic('users')}</div><div class="stat-label">Teachers</div><div class="stat-val">${list.length}</div></div>
        <div class="stat-card sc-navy"><div class="stat-icon si-navy">${ic('grid')}</div><div class="stat-label">Junior High</div><div class="stat-val">${list.filter((t) => (t.dept || []).includes('JHS')).length}</div></div>
        <div class="stat-card sc-green"><div class="stat-icon si-green">${ic('grid')}</div><div class="stat-label">Senior High</div><div class="stat-val">${list.filter((t) => (t.dept || []).includes('SHS')).length}</div></div>
        <div class="stat-card sc-red"><div class="stat-icon si-red">${ic('user-check')}</div><div class="stat-label">Homeroom advisers</div><div class="stat-val">${list.filter((t) => secs.some((s) => s.adviser === t.id)).length}</div></div>
      </div>
      <div class="card fade-up d2"><div class="card-header"><div><div class="card-title">Faculty</div><div class="card-sub">Subjects decide who the AI can schedule; availability blocks periods</div></div>${manage ? '<button class="btn-primary btn-sm" onclick="openTeacherForm(null)">+ Add teacher</button>' : ''}</div>
      <div class="card-body">${dataTable('tch', {
        rows: list,
        caption: 'Teachers',
        placeholder: 'Search name, subject or specialization…',
        search: (t) =>
          `${t.name} ${t.spec || ''} ${(t.subjects || []).join(' ')} ${(t.shs || []).join(' ')} ${t.note || ''}`,
        filters: [
          {
            k: 'dept',
            label: 'Department',
            opts: [
              ['JHS', 'Junior High'],
              ['SHS', 'Senior High'],
            ],
            test: (t, v) => (t.dept || []).includes(v),
          },
          {
            k: 'sub',
            label: 'Subject',
            opts: JHS_SUBJECTS.map((s) => [s, s]),
            test: (t, v) => (t.subjects || []).includes(v),
          },
          {
            k: 'adv',
            label: 'Adviser',
            opts: [
              ['yes', 'Homeroom adviser'],
              ['no', 'Not an adviser'],
            ],
            test: (t, v) => secs.some((s) => s.adviser === t.id) === (v === 'yes'),
          },
        ],
        cols: [
          {
            h: 'Teacher',
            v: (t) =>
              `<span class="td-bold">${esc(t.name)}</span>${t.note ? `<div class="td-muted">${esc(t.note)}</div>` : ''}`,
          },
          {
            h: 'Specialization',
            v: (t) =>
              `${esc(t.spec || '')}<div class="td-muted">${(t.dept || []).join(' · ')}</div>`,
          },
          {
            h: 'Subjects',
            v: (t) =>
              `<div class="chips">${(t.subjects || []).map((s) => chip('subject', s, s)).join('')}${(t.shs || []).map((s) => `<span class="chip chip-alt">${esc(s)}</span>`).join('')}</div>`,
          },
          {
            h: 'Advisory',
            v: (t) => {
              const adv = secs.filter((s) => s.adviser === t.id);
              return adv.length
                ? adv.map((s) => esc(secLabel(s))).join('<br>')
                : '<span class="td-muted">—</span>';
            },
          },
          { h: 'Load (min/week)', cls: 'n', v: (t) => teacherLoad(t.id, ents).week },
          {
            h: 'Login',
            v: (t) => {
              const u = users.find((x) => x.teacherId === t.id);
              return `<span class="td-muted mono">${u ? esc(u.email) : '—'}</span>`;
            },
          },
          {
            h: '<span class="sr-only">Actions</span>',
            label: false,
            v: (t) =>
              `<div class="row-actions"><button class="btn-outline btn-sm" onclick="viewTeacherSchedule('${t.id}')">Schedule</button>${manage ? `<button class="btn-outline btn-sm" onclick="openTeacherForm('${t.id}')">Edit</button><button class="btn-danger btn-sm" onclick="removeTeacher('${t.id}')">Remove</button>` : ''}</div>`,
          },
        ],
      })}</div></div>`;
}
function renderSections() {
  const list = mySections();
  const studs = getStudents();
  document.getElementById('main-content').innerHTML = `
      <div class="card fade-up"><div class="card-header"><div><div class="card-title">Sections</div><div class="card-sub">Rename a section here and it updates everywhere: programs, teacher schedules and student records</div></div>${canManageSchool() ? '<button class="btn-primary btn-sm" onclick="openSectionForm(null)">+ Add section</button>' : ''}</div>
      <div class="card-body">${dataTable('sec', {
        rows: list,
        caption: 'Sections',
        placeholder: 'Search section, strand or adviser…',
        search: (s) =>
          `${s.name} ${s.strand || ''} grade ${s.grade} ${s.adviser ? tName(s.adviser) : ''}`,
        filters: [
          gradeFilter,
          {
            k: 'lvl',
            label: 'Level / strand',
            opts: [
              ['JHS', 'Junior High'],
              ['STEM', 'STEM'],
              ['ABM', 'ABM'],
              ['HUMSS', 'HUMSS'],
              ['TVL', 'TVL'],
            ],
            test: (s, v) => (v === 'JHS' ? s.level === 'JHS' : strandKey(s.strand).startsWith(v)),
          },
          {
            k: 'batch',
            label: 'Batch',
            opts: [
              ['morning', 'Morning'],
              ['afternoon', 'Afternoon'],
            ],
            get: (s) => s.batch,
          },
          {
            k: 'adv',
            label: 'Adviser',
            opts: [
              ['set', 'Adviser set'],
              ['none', 'No adviser'],
            ],
            test: (s, v) => !!s.adviser === (v === 'set'),
          },
        ],
        cols: [
          { h: 'Grade', v: (s) => gradeChip(s.grade) },
          { h: 'Section', v: (s) => sectionChip(s) },
          {
            h: 'Level / strand',
            v: (s) =>
              s.level === 'SHS'
                ? chip('strand', strandKey(s.strand), s.strand || 'Senior High')
                : chip('strand', 'JHS', 'Junior High'),
          },
          { h: 'Batch', v: (s) => batchChip(s.batch) },
          {
            h: 'Homeroom adviser',
            v: (s) =>
              s.adviser ? esc(tName(s.adviser)) : '<span class="badge bg-warn">Not set</span>',
          },
          { h: 'Students', cls: 'n', v: (s) => studs.filter((x) => x.sectionId === s.id).length },
          {
            h: '<span class="sr-only">Actions</span>',
            label: false,
            v: (s) =>
              `<div class="row-actions"><button class="btn-outline btn-sm" onclick="viewSectionTT(${s.id})">Program</button>${canEditSections() ? `<button class="btn-outline btn-sm" onclick="openSectionForm(${s.id},true)">Rename</button>` : ''}${canManageSchool() ? `<button class="btn-outline btn-sm" onclick="openSectionForm(${s.id})">Edit</button>` : ''}</div>`,
          },
        ],
      })}</div></div>`;
}
function renderStudents() {
  const isTeacher = currentUser().role === 'teacher';
  const st = getStudents()
    .filter((s) => (isTeacher ? mySectionIds().includes(s.sectionId) : inMyBranch(s)))
    .sort((a, b) => a.lname.localeCompare(b.lname));
  const canEnroll = ['registrar', 'branch'].includes(currentUser().role);
  document.getElementById('main-content').innerHTML = `
      <div class="card fade-up"><div class="card-header"><div><div class="card-title">${isTeacher ? 'Students in my classes' : 'Student records'}</div><div class="card-sub">${st.length} enrolled · S.Y. ${SY}</div></div>
        <div class="row-actions">${canEnroll ? `<button class="btn-primary btn-sm" onclick="navigate('enroll')">+ Enroll student</button>` : ''}<button class="btn-outline btn-sm" onclick="dtExport('stu','MTCGS_Students.csv')">Export shown (CSV)</button>${canRemoveStudents() ? `<button class="btn-outline btn-sm" onclick="viewRemovedStudents()">Removed students</button>` : ''}</div></div>
      <div class="card-body">${dataTable('stu', {
        rows: st,
        caption: 'Students',
        placeholder: 'Search name or LRN…',
        search: stuSearch,
        filters: [
          gradeFilter,
          sectionFilter(),
          {
            k: 'strand',
            label: 'Strand',
            opts: [
              ['JHS', 'JHS'],
              ['STEM', 'STEM'],
              ['ABM', 'ABM'],
              ['HUMSS', 'HUMSS'],
              ['TVL', 'TVL'],
            ],
            get: (s) => (s.strand === 'Arts & Design' ? 'TVL' : s.strand),
          },
          statFilter,
        ],
        rowAttr: (s) => `onclick="openStudentDetail(${s.id})" tabindex="0"`,
        cols: [
          { h: 'Student', v: stuName },
          { h: 'Grade', v: (s) => gradeChip(s.grade) },
          { h: 'Section', v: (s) => sectionChip(sectionById(s.sectionId)) },
          {
            h: 'Strand',
            v: (s) =>
              chip('strand', strandKey(s.strand === 'JHS' ? '' : s.strand), s.strand || 'JHS'),
          },
          { h: 'Voucher', v: (s) => voucherChip(s.voucher, s.voucherStatus) },
          {
            h: 'Discount',
            v: (s) =>
              s.discount && s.discount !== 'none'
                ? discountChip(s.discount)
                : '<span class="td-muted">—</span>',
          },
          ...(isTeacher
            ? []
            : [
                {
                  h: 'Balance',
                  cls: 'n',
                  v: (s) =>
                    s.excess
                      ? `<span style="color:var(--blue,#1E40AF)">+${peso(s.excess)}</span>`
                      : `<strong>${peso(s.balance)}</strong>`,
                },
                { h: 'Status', v: acctBadge },
              ]),
          {
            h: '<span class="sr-only">Actions</span>',
            label: false,
            v: (s) =>
              `<div class="row-actions"><button class="btn-icon" onclick="event.stopPropagation();openStudentDetail(${s.id})" title="View" aria-label="View ${esc(s.fname)} ${esc(s.lname)}">${ic('eye')}</button>${canRemoveStudents() ? `<button class="btn-icon" style="color:var(--red)" onclick="event.stopPropagation();removeStudent(${s.id})" title="Remove" aria-label="Remove ${esc(s.fname)} ${esc(s.lname)}">${ic('trash')}</button>` : ''}</div>`,
          },
        ],
        csv: {
          h: [
            'LRN',
            'Name',
            'Grade',
            'Section',
            'Strand',
            'Balance',
            'Voucher',
            'Voucher status',
            'Discount',
          ],
          v: (s) => [
            s.lrn,
            `${s.lname}, ${s.fname}`,
            s.grade,
            s.section || '',
            s.strand,
            s.balance,
            s.voucher || '',
            s.voucherStatus || '',
            s.discount || 'none',
          ],
        },
      })}</div></div>`;
}
function viewRemovedStudents() {
  const list = (DB.get('removed_students') || []).filter(inMyBranch).slice().reverse();
  openView(
    'Removed students',
    dataTable('rmv', {
      rows: list,
      caption: 'Removed students',
      placeholder: 'Search name, LRN, reason…',
      empty: 'No students have been removed.',
      search: (s) => `${s.lname} ${s.fname} ${s.lrn} ${(s.reasons || []).join(' ')} ${s.removedBy}`,
      cols: [
        {
          h: 'Student',
          v: (s) =>
            `<span class="td-bold">${esc(s.lname)}, ${esc(s.fname)}</span><div class="td-muted">LRN ${esc(s.lrn)} · Grade ${esc(s.grade)}</div>`,
        },
        { h: 'Reason', v: (s) => (s.reasons || []).map(esc).join('<br>') },
        {
          h: 'Removed',
          v: (s) =>
            `<span class="td-muted">${esc(new Date(s.removedAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }))}</span>`,
        },
        { h: 'By', v: (s) => `${esc(s.removedBy)}<div>${roleChip(s.removedByRole)}</div>` },
        { h: 'Guardian account', v: (s) => (s.guardianDeleted ? 'Deleted' : 'Kept') },
      ],
    }),
    { noPrint: true },
  );
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && currentPage === 'enroll' && document.getElementById('enroll-content')) {
    captureEnrollStep();
    saveEnrollDraft();
  }
});
