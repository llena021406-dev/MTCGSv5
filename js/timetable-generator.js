'use strict';

/* Jhs generator
       Each section takes the 8 JHS subjects once per day, in the same period Monday to Friday (as in the template).
       Search: constraint backtracking with "fewest options first", restarts, and preferred teachers tried first. */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
function shuffle(a, r) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function generateJHS(targetIds, seed) {
  const targets = targetIds
    .map(sectionById)
    .filter((s) => s && s.level === 'JHS' && BATCHES[s.batch]);
  if (!targets.length) return null;
  const fixed = allEntries(targets.map((s) => s.id));
  const pool = getTeachers().filter((t) => t.branch === targets[0].branch);
  const cells = [];
  targets.forEach((sec) =>
    BATCHES[sec.batch].periods.forEach((p, pi) => cells.push({ sec, pi, s: p[0], e: p[1] })),
  );
  // static check per teacher x cell: availability + free all week against saved schedules (incl. SHS)
  const staticOK = {};
  pool.forEach((t) => {
    const mine = fixed.filter((e) => e.teacher === t.id);
    staticOK[t.id] = cells.map((c) => {
      const av = (t.avail && t.avail[c.sec.batch]) || [];
      return av[c.pi] !== false && !mine.some((e) => e.s < c.e && c.s < e.e);
    });
  });
  const qualified = {};
  JHS_SUBJECTS.forEach(
    (sub) => (qualified[sub] = pool.filter((t) => (t.subjects || []).includes(sub))),
  );
  let best = { size: -1, assign: null };
  const tries = [];
  for (let attempt = 0; attempt < 8; attempt++) {
    const r = rng((seed || Date.now()) + attempt * 7919);
    const assign = new Map(),
      used = {},
      runBusy = new Set();
    targets.forEach((s) => (used[s.id] = new Set()));
    const subjOrder = {};
    targets.forEach((s) => (subjOrder[s.id] = shuffle(JHS_SUBJECTS.slice(), r)));
    const options = (i) => {
      const c = cells[i];
      const out = [];
      const pref = c.sec.teachers || {};
      subjOrder[c.sec.id].forEach((sub) => {
        if (used[c.sec.id].has(sub)) return;
        qualified[sub].forEach((t) => {
          if (staticOK[t.id][i] && !runBusy.has(t.id + '|' + c.s))
            out.push({ sub, t: t.id, pref: pref[sub] === t.id ? 1 : 0 });
        });
      });
      return out;
    };
    let steps = 0;
    const LIMIT = 20000;
    const dfs = () => {
      if (++steps > LIMIT) return false;
      if (assign.size > best.size) best = { size: assign.size, assign: new Map(assign) };
      let bi = -1,
        bo = null;
      for (let i = 0; i < cells.length; i++) {
        if (assign.has(i)) continue;
        const o = options(i);
        if (!o.length) return false;
        if (!bo || o.length < bo.length) {
          bi = i;
          bo = o;
          if (o.length === 1) break;
        }
      }
      if (bi < 0) return true;
      const c = cells[bi];
      bo.sort((a, b) => b.pref - a.pref);
      for (const o of bo) {
        assign.set(bi, o);
        used[c.sec.id].add(o.sub);
        runBusy.add(o.t + '|' + c.s);
        if (dfs()) return true;
        assign.delete(bi);
        used[c.sec.id].delete(o.sub);
        runBusy.delete(o.t + '|' + c.s);
        if (steps > LIMIT) return false;
      }
      return false;
    };
    const ok = dfs();
    tries.push(steps);
    if (ok) {
      best = { size: cells.length, assign };
      break;
    }
  }
  // build rows; anything the search could not place is shown as an unassigned period with the reason
  const results = targets.map((sec) => {
    const B = BATCHES[sec.batch];
    const placed = {};
    const usedSub = new Set();
    cells.forEach((c, i) => {
      if (c.sec.id !== sec.id) return;
      const a = best.assign && best.assign.get(i);
      if (a) {
        placed[c.pi] = a;
        usedSub.add(a.sub);
      }
    });
    const missing = JHS_SUBJECTS.filter((s) => !usedSub.has(s));
    const issues = [];
    const subRow = (pi) => {
      const [s, e] = B.periods[pi];
      let a = placed[pi];
      let warn = false;
      if (!a) {
        const sub = missing.shift();
        a = { sub, t: null };
        warn = true;
        const why = qualified[sub].length
          ? `every ${sub} teacher (${qualified[sub].map((t) => t.name).join(', ')}) is busy or unavailable at ${fmtRange(s, e)}`
          : `no teacher in this branch is set to teach ${sub}`;
        issues.push(
          `${secLabel(sec)}: ${subjLabel(sub, sec)} at ${fmtRange(s, e)} has no teacher — ${why}.`,
        );
      }
      return {
        k: 'sub',
        s,
        e,
        m: JHS_CREDIT.subject,
        c: WEEKDAYS.map(() => ({ sub: a.sub, t: a.t })),
        warn,
      };
    };
    const rows = [
      { k: 'flag', s: B.flag[0], e: B.flag[1], m: JHS_CREDIT.flagDay },
      subRow(0),
      subRow(1),
      subRow(2),
      subRow(3),
      { k: 'brk', s: B.brk[0], e: B.brk[1], m: 0 },
      subRow(4),
      subRow(5),
      subRow(6),
      subRow(7),
    ];
    if (
      sec.adviser &&
      fixed.some((e) => e.teacher === sec.adviser && e.s < B.flag[1] && B.flag[0] < e.e)
    )
      issues.push(
        `${secLabel(sec)}: adviser ${tName(sec.adviser)} has another class during flag ceremony/RHGP (${fmtRange(B.flag[0], B.flag[1])}).`,
      );
    if (!sec.adviser)
      issues.push(`${secLabel(sec)}: no homeroom adviser yet. Set one in Sections.`);
    return { sectionId: sec.id, rows, issues };
  });
  return {
    results,
    solved: best.size === cells.length,
    cells: cells.length,
    placed: best.size,
    steps: tries.reduce((a, b) => a + b, 0),
  };
}

