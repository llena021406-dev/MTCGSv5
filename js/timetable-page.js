'use strict';

// Ai timetable page
let _ttDraft = null;
function runGenerate(scope) {
  const jhs = mySections().filter((s) => s.level === 'JHS');
  const ids =
    scope === 'all'
      ? jhs.map((s) => s.id)
      : scope === 'morning' || scope === 'afternoon'
        ? jhs.filter((s) => s.batch === scope).map((s) => s.id)
        : [Number(String(scope).split(':')[1])];
  if (currentPage !== 'timetable') navigate('timetable');
  const box = document.getElementById('tt-draft');
  if (box)
    box.innerHTML =
      '<div class="card" style="margin-bottom:1rem"><div class="card-body"><div class="skel skel-line"></div><div class="skel skel-line"></div><p class="td-muted">Arranging classes and checking every teacher\'s time…</p></div></div>';
  setTimeout(() => {
    const res = generateJHS(ids, Date.now());
    if (!res) {
      if (box) box.innerHTML = '';
      return;
    }
    _ttDraft = { scope, ...res };
    renderTimetablePage();
    document.getElementById('tt-draft')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => {
      if (!_ttDraft) return;
      const n = _ttDraft.results.length;
      const miss = _ttDraft.cells - _ttDraft.placed;
      const msg = miss
        ? `${miss} period${miss > 1 ? 's' : ''} could not get a free teacher (shown in the preview).\n\nSave these ${n} class program${n > 1 ? 's' : ''} anyway? You can fix them later by adjusting teacher availability or adding a teacher.`
        : `All ${n} class program${n > 1 ? 's are' : ' is'} clash-free.\n\nSave ${n > 1 ? 'them' : 'it'} now? This replaces the current program${n > 1 ? 's' : ''} for ${n > 1 ? 'these sections' : 'this section'}.`;
      if (confirm(msg)) saveDraft();
    }, 200);
  }, 60);
}
function draftHTML() {
  const d = _ttDraft;
  const issues = d.results.flatMap((r) => r.issues || []);
  if (d.fix) {
    const miss = d.cells - d.placed;
    const advN = Object.keys(d.adv).length;
    const srcBadge = (r) =>
      r.source === 'adjusted'
        ? '<span class="badge bg-blue">periods or teacher changed</span>'
        : '<span class="badge bg-gold">regenerated</span>';
    return `<div class="card fade-up" style="margin-bottom:1rem;border:2px solid var(--gold)">
        <div class="card-header"><div><div class="card-title">Overlap fix — preview, not saved yet</div><div class="card-sub">${d.results.length} program${d.results.length === 1 ? '' : 's'} changed${advN ? ` · ${advN} adviser${advN > 1 ? 's' : ''} changed` : ''}${d.widened ? ' · widened to the whole batch to place every period' : ''}</div></div>
          <div class="row-actions">${d.results.length || advN ? `<button class="btn-primary btn-sm" onclick="saveDraft()">Save fix</button>` : ''}<button class="btn-outline btn-sm" onclick="fixOverlaps()">Regenerate</button><button class="btn-outline btn-sm" onclick="_ttDraft=null;renderTimetablePage()">Discard</button></div></div>
        <div class="card-body">
          <div class="fix-stats"><div><span class="fix-num">${d.before}</span><span class="td-muted">overlaps now</span></div><div class="fix-arrow" aria-hidden="true">→</div><div><span class="fix-num ${d.after.length ? 'bad' : 'good'}">${d.after.length}</span><span class="td-muted">after this fix</span></div></div>
          ${
            miss
              ? `<div class="alert-box alert-danger" style="margin:.75rem 0"><p>⚠ ${miss} period${miss > 1 ? 's' : ''} without a teacher</p><small>${issues
                  .filter((i) => i.includes('no teacher'))
                  .slice(0, 8)
                  .map(esc)
                  .join('<br>')}</small></div>`
              : ''
          }
          ${d.notes.length ? `<div class="alert-box alert-info" style="margin:.75rem 0"><p>Senior High and homeroom changes</p><small>${d.notes.map(esc).join('<br>')}</small></div>` : ''}
          ${
            d.after.length
              ? `<div class="alert-box alert-warn" style="margin:.75rem 0"><p>Still overlapping — needs a manual change</p><small>${d.after
                  .slice(0, 8)
                  .map(
                    (c) =>
                      `<b>${esc(tName(c.teacher))}</b> — ${WEEKDAYS[c.day]}: ${esc(c.a.label)} (${esc(secLabel(sectionById(c.a.sectionId)))}, ${fmtRange(c.a.s, c.a.e)}) and ${esc(c.b.label)} (${esc(secLabel(sectionById(c.b.sectionId)))}, ${fmtRange(c.b.s, c.b.e)})`,
                  )
                  .join(
                    '<br>',
                  )}${d.after.length > 8 ? `<br>…and ${d.after.length - 8} more` : ''}<br>No free period or other qualified teacher was found. Add a teacher who can take one of these subjects, or free up time in Teachers, then run the fix again.</small></div>`
              : '<div class="alert-box alert-success" style="margin:.75rem 0"><p>✓ No teacher will be booked in two classes at the same time</p></div>'
          }
          ${d.results.map((r) => `<details class="tt-draft-item"><summary>${esc(secLabel(sectionById(r.sectionId)))} ${srcBadge(r)}${r.rows.some((x) => x.warn) ? ' <span class="badge bg-red">needs a teacher</span>' : ''}</summary>${ttGridHTML({ sectionId: r.sectionId, rows: r.rows, source: r.source })}</details>`).join('')}
        </div></div>`;
  }
  const miss = d.cells - d.placed;
  return `<div class="card fade-up" style="margin-bottom:1rem;border:2px solid var(--gold)">
        <div class="card-header"><div><div class="card-title">Generated preview — not saved yet</div><div class="card-sub">${d.results.length} section${d.results.length > 1 ? 's' : ''} · ${d.placed} of ${d.cells} periods placed</div></div>
          <div class="row-actions"><button class="btn-primary btn-sm" onclick="saveDraft()">Save program${d.results.length > 1 ? 's' : ''}</button><button class="btn-outline btn-sm" onclick="runGenerate(_ttDraft.scope)">Regenerate</button><button class="btn-outline btn-sm" onclick="_ttDraft=null;renderTimetablePage()">Discard</button></div></div>
        <div class="card-body">
          ${
            miss
              ? `<div class="alert-box alert-danger" style="margin-bottom:.75rem"><p>⚠ ${miss} period${miss > 1 ? 's' : ''} without a teacher</p><small>${issues
                  .filter((i) => i.includes('no teacher'))
                  .slice(0, 8)
                  .map(esc)
                  .join('<br>')}</small></div>`
              : '<div class="alert-box alert-success" style="margin-bottom:.75rem"><p>✓ Every period has a teacher and no one is double-booked</p></div>'
          }
          ${
            issues.filter((i) => !i.includes('no teacher')).length
              ? `<div class="alert-box alert-warn" style="margin-bottom:.75rem"><p>Homeroom notes</p><small>${issues
                  .filter((i) => !i.includes('no teacher'))
                  .map(esc)
                  .join('<br>')}</small></div>`
              : ''
          }
          ${d.results.map((r) => `<details class="tt-draft-item"${d.results.length <= 2 ? ' open' : ''}><summary>${esc(secLabel(sectionById(r.sectionId)))}${r.rows.some((x) => x.warn) ? ' <span class="badge bg-red">needs a teacher</span>' : ''}</summary>${ttGridHTML({ sectionId: r.sectionId, rows: r.rows, source: 'generated' })}</details>`).join('')}
        </div></div>`;
}
function saveDraft() {
  if (!_ttDraft) return;
  const ids = _ttDraft.results.map((r) => r.sectionId);
  const fixed = allEntries(ids);
  const clashes = [];
  _ttDraft.results.forEach((res) =>
    res.rows.forEach((r) => {
      if (r.k !== 'sub') return;
      r.c.forEach((c, d) => {
        if (!c || !c.t) return;
        const hit = fixed.find((x) => x.teacher === c.t && x.day === d && x.s < r.e && r.s < x.e);
        if (hit) clashes.push(`${tName(c.t)} on ${WEEKDAYS[d]} ${fmtRange(r.s, r.e)}`);
      });
    }),
  );
  if (clashes.length) {
    alert(
      `Not saved. Saved schedules changed after this preview was made, so it would now clash:\n${[...new Set(clashes)].slice(0, 5).join('\n')}\n\nGenerate again to get an up-to-date program.`,
    );
    return;
  }
  const keep = getTimetables().filter((t) => !ids.includes(t.sectionId));
  const stamp = now();
  const adv = _ttDraft.adv || {};
  if (_ttDraft.fix) {
    const now_ = branchConflicts(allEntries()).length;
    if (
      now_ !== _ttDraft.before &&
      !confirm(
        `Saved programs changed after this preview was made (${now_} overlaps now, ${_ttDraft.before} before). Save anyway?`,
      )
    )
      return;
  }
  Object.entries(adv).forEach(([sid, t]) => DB.update('sections', Number(sid), { adviser: t }));
  DB.set(
    'timetables',
    keep.concat(
      _ttDraft.results.map((res) => {
        const sec = sectionById(res.sectionId);
        return {
          id: 'tt-' + res.sectionId + '-' + Date.now(),
          sectionId: res.sectionId,
          branch: sec.branch,
          source: res.source || 'generated',
          sy: SY_KEY,
          created: stamp,
          rows: res.rows.map((r) => {
            const { warn, ...rest } = r;
            return rest;
          }),
        };
      }),
    ),
  );
  if (_ttDraft.fix)
    auditLog(
      'Schedule overlaps fixed',
      'timetables',
      ids.join(','),
      `Overlaps ${_ttDraft.before} → ${_ttDraft.after.length}; changed: ${ids
        .map((i) => secLabel(sectionById(i)))
        .concat(Object.keys(adv).map((i) => secLabel(sectionById(Number(i))) + ' adviser'))
        .join(', ')}`,
    );
  else
    auditLog(
      'Timetable saved',
      'timetables',
      ids.join(','),
      `${ids.length} JHS class program${ids.length > 1 ? 's' : ''} saved: ${ids.map((i) => secLabel(sectionById(i))).join(', ')}`,
    );
  _ttDraft = null;
  navigate('timetable');
}

