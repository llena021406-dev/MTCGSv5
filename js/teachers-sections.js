'use strict';

// TEACHER: my schedule + dashboard
const myTeacherId = () => currentUser()?.teacherId;
function renderMySchedule() {
  const tid = myTeacherId();
  const adv = getSections().filter((s) => s.adviser === tid);
  document.getElementById('main-content').innerHTML = `
      <div class="card fade-up" style="margin-bottom:1rem"><div class="card-header"><div class="card-title">My teaching schedule</div><button class="btn-outline btn-sm" onclick="viewTeacherSchedule('${tid}')">Open printable view</button></div><div class="card-body">${tid ? teacherScheduleHTML(tid) : '<div class="empty-state"><h3>This account is not linked to a teacher record</h3><p>Ask the Branch Head to add you in Teachers.</p></div>'}</div></div>
      ${adv
        .map((s) => {
          const tt = getTimetables().find((t) => t.sectionId === s.id);
          return `<div class="card fade-up d2" style="margin-bottom:1rem"><div class="card-header"><div class="card-title">My advisory class</div><button class="btn-outline btn-sm" onclick="viewSectionTT(${s.id})">Open printable view</button></div><div class="card-body">${tt ? ttGridHTML(tt, { conflicts: findConflicts(allEntries()) }) : '<p class="td-muted">No class program saved yet.</p>'}</div></div>`;
        })
        .join('')}`;
}
function mySectionIds() {
  const tid = myTeacherId();
  return [
    ...new Set(
      allEntries()
        .filter((e) => e.teacher === tid)
        .map((e) => e.sectionId)
        .concat(
          getSections()
            .filter((s) => s.adviser === tid)
            .map((s) => s.id),
        ),
    ),
  ];
}
function renderTeacherDashboard() {
  const tid = myTeacherId();
  const t = teacherById(tid);
  const ents = allEntries().filter((e) => e.teacher === tid);
  const d = new Date();
  const wd = d.getDay() - 1;
  const mins = d.getHours() * 60 + d.getMinutes();
  const today = wd >= 0 && wd < 5 ? ents.filter((e) => e.day === wd).sort((a, b) => a.s - b.s) : [];
  const adv = getSections().filter((s) => s.adviser === tid);
  const ids = mySectionIds();
  const studs = (DB.get('students') || []).filter((s) => ids.includes(s.sectionId));
  const load = teacherLoad(tid, ents);
  document.getElementById('main-content').innerHTML = `
      <div class="stats-grid fade-up">
        <div class="stat-card sc-gold"><div class="stat-icon si-gold">${ic('calendar')}</div><div class="stat-label">Classes today</div><div class="stat-val">${today.filter((e) => e.kind === 'sub').length}</div><div class="stat-change sc-neutral">${wd >= 0 && wd < 5 ? WEEKDAYS[wd] : 'No classes on weekends'}</div></div>
        <div class="stat-card sc-navy"><div class="stat-icon si-navy">${ic('activity')}</div><div class="stat-label">Teaching load</div><div class="stat-val">${load.week}</div><div class="stat-change sc-neutral">credited minutes per week</div></div>
        <div class="stat-card sc-green"><div class="stat-icon si-green">${ic('users')}</div><div class="stat-label">Advisory class</div><div class="stat-val" style="font-size:17px">${adv.length ? esc(adv.map((s) => secLabel(s)).join(', ')) : 'None'}</div></div>
        <div class="stat-card sc-red"><div class="stat-icon si-red">${ic('list')}</div><div class="stat-label">Sections handled</div><div class="stat-val">${load.sections.length}</div></div>
      </div>
      <div class="grid-2 fade-up d2">
        <div class="card"><div class="card-header"><div class="card-title">Today's classes</div><button class="btn-outline btn-sm" onclick="navigate('timetable')">Full schedule</button></div>
          <div class="card-body">${
            !t
              ? '<p class="td-muted">This account is not linked to a teacher record.</p>'
              : today.length
                ? `<ul class="today-list">${today
                    .map((e) => {
                      const live = mins >= e.s && mins < e.e;
                      const past = mins >= e.e;
                      return `<li class="${live ? 'is-now' : past ? 'is-past' : ''}"><span class="today-time">${fmtAP(e.s)} – ${fmtAP(e.e)}</span><span><strong>${esc(e.label)}</strong><br><span class="td-muted">${esc(secLabel(sectionById(e.sectionId)))}</span></span>${live ? '<span class="badge bg-gold">Now</span>' : ''}</li>`;
                    })
                    .join('')}</ul>`
                : '<div class="empty-state"><h3>No classes today</h3><p>Your weekly schedule is under My Timetable.</p></div>'
          }</div></div>
        <div class="card"><div class="card-header"><div class="card-title">Students in my classes</div><span class="badge bg-navy">${studs.length}</span></div>
          <div class="card-body">${studs.length ? `<table class="data-table"><thead><tr><th scope="col">Name</th><th scope="col">Section</th><th scope="col">Account</th></tr></thead><tbody>${studs.map((s) => `<tr><td class="td-bold">${esc(s.lname)}, ${esc(s.fname)}</td><td>${esc(secLabel(sectionById(s.sectionId)))}</td><td>${statusBadge(s.balance)}</td></tr>`).join('')}</tbody></table>` : '<p class="td-muted">No enrolled students in your sections yet.</p>'}</div></div>
      </div>`;
}