// Rendering
function teacherLoad(tid, entries) {
  const mine = (entries || allEntries()).filter((e) => e.teacher === tid);
  return {
    week: mine.reduce((a, e) => a + e.mins, 0),
    classes: mine.filter((e) => e.kind === 'sub').length,
    sections: [...new Set(mine.map((e) => e.sectionId))],
  };
}
function teacherScheduleHTML(tid) {
  const t = teacherById(tid);
  if (!t) return '<div class="empty-state"><h3>Teacher not found</h3></div>';
  const ents = allEntries().filter((e) => e.teacher === tid);
  const confs = findConflicts(allEntries()).filter((c) => c.teacher === tid);
  const bad = new Set(confs.flatMap((c) => [c.a, c.b]));
  const adv = getSections().filter((s) => s.adviser === tid);
  const head = `<div class="ttx-head"><div><div class="ttx-title">${esc(t.name)}</div><div class="ttx-meta">${esc(t.spec || 'Teacher')}${t.note ? ' · ' + esc(t.note) : ''} · Advisory: ${adv.length ? adv.map((s) => esc(secLabel(s))).join(', ') : 'none'} · S.Y. ${SY}</div></div></div>`;
  if (!ents.length)
    return (
      head +
      '<div class="empty-state"><h3>No classes scheduled yet</h3><p>Classes appear here once a class program that includes this teacher is saved.</p></div>'
    );
  const block = (name, list) => {
    if (!list.length) return '';
    const slots = [...new Map(list.map((e) => [e.s + '-' + e.e, [e.s, e.e]])).values()].sort(
      (a, b) => a[0] - b[0] || a[1] - b[1],
    );
    const dayTot = WEEKDAYS.map((_, d) =>
      list.filter((e) => e.day === d).reduce((a, e) => a + e.mins, 0),
    );
    const rows = slots
      .map(([s, e]) => {
        const here = list.filter((x) => x.s === s && x.e === e);
        const mins = Math.max(...here.map((x) => x.mins));
        return `<tr><th scope="row" class="ttx-time">${fmtRange(s, e)}</th><td class="n">${mins}</td>${WEEKDAYS.map(
          (_, d) => {
            const c = here.filter((x) => x.day === d);
            if (!c.length) return '<td class="ttx-empty">—</td>';
            const isBad = c.some((x) => bad.has(x));
            return `<td class="${c[0].kind === 'flag' ? 'ttx-flag' : ''}${isBad ? ' ttx-conf' : ''}"${isBad ? ' title="Overlaps another class"' : ''}>${c.map((x) => `<span class="ttx-sub">${esc(x.label)}</span><span class="ttx-t">${esc(secLabel(sectionById(x.sectionId)))}</span>`).join('')}</td>`;
          },
        ).join('')}<td class="n">${here.reduce((a, x) => a + x.mins, 0)}</td></tr>`;
      })
      .join('');
    return `<h3 class="ttx-block">${name}</h3><div class="table-scroll"><table class="ttx"><caption class="sr-only">${name} schedule of ${esc(t.name)}</caption>
          <thead><tr><th scope="col">Time</th><th scope="col">No. of minutes</th>${WEEKDAYS.map((d) => `<th scope="col">${d}</th>`).join('')}<th scope="col">No. of minutes per week</th></tr></thead>
          <tbody>${rows}</tbody><tfoot><tr><th scope="row">Total minutes</th><td></td>${dayTot.map((x) => `<td class="n">${x}</td>`).join('')}<td class="n">${dayTot.reduce((a, b) => a + b, 0)}</td></tr></tfoot></table></div>`;
  };
  const wk = ents.reduce((a, e) => a + e.mins, 0);
  return `<div class="ttx-wrap">${head}
        ${
          confs.length
            ? `<div class="alert-box alert-danger" style="margin:.5rem 0"><p>⚠ ${confs.length} overlapping class${confs.length > 1 ? 'es' : ''} in the saved schedules</p><small>${confs
                .slice(0, 6)
                .map(
                  (c) =>
                    `${WEEKDAYS[c.day]} ${fmtRange(c.a.s, c.a.e)} ${esc(c.a.label)} (${esc(secLabel(sectionById(c.a.sectionId)))}) overlaps ${fmtRange(c.b.s, c.b.e)} ${esc(c.b.label)} (${esc(secLabel(sectionById(c.b.sectionId)))})`,
                )
                .join('<br>')}</small></div>`
            : ''
        }
        ${block(
          'Morning',
          ents.filter((e) => e.s < 720),
        )}${block(
          'Afternoon',
          ents.filter((e) => e.s >= 720),
        )}
        <p class="ttx-note">Total credited teaching load: <strong>${wk} minutes per week</strong> (${(wk / 60).toFixed(2)} hours).</p></div>`;
}
function viewTeacherSchedule(tid) {
  openView('Teacher schedule', teacherScheduleHTML(tid));
}