/* Fix overlaps
       Regenerates only what clashes, then shows a before/after preview to save.
       1) JHS sections in a clash are regenerated around every other saved program (widened to their whole batch if needed).
       2) A homeroom adviser who is busy at flag/RHGP time is swapped for a free teacher of that section.
       3) Clashes inside Senior High are repaired by swapping two periods of the same section on that day,
          or by giving the class to another free teacher who teaches that subject. Anything left is listed for a manual fix. */
function previewEntries(results, adv) {
  const secMap = new Map(
    getSections().map((s) => [
      s.id,
      adv && adv[s.id] !== undefined ? { ...s, adviser: adv[s.id] } : s,
    ]),
  );
  const ids = results.map((r) => r.sectionId);
  const tts = getTimetables()
    .filter((t) => !ids.includes(t.sectionId))
    .concat(results.map((r) => ({ sectionId: r.sectionId, rows: r.rows })));
  return tts.flatMap((tt) => {
    const sec = secMap.get(tt.sectionId);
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
        if (!c) return;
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
        });
      });
    });
    return out;
  });
}
const branchConflicts = (entries) =>
  findConflicts(entries).filter((c) => inMyBranch(sectionById(c.a.sectionId) || {}));
function shsTeacherFor(label) {
  const norm = (t) =>
    String(t)
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const L = norm(label);
  return (t) =>
    (t.shs || []).some((s) => {
      const S = norm(s);
      return S && (L.includes(S) || S.includes(L.split(' ').slice(0, 2).join(' ')));
    });
}
function repairOverlaps(results, adv, notes) {
  const work = (id) => {
    let r = results.find((x) => x.sectionId === id);
    if (!r) {
      const tt = getTimetables().find((t) => t.sectionId === id);
      if (!tt) return null;
      r = {
        sectionId: id,
        rows: JSON.parse(JSON.stringify(tt.rows)),
        issues: [],
        source: 'adjusted',
      };
      results.push(r);
    }
    return r;
  };
  const count = () => branchConflicts(previewEntries(results, adv)).length;
  const stuck = new Set();
  for (let pass = 0; pass < 80; pass++) {
    const confs = branchConflicts(previewEntries(results, adv));
    const c = confs.find((k) => !stuck.has(k.teacher + '|' + k.day + '|' + k.a.s + '|' + k.b.s));
    if (!c) break;
    const base = confs.length;
    let fixed = false;
    for (const e of [c.a, c.b]) {
      const sec = sectionById(e.sectionId);
      if (!sec) continue;
      // homeroom adviser busy at flag/RHGP time → give homeroom to a free teacher of this section
      if (e.kind === 'flag') {
        const r = work(sec.id);
        const f = r && r.rows.find((x) => x.k === 'flag');
        if (!f) continue;
        const teaching = [
          ...new Set(
            r.rows
              .filter((x) => x.k === 'sub')
              .flatMap((x) => x.c.filter(Boolean).map((cc) => cc.t))
              .filter((t) => t && t !== '@adviser'),
          ),
        ];
        const advising = new Set(
          getSections()
            .map((s) => (adv[s.id] !== undefined ? adv[s.id] : s.adviser))
            .filter(Boolean),
        );
        const pool = teaching
          .concat(
            getTeachers()
              .filter((t) => t.branch === sec.branch)
              .map((t) => t.id),
          )
          .filter((v, i, a) => a.indexOf(v) === i && !advising.has(v));
        const old = adv[sec.id] !== undefined ? adv[sec.id] : sec.adviser;
        for (const cand of pool) {
          adv[sec.id] = cand;
          if (count() < base) {
            notes.push(
              `${secLabel(sec)}: homeroom adviser changed from ${tName(old)} to ${tName(cand)}, who is free at flag ceremony/RHGP.`,
            );
            fixed = true;
            break;
          }
        }
        if (fixed) break;
        adv[sec.id] = old;
        continue;
      }
      if (sec.level !== 'SHS') continue; /* JHS clashes are handled by regeneration */
      const r = work(sec.id);
      if (!r) continue;
      const ri = r.rows.findIndex((x) => x.k === 'sub' && x.s === e.s && x.e === e.e);
      if (ri < 0) continue;
      const d = e.day;
      const cell = r.rows[ri].c[d];
      if (!cell) continue;
      // A) swap with another period of the same section on the same day
      for (let rj = 0; rj < r.rows.length && !fixed; rj++) {
        const o = r.rows[rj];
        if (rj === ri || o.k !== 'sub' || o.e - o.s !== e.e - e.s)
          continue; /* swap, or move into an empty period */
        const a = r.rows[ri].c[d],
          b = o.c[d] || null;
        r.rows[ri].c[d] = b;
        o.c[d] = a;
        if (count() < base) {
          notes.push(
            b
              ? `${secLabel(sec)}, ${WEEKDAYS[d]}: ${a.sub} moved to ${fmtRange(o.s, o.e)} and ${b.sub} moved to ${fmtRange(r.rows[ri].s, r.rows[ri].e)}.`
              : `${secLabel(sec)}, ${WEEKDAYS[d]}: ${a.sub} moved from ${fmtRange(r.rows[ri].s, r.rows[ri].e)} to the free period ${fmtRange(o.s, o.e)}.`,
          );
          r.source = 'adjusted';
          fixed = true;
        } else {
          r.rows[ri].c[d] = a;
          o.c[d] = b;
        }
      }
      if (fixed) break;
      // B) another teacher who teaches this subject and is free then
      const teaches = shsTeacherFor(cell.sub);
      const old = cell.t;
      for (const t of getTeachers().filter(
        (t) => t.branch === sec.branch && t.id !== e.teacher && teaches(t),
      )) {
        cell.t = t.id;
        if (count() < base) {
          notes.push(
            `${secLabel(sec)}, ${WEEKDAYS[d]} ${fmtRange(e.s, e.e)}: ${cell.sub} given to ${t.name} (was ${tName(e.teacher)}).`,
          );
          r.source = 'adjusted';
          fixed = true;
          break;
        }
      }
      if (fixed) break;
      cell.t = old;
    }
    if (!fixed) stuck.add(c.teacher + '|' + c.day + '|' + c.a.s + '|' + c.b.s);
  }
  // drop untouched copies so only real changes are saved
  for (let i = results.length - 1; i >= 0; i--) {
    const r = results[i];
    if (r.source !== 'adjusted' || r._keep) continue;
    const tt = getTimetables().find((t) => t.sectionId === r.sectionId);
    if (tt && JSON.stringify(tt.rows) === JSON.stringify(r.rows)) results.splice(i, 1);
  }
}
function fixOverlaps() {
  const before = branchConflicts(allEntries());
  if (!before.length) {
    alert('There are no overlapping classes to fix.');
    return;
  }
  if (currentPage !== 'timetable') navigate('timetable');
  const box = document.getElementById('tt-draft');
  if (box)
    box.innerHTML =
      '<div class="card" style="margin-bottom:1rem"><div class="card-body"><div class="skel skel-line"></div><div class="skel skel-line"></div><p class="td-muted">Regenerating the sections that overlap and re-checking every teacher\'s time…</p></div></div>';
  setTimeout(() => {
    const involved = [...new Set(before.flatMap((c) => [c.a.sectionId, c.b.sectionId]))]
      .map(sectionById)
      .filter(Boolean);
    const jhsIds = involved.filter((s) => s.level === 'JHS').map((s) => s.id);
    let res = null,
      widened = false;
    if (jhsIds.length) {
      res = generateJHS(jhsIds, Date.now());
      if (!res.solved) {
        const b = new Set(jhsIds.map((i) => sectionById(i).batch));
        const wide = mySections()
          .filter((s) => s.level === 'JHS' && b.has(s.batch))
          .map((s) => s.id);
        const r2 = generateJHS(wide, Date.now() + 1);
        if (r2 && (r2.solved || r2.placed > res.placed)) {
          res = r2;
          widened = true;
        }
      }
    }
    const results = res ? res.results.map((r) => ({ ...r, source: 'generated' })) : [];
    const adv = {};
    const notes = [];
    repairOverlaps(results, adv, notes);
    const after = branchConflicts(previewEntries(results, adv));
    _ttDraft = {
      scope: 'fix',
      fix: true,
      results,
      adv,
      notes,
      widened,
      before: before.length,
      after,
      cells: res ? res.cells : 0,
      placed: res ? res.placed : 0,
      regenerated: res ? res.results.length : 0,
    };
    renderTimetablePage();
    document.getElementById('tt-draft')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => {
      if (!_ttDraft || !_ttDraft.fix) return;
      const d = _ttDraft;
      const n = d.results.length + Object.keys(d.adv).length;
      if (!n) {
        alert(
          `None of the ${d.before} overlaps can be fixed automatically. They are listed on the page with what to change by hand.`,
        );
        return;
      }
      const miss = d.cells - d.placed;
      if (
        confirm(
          `Overlapping classes: ${d.before} now → ${d.after.length} after this fix.\n\n${d.results.length} class program${d.results.length === 1 ? '' : 's'} will change${Object.keys(d.adv).length ? ` and ${Object.keys(d.adv).length} homeroom adviser${Object.keys(d.adv).length > 1 ? 's' : ''}` : ''}.${miss ? `\n${miss} period${miss > 1 ? 's' : ''} still need a teacher.` : ''}${d.after.length ? `\n${d.after.length} overlap${d.after.length > 1 ? 's' : ''} need a manual change (listed on the page).` : ''}\n\nSave the fix now?`,
        )
      )
        saveDraft();
    }, 200);
  }, 60);
}