// TEACHERS (Branch Head)
function availGrid(t) {
  const av = (t && t.avail) || defaultAvail();
  return ['morning', 'afternoon']
    .map(
      (b) =>
        `<fieldset class="avail-set"><legend>${BATCHES[b].label} <span class="td-muted">(${BATCHES[b].range})</span></legend><div class="avail-grid">${BATCHES[b].periods.map((p, i) => `<label><input type="checkbox" data-b="${b}" data-p="${i}" ${av[b][i] !== false ? 'checked' : ''}> P${i + 1} ${fmtRange(p[0], p[1])}</label>`).join('')}</div></fieldset>`,
    )
    .join('');
}
function openTeacherForm(tid) {
  const t = tid ? teacherById(tid) : null;
  openForm(
    t ? 'Edit teacher' : 'Add teacher',
    `
        <div class="form-row"><div class="form-group"><label class="form-label" for="tf-name">Name as shown on schedules</label><input class="form-input" id="tf-name" value="${esc(t ? t.name : '')}" placeholder="e.g. Ms. Maria Santos" autocomplete="off" data-rule="name" maxlength="60"></div>
        <div class="form-group"><label class="form-label" for="tf-spec">Profession / specialization</label><input class="form-input" id="tf-spec" value="${esc(t ? t.spec : '')}" placeholder="e.g. Math teacher"></div></div>
        <div class="form-row"><div class="form-group"><label class="form-label" for="tf-pemail">Personal email (optional, for contact)</label><input class="form-input" type="email" id="tf-pemail" maxlength="80" value="${esc(t ? ((DB.get('users') || []).find((u) => u.teacherId === t.id) || {}).personalEmail || '' : '')}" placeholder="e.g. maria.santos@gmail.com"></div>
        <div class="form-group"><span class="form-label">School email (portal login)</span><div class="form-input locked-field">${t ? esc(t.email || '—') : 'Issued by the school when you save'}</div></div></div>
        <fieldset class="avail-set"><legend>Junior High subjects this teacher can teach</legend><div class="avail-grid">${JHS_SUBJECTS.map((s) => `<label><input type="checkbox" class="tf-sub" value="${esc(s)}" ${t && (t.subjects || []).includes(s) ? 'checked' : ''}> ${esc(s)}</label>`).join('')}</div></fieldset>
        <div class="form-group"><label class="form-label" for="tf-shs">Senior High subjects (separate with commas)</label><input class="form-input" id="tf-shs" value="${esc(t ? (t.shs || []).join(', ') : '')}" placeholder="e.g. General Mathematics, Business Math"></div>
        <div class="form-group"><label class="form-label" for="tf-note">Other role (optional)</label><input class="form-input" id="tf-note" value="${esc(t ? t.note : '')}" placeholder="e.g. Sports coordinator"></div>
        <p class="form-label" style="margin-top:.5rem">Availability — untick periods this teacher cannot take</p>${availGrid(t)}
        <div id="tf-msg" role="alert"></div>`,
    [
      ['Cancel', 'btn-outline', "closeModal('modal-form')"],
      [
        t ? 'Save changes' : 'Add teacher',
        'btn-primary',
        `saveTeacher(${t ? `'${t.id}'` : 'null'})`,
      ],
    ],
  );
}
async function saveTeacher(tid) {
  const v = (id) => document.getElementById(id).value.trim();
  const name = v('tf-name').replace(/\s+/g, ' '),
    spec = v('tf-spec'),
    pemail = v('tf-pemail').toLowerCase();
  const subjects = [...document.querySelectorAll('.tf-sub:checked')].map((x) => x.value);
  const shs = v('tf-shs')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const msg = document.getElementById('tf-msg');
  if (!NAME_OK(name)) {
    msg.innerHTML =
      '<div class="alert-box alert-danger"><p>Enter the teacher\'s name using letters only (spaces, hyphens and periods are allowed).</p></div>';
    document.getElementById('tf-name').focus();
    return;
  }
  if (pemail && (!EMAIL_OK(pemail) || /@mtcgs\.edu\.ph$/.test(pemail))) {
    msg.innerHTML =
      '<div class="alert-box alert-danger"><p>Enter a valid personal email, not an @mtcgs.edu.ph address, or leave it blank.</p></div>';
    document.getElementById('tf-pemail').focus();
    return;
  }
  const linked =
    tid && (DB.get('users') || []).find((u) => u.teacherId === tid && u.status !== 'deleted');
  if (emailInUse(pemail, { userId: linked && linked.id })) {
    msg.innerHTML =
      '<div class="alert-box alert-danger"><p>This personal email already belongs to another account or a pending registration.</p></div>';
    document.getElementById('tf-pemail').focus();
    return;
  }
  if (!subjects.length && !shs.length) {
    msg.innerHTML =
      '<div class="alert-box alert-danger"><p>Choose at least one subject so the teacher can be scheduled.</p></div>';
    return;
  }
  const avail = defaultAvail();
  document
    .querySelectorAll('#modal-form [data-b]')
    .forEach((x) => (avail[x.dataset.b][+x.dataset.p] = x.checked));
  const list = getTeachers();
  const branch = currentUser().branch === 'All Branches' ? 'Patnubay' : currentUser().branch;
  if (
    list.some(
      (x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== tid && x.branch === branch,
    )
  ) {
    msg.innerHTML =
      '<div class="alert-box alert-danger"><p>A teacher with this name already exists in this branch.</p></div>';
    return;
  }
  const dept = (subjects.length ? ['JHS'] : []).concat(shs.length ? ['SHS'] : []);
  if (tid) {
    DB.update('teachers', tid, { name, spec, subjects, shs, dept, avail, note: v('tf-note') });
    DB.set(
      'users',
      (DB.get('users') || []).map((u) =>
        u.teacherId === tid && u.status !== 'deleted' ? { ...u, personalEmail: pemail } : u,
      ),
    );
    auditLog('Teacher updated', 'teachers', tid, `${name}: ${[...subjects, ...shs].join(', ')}`);
    closeModal('modal-form');
    navigate('teachers');
    return;
  }
  const id = 't' + Date.now().toString(36);
  const users = DB.get('users') || [];
  const email = schoolEmail(name, users);
  const t = { id, name, spec, subjects, shs, dept, avail, note: v('tf-note'), branch, email };
  DB.push('teachers', t);
  const pw = SEC.randomPassword();
  const h = await SEC.hash(pw);
  const tu = makeTeacherUser(t, users);
  delete tu.password;
  tu.pwHash = h.hash;
  tu.pwSalt = h.salt;
  tu.mustChange = true;
  tu.pwSetAt = tu.createdAt = new Date().toISOString();
  tu.personalEmail = pemail;
  DB.push('users', tu);
  auditLog(
    'Teacher added',
    'teachers',
    id,
    `${name} (${spec || 'teacher'}) — ${[...subjects, ...shs].join(', ')}`,
  );
  openForm(
    'Teacher added',
    `<div class="alert-box alert-success"><p>✓ ${esc(name)} was added to ${esc(branch)}</p></div>
        <p style="margin:.75rem 0 .25rem">Give these sign-in details to the teacher${pemail ? ` (personal email on file: ${esc(pemail)})` : ''}. They can change the password in My Profile.</p>
        <div class="sum-row"><span class="sum-label">School email (portal login)</span><span class="sum-val mono">${esc(email)}</span></div>
        <div class="sum-row"><span class="sum-label">Temporary password</span><span class="sum-val">${pw}</span></div>
        <p class="td-muted" style="font-size:12px;margin-top:.5rem">This password is shown only once and is not stored in readable form. The teacher must set a new password at first sign-in.</p>`,
    [['Done', 'btn-primary', "closeModal('modal-form');navigate('teachers')"]],
  );
}
function removeTeacher(tid) {
  const t = teacherById(tid);
  if (!t) return;
  const ld = teacherLoad(tid);
  const adv = getSections().filter((s) => s.adviser === tid);
  if (
    !confirm(
      `Remove ${t.name}?${ld.classes ? `\n\nThey have ${ld.classes} class meetings a week. Those periods will show "No teacher yet" until you regenerate or reassign.` : ''}${adv.length ? `\nThey advise ${adv.map(secLabel).join(', ')}; that section will need a new adviser.` : ''}\n\nTheir sign-in will be deactivated.`,
    )
  )
    return;
  DB.set(
    'timetables',
    getTimetables().map((tt) => ({
      ...tt,
      rows: tt.rows.map((r) =>
        r.k === 'sub' ? { ...r, c: r.c.map((c) => (c && c.t === tid ? { ...c, t: null } : c)) } : r,
      ),
    })),
  );
  DB.set(
    'sections',
    getSections().map((s) => (s.adviser === tid ? { ...s, adviser: null } : s)),
  );
  DB.set(
    'sections',
    getSections().map((s) => {
      if (!s.teachers) return s;
      const m = { ...s.teachers };
      Object.keys(m).forEach((k) => {
        if (m[k] === tid) delete m[k];
      });
      return { ...s, teachers: m };
    }),
  );
  DB.delete('teachers', tid);
  DB.set(
    'users',
    (DB.get('users') || []).map((u) => (u.teacherId === tid ? { ...u, status: 'inactive' } : u)),
  );
  auditLog('Teacher removed', 'teachers', tid, t.name);
  navigate('teachers');
}

// Sections
function openSectionForm(sid, renameOnly) {
  const s = sid ? sectionById(sid) : null;
  if (renameOnly) {
    openForm(
      'Rename section',
      `<div class="form-group"><label class="form-label" for="sec-name">New name for Grade ${s.grade} - ${esc(s.name)}</label><input class="form-input" id="sec-name" value="${esc(s.name)}" maxlength="40" autocomplete="off"></div><div id="sec-msg" role="alert"></div>`,
      [
        ['Cancel', 'btn-outline', "closeModal('modal-form')"],
        ['Rename', 'btn-primary', `saveSection(${sid},true)`],
      ],
    );
    return;
  }
  const tlist = myTeachers();
  const g = s ? s.grade : 7;
  const adviserOpts = `<option value="">— Not set —</option>${tlist
    .map((t) => {
      const other = getSections().find((x) => x.adviser === t.id && x.id !== sid);
      return `<option value="${t.id}" ${s && s.adviser === t.id ? 'selected' : ''}>${esc(t.name)}${other ? ` (advises ${esc(secLabel(other))})` : ''}</option>`;
    })
    .join('')}`;
  openForm(
    s ? 'Edit section' : 'Add section',
    `
        <div class="form-row"><div class="form-group"><label class="form-label" for="sec-grade">Grade</label><select class="form-input" id="sec-grade" onchange="document.getElementById('sec-shs').hidden=this.value<11;document.getElementById('sec-jhs').hidden=this.value>=11">${[7, 8, 9, 10, 11, 12].map((x) => `<option ${x == g ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label" for="sec-name">Section name</label><input class="form-input" id="sec-name" value="${esc(s ? s.name : '')}" maxlength="40" placeholder="e.g. Einstein"></div></div>
        <div class="form-row"><div class="form-group"><label class="form-label" for="sec-batch">Batch</label><select class="form-input" id="sec-batch"><option value="morning" ${!s || s.batch === 'morning' ? 'selected' : ''}>Morning (6:00 AM start)</option><option value="afternoon" ${s && s.batch === 'afternoon' ? 'selected' : ''}>Afternoon (12:15 PM start)</option></select></div>
        <div class="form-group"><label class="form-label" for="sec-adviser">Homeroom adviser</label><select class="form-input" id="sec-adviser">${adviserOpts}</select></div></div>
        <div id="sec-shs" ${g < 11 ? 'hidden' : ''}><div class="form-group"><label class="form-label" for="sec-strand">Strand</label><input class="form-input" id="sec-strand" value="${esc((s && s.strand) || '')}" placeholder="e.g. STEM"></div></div>
        <div id="sec-jhs" ${g >= 11 ? 'hidden' : ''}><fieldset class="avail-set"><legend>Preferred subject teachers (the AI tries these first)</legend><div class="form-grid-2">${JHS_SUBJECTS.map(
          (sub) =>
            `<div class="form-group" style="margin:0"><label class="form-label" for="sec-t-${sub.replace(/\s/g, '')}">${esc(sub)}</label><select class="form-input" id="sec-t-${sub.replace(/\s/g, '')}" data-sub="${esc(sub)}"><option value="">Any qualified teacher</option>${tlist
              .filter((t) => (t.subjects || []).includes(sub))
              .map(
                (t) =>
                  `<option value="${t.id}" ${s && s.teachers && s.teachers[sub] === t.id ? 'selected' : ''}>${esc(t.name)}</option>`,
              )
              .join('')}</select></div>`,
        ).join('')}</div></fieldset></div>
        <div id="sec-msg" role="alert"></div>`,
    [
      ['Cancel', 'btn-outline', "closeModal('modal-form')"],
      [s ? 'Save changes' : 'Add section', 'btn-primary', `saveSection(${sid || 'null'})`],
    ],
  );
}
function saveSection(sid, renameOnly) {
  const msg = document.getElementById('sec-msg');
  const fail = (t) => {
    msg.innerHTML = `<div class="alert-box alert-danger"><p>${t}</p></div>`;
  };
  const name = document.getElementById('sec-name').value.trim().replace(/\s+/g, ' ');
  const s = sid ? sectionById(sid) : null;
  const grade = renameOnly ? s.grade : Number(document.getElementById('sec-grade').value);
  const branch = s
    ? s.branch
    : currentUser().branch === 'All Branches'
      ? 'Patnubay'
      : currentUser().branch;
  if (!name) return fail('Enter a section name.');
  if (
    getSections().some(
      (x) =>
        x.id !== sid &&
        x.branch === branch &&
        x.grade === grade &&
        x.name.toLowerCase() === name.toLowerCase(),
    )
  )
    return fail(`Grade ${grade} already has a section named ${esc(name)}.`);
  if (renameOnly) {
    const old = s.name;
    DB.update('sections', sid, { name });
    DB.set(
      'students',
      (DB.get('students') || []).map((x) => (x.sectionId === sid ? { ...x, section: name } : x)),
    );
    auditLog('Section renamed', 'sections', sid, `Grade ${grade}: ${old} → ${name}`);
    closeModal('modal-form');
    navigate(currentPage);
    return;
  }
  const adviser = document.getElementById('sec-adviser').value || null;
  const batch = document.getElementById('sec-batch').value;
  const teachers = {};
  document.querySelectorAll('#modal-form [data-sub]').forEach((x) => {
    if (x.value) teachers[x.dataset.sub] = x.value;
  });
  const level = levelOf(grade);
  if (adviser) {
    const other = getSections().find((x) => x.adviser === adviser && x.id !== sid);
    if (
      other &&
      !confirm(
        `${tName(adviser)} already advises ${secLabel(other)}. Move them to this section? ${secLabel(other)} will need a new adviser.`,
      )
    )
      return;
    if (other) DB.update('sections', other.id, { adviser: null });
  }
  const data = {
    name,
    grade,
    level,
    batch,
    adviser,
    strand: level === 'SHS' ? document.getElementById('sec-strand').value.trim() : undefined,
    teachers: level === 'JHS' ? teachers : undefined,
  };
  if (s) {
    const batchChanged = s.batch !== batch && getTimetables().some((t) => t.sectionId === sid);
    DB.update('sections', sid, data);
    DB.set(
      'students',
      (DB.get('students') || []).map((x) => (x.sectionId === sid ? { ...x, section: name } : x)),
    );
    if (batchChanged) {
      DB.set(
        'timetables',
        getTimetables().filter((t) => t.sectionId !== sid),
      );
    }
    auditLog(
      'Section updated',
      'sections',
      sid,
      `${secLabel({ grade, name })}${batchChanged ? ' (batch changed — program cleared, regenerate it)' : ''}`,
    );
  } else {
    const id = getSections().reduce((m, x) => Math.max(m, x.id), 0) + 1;
    DB.push('sections', { id, branch, ...data });
    auditLog('Section added', 'sections', id, secLabel({ grade, name }));
  }
  closeModal('modal-form');
  navigate(currentPage);
}
function sectionOptions(grade, selected, branch) {
  const list = getSections().filter(
    (s) => String(s.grade) === String(grade) && (!branch || s.branch === branch),
  );
  return list.length
    ? list
        .map(
          (s) =>
            `<option value="${s.id}" ${String(selected) === String(s.id) ? 'selected' : ''}>${esc(s.name)}${s.strand ? ' (' + esc(s.strand) + ')' : ''}</option>`,
        )
        .join('')
    : '<option value="">No sections for this grade yet</option>';
}

// generic form modal
function openForm(title, body, buttons) {
  document.getElementById('form-title').textContent = title;
  document.getElementById('form-body').innerHTML = body;
  document.getElementById('form-foot').innerHTML = buttons
    .map(([l, c, a]) => `<button type="button" class="${c}" onclick="${a}">${l}</button>`)
    .join('');
  if (!document.getElementById('modal-form').classList.contains('open')) openModal('modal-form');
  else
    setTimeout(() => {
      const f = document.querySelector('#modal-form input,#modal-form select,#modal-form button');
      f && f.focus();
    }, 30);
}
