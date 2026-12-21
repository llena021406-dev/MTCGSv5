'use strict';

// Misc actions
let _chartMode = 'monthly';
/* Charts (inline SVG). Colours checked with the dataviz palette validator against white:
       purple vs gold separate under every colour-vision type; the aging ramp runs light → dark with age. ── */
const CH_COL = {
  collected: '#7A3FAE',
  outstanding: '#B8871F',
  cash: '#B8871F',
  gcash: '#7A3FAE',
  paypal: '#0070BA',
  bank: '#2d7a4f',
  single: '#7A3FAE',
  aging: ['#e8928c', '#d0625b', '#b23a34', '#8a2222'],
};
const kPeso = (v) =>
  v >= 1e6
    ? '₱' + +(v / 1e6).toFixed(1) + 'M'
    : v >= 1000
      ? '₱' + +(v / 1000).toFixed(v >= 1e4 ? 0 : 1) + 'k'
      : '₱' + Math.round(v);
const niceMax = (v) => {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((n) => n >= v);
};
const barPath = (x, y, w, base) => {
  const r = Math.min(4, w / 2, base - y);
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`;
};
const chartLegend = (series) =>
  series.length < 2
    ? ''
    : `<div class="chart-legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
function chartTable(cap, head, rows) {
  return `<details class="chart-table"><summary>Show as table</summary><div class="table-scroll"><table class="data-table"><caption class="sr-only">${esc(cap)}</caption><thead><tr>${head.map((h, i) => `<th scope="col"${i ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td class="n">${c}</td>` : `<th scope="row">${esc(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}
// groups: [{label,vals:[number|null…],color?,tip?}], one bar per series, 2px apart; null = no data yet (future month)
function barsSVG(groups, series, label) {
  const W = 600,
    H = 210,
    L = 50,
    B = 26,
    T = 10,
    pw = W - L - 6,
    ph = H - B - T,
    base = T + ph,
    n = series.length;
  const max = niceMax(Math.max(1000, ...groups.flatMap((g) => g.vals.map((v) => v || 0))));
  const gw = pw / groups.length,
    bw = Math.min(n > 1 ? 22 : 44, (gw * 0.72 - 2 * (n - 1)) / n),
    gx = (gw - (bw * n + 2 * (n - 1))) / 2,
    y = (v) => base - (v / max) * ph;
  const grid = [0, 0.5, 1]
    .map(
      (f) =>
        `<line x1="${L}" x2="${W - 6}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="rgba(62,21,104,${f ? 0.1 : 0.35})"/><text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end" font-size="11">${kPeso(max * f)}</text>`,
    )
    .join('');
  const bars = groups
    .map(
      (g, i) =>
        g.vals
          .map((v, j) =>
            !v
              ? ''
              : `<path class="mark" fill="${g.color || series[j].color}" d="${barPath(L + i * gw + gx + j * (bw + 2), y(v), bw, base)}"><title>${esc(g.label)} · ${esc(series[j].name)}: ${peso(v)}${g.tip ? ' · ' + esc(g.tip) : ''}</title></path>`,
          )
          .join('') +
        `<text x="${L + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle" font-size="11">${esc(g.label)}</text>`,
    )
    .join('');
  return `${chartLegend(series)}<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}. The figures are also listed in a table.">${grid}${bars}</svg>`;
}
function donutSVG(parts, label) {
  const tot = parts.reduce((t, p) => t + p.v, 0),
    r = 52,
    C = 2 * Math.PI * r,
    live = parts.filter((p) => p.v > 0);
  let off = 0;
  const segs = !tot
    ? `<circle r="${r}" cx="70" cy="70" fill="none" style="stroke:var(--cream-mid)" stroke-width="22"/>`
    : live
        .map((p) => {
          const len = (p.v / tot) * C,
            s = `<circle class="mark" r="${r}" cx="70" cy="70" fill="none" stroke="${p.color}" stroke-width="22" stroke-dasharray="${Math.max(0.5, len - (live.length > 1 ? 2 : 0))} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"><title>${esc(p.name)}: ${peso(p.v)} (${Math.round((p.v / tot) * 100)}%)</title></circle>`;
          off += len;
          return s;
        })
        .join('');
  return `<svg viewBox="0 0 140 140" role="img" aria-label="${esc(label)}: ${parts.map((p) => `${p.name} ${peso(p.v)}`).join(', ')}">${segs}<text x="70" y="66" text-anchor="middle" font-size="10" style="fill:var(--text-3)">Total</text><text x="70" y="83" text-anchor="middle" font-size="15" font-weight="700" style="fill:var(--navy)">${kPeso(tot)}</text></svg>`;
}
// chs: {cash|gcash|bank:{amount,count}} as cashTotals() returns
function channelDonut(chs, label) {
  const parts = [
      ['cash', 'Cash'],
      ['gcash', 'GCash'],
      ['paypal', 'PayPal'],
      ['bank', 'Bank transfer'],
    ].map(([k, name]) => ({ name, v: chs[k].amount, c: chs[k].count, color: CH_COL[k] })),
    tot = parts.reduce((t, p) => t + p.v, 0);
  return `<div class="donut-wrap">${donutSVG(parts, label)}<div>${parts.map((p) => `<div class="breakdown-item"><div class="bd-dot" style="background:${p.color}"></div><div class="bd-label">${p.name} · ${p.c} payment${p.c === 1 ? '' : 's'}</div><div class="bd-val">${peso(p.v)}</div><div class="bd-pct">${tot ? Math.round((p.v / tot) * 100) : 0}%</div></div>`).join('')}</div></div>`;
}
// Per S.Y. month: verified collections, and what families still owed at month end (current fees; enrolled students only)
function collectionSeries() {
  const st = getStudents().filter(inMyBranch),
    pays = (DB.get('payments') || []).filter(inMyBranch).filter(countedPay),
    refs = getRefunds().filter((r) => r.status === 'released');
  const byS = {},
    rbS = {};
  pays.forEach((p) => (byS[p.studentId] = byS[p.studentId] || []).push(p));
  refs.forEach((r) => (rbS[r.studentId] = rbS[r.studentId] || []).push(r));
  const nets = st.map((s) => ({
    id: s.id,
    net: ledger(s, [], []).net,
    from: (s.enrolledAt || '').slice(0, 10),
  }));
  const y0 = Number(SY_KEY.slice(0, 4)),
    names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    nowKey = localDate().slice(0, 7);
  return Array.from({ length: 12 }, (_, i) => {
    const m = (5 + i) % 12,
      key = `${y0 + (5 + i >= 12 ? 1 : 0)}-${String(m + 1).padStart(2, '0')}`,
      end = key + '-31';
    if (key > nowKey) return { label: names[m], key, collected: null, outstanding: null };
    const collected = pays.filter((p) => p.date.startsWith(key)).reduce((t, p) => t + p.amount, 0);
    const outstanding = nets
      .filter((x) => !x.from || x.from <= end)
      .reduce((t, x) => {
        const paid = (byS[x.id] || [])
            .filter((p) => p.date <= end)
            .reduce((a, p) => a + p.amount, 0),
          rf = (rbS[x.id] || [])
            .filter((r) => (r.releaseDate || '') <= end)
            .reduce((a, r) => a + r.amount, 0);
        return t + Math.max(0, x.net - (paid - rf));
      }, 0);
    return { label: names[m], key, collected, outstanding };
  });
}
function collectionsChart() {
  const M = collectionSeries(),
    q = _chartMode === 'quarterly';
  // self-check: this month's outstanding must equal the Outstanding Receivables tile (stored balances); a mismatch logs to the console
  const cur = M.find((m) => m.key === localDate().slice(0, 7)),
    tile = getStudents()
      .filter(inMyBranch)
      .reduce((t, s) => t + Math.max(0, s.balance || 0), 0);
  if (cur)
    console.assert(
      Math.abs(cur.outstanding - tile) < 0.01,
      `Collections chart: ${cur.label} outstanding ${cur.outstanding} ≠ receivables tile ${tile}`,
    );
  const G = q
    ? [0, 1, 2, 3].map((i) => {
        const seen = M.slice(i * 3, i * 3 + 3).filter((m) => m.collected != null);
        return {
          label: ['Jun–Aug', 'Sep–Nov', 'Dec–Feb', 'Mar–May'][i],
          vals: seen.length
            ? [seen.reduce((t, m) => t + m.collected, 0), seen[seen.length - 1].outstanding]
            : [null, null],
        };
      })
    : M.map((m) => ({ label: m.label, vals: [m.collected, m.outstanding] }));
  const show = (v) => (v == null ? '—' : peso(v));
  return (
    barsSVG(
      G,
      [
        { name: 'Collected', color: CH_COL.collected },
        { name: 'Outstanding at period end', color: CH_COL.outstanding },
      ],
      `Collected versus outstanding receivables by ${q ? 'quarter' : 'month'}, S.Y. ${SY}`,
    ) +
    chartTable(
      `Collected and outstanding by ${q ? 'quarter' : 'month'}`,
      [q ? 'Quarter' : 'Month', 'Collected', 'Outstanding'],
      G.map((g) => [g.label, show(g.vals[0]), show(g.vals[1])]),
    ) +
    '<p class="field-hint">Outstanding = what families still owed at the end of each period, at current fees. Months still to come stay empty.</p>'
  );
}
// Two panels, never one dual-axis chart: head count and collection rate have different scales
function gradeStrandHTML() {
  const st = getStudents().filter(inMyBranch);
  if (!st.length) return '<p class="td-muted">No students yet.</p>';
  const byS = {},
    rbS = {};
  (DB.get('payments') || []).forEach((p) => (byS[p.studentId] = byS[p.studentId] || []).push(p));
  getRefunds().forEach((r) => (rbS[r.studentId] = rbS[r.studentId] || []).push(r));
  const roll = (keys, kf, lab) =>
    keys
      .map((k) => {
        const g = st.filter((s) => kf(s) === k);
        let net = 0,
          got = 0;
        g.forEach((s) => {
          const L = ledger(s, byS[s.id] || [], rbS[s.id] || []);
          net += L.net;
          got += L.paid - L.refunded;
        });
        return {
          label: lab(k),
          n: g.length,
          got,
          net,
          rate: net ? Math.min(100, Math.round((got / net) * 100)) : 0,
        };
      })
      .filter((r) => r.n);
  const grades = roll(
    ['7', '8', '9', '10', '11', '12'],
    (s) => String(s.grade),
    (k) => 'Grade ' + k,
  );
  const strands = roll(
    [...new Set(st.map((s) => s.strand).filter((x) => x && x !== 'JHS'))].sort(),
    (s) => s.strand,
    (k) => k,
  );
  const bars = (rows, val, txt, tip) =>
    `<div class="hbar-grid">${rows.map((r) => `<div>${esc(r.label)}</div><div class="hbar-track" title="${esc(tip(r))}"><div class="hbar-fill" style="width:${val(r)}%;background:${CH_COL.single}"></div><span class="hbar-val">${txt(r)}</span></div>`).join('')}</div>`;
  const panel = (title, rows) => {
    const mx = Math.max(1, ...rows.map((r) => r.n));
    return `<h3 class="hbar-title">${title}</h3><div class="hbar-panels">
        <div><div class="td-muted" style="font-size:12.5px;margin-bottom:.35rem">Students enrolled</div>${bars(
          rows,
          (r) => (r.n / mx) * 100,
          (r) => r.n,
          (r) => `${r.label}: ${r.n} students`,
        )}</div>
        <div><div class="td-muted" style="font-size:12.5px;margin-bottom:.35rem">Collected, % of net fees</div>${bars(
          rows,
          (r) => r.rate,
          (r) => r.rate + '%',
          (r) => `${r.label}: ${peso(r.got)} of ${peso(r.net)}`,
        )}</div></div>`;
  };
  return (
    panel('By grade level', grades) +
    (strands.length ? '<div style="height:1rem"></div>' + panel('By SHS strand', strands) : '') +
    chartTable(
      'Enrollment and collection by grade and strand',
      ['Group', 'Students', 'Collected', 'Net fees', 'Rate'],
      grades.concat(strands).map((r) => [r.label, r.n, peso(r.got), peso(r.net), r.rate + '%']),
    )
  );
}
function exportCSV() {
  const students = DB.get('students') || [];
  downloadCSV(
    'MTCGS_Students.csv',
    [['LRN', 'Name', 'Grade', 'Section', 'Strand', 'Balance', 'Voucher']].concat(
      students.map((s) => [
        s.lrn,
        `${s.lname}, ${s.fname}`,
        s.grade,
        s.section,
        s.strand,
        s.balance,
        s.voucher || '',
      ]),
    ),
  );
}
function forgotPassword() {
  openForm(
    'Forgot your password?',
    '<p>For your security, passwords are reset by the school, not by email.</p><p style="margin-top:.5rem">Ask your Branch Head to reset it from <strong>User Management</strong>. They will give you a temporary password that you can change in <strong>My Profile</strong>.</p>',
    [['OK', 'btn-primary', "closeModal('modal-form')"]],
  );
}
function loadPendingUsers() {
  const pending = myPendingUsers();
  const body = document.getElementById('modal-users-body');
  if (!body) return;
  if (!pending.length) {
    body.innerHTML =
      '<div style="padding:1rem;text-align:center;color:var(--text-3)">No pending registrations.</div>';
    return;
  }
  // 3 columns so Approve/Reject stay in view in a narrow window; .dt stacks the rows as cards on phones
  body.innerHTML = `<div class="dt"><table class="data-table"><thead><tr><th>Request</th><th>Branch</th><th>Action</th></tr></thead>
      <tbody>${pending
        .map(
          (
            u,
          ) => `<tr><td data-label="Request"><div><div class="td-bold">${esc(u.fname)} ${esc(u.lname)} <span class="badge bg-navy">${esc(ROLE_LABELS[u.role] || u.role)}</span></div><div class="td-muted" style="overflow-wrap:anywhere">${esc(u.email)}</div><div class="td-muted">Requested ${esc(u.ts)}</div></div></td>
      <td data-label="Branch"><select class="form-input input-compact pending-branch" aria-label="Branch for ${esc(u.fname)} ${esc(u.lname)}" onchange="movePendingUser(${u.id},this.value)">${branchNames()
        .map((b) => `<option ${b === u.branch ? 'selected' : ''}>${esc(b)}</option>`)
        .join('')}</select></td>
      <td><div class="row-actions"><button class="btn-primary btn-sm" onclick="approveUser(${u.id})">Approve</button><button class="btn-danger btn-sm" onclick="rejectUser(${u.id})">Reject</button></div></td></tr>`,
        )
        .join('')}</tbody></table></div>`;
}
const branchNames = () =>
  [
    ...new Set(
      (DB.get('users') || []).map((u) => u.branch).filter((b) => b && b !== 'All Branches'),
    ),
  ].sort();
// a request filed under the wrong branch is handed to that branch's Branch Head
function movePendingUser(pid, branch) {
  const u = myPendingUsers().find((x) => x.id === pid);
  if (
    u &&
    branch !== u.branch &&
    confirm(`Send ${u.fname} ${u.lname}'s request to the ${branch} Branch Head?`)
  ) {
    DB.tx(() => {
      DB.update('pending_users', pid, { branch });
      auditLog(
        'Registration moved',
        'pending_users',
        pid,
        `${u.fname} ${u.lname} (${ROLE_LABELS[u.role] || u.role}) moved from ${u.branch} to ${branch}`,
      );
    });
    notifyBranchHead(
      branch,
      `New registration request: ${u.fname} ${u.lname} (${ROLE_LABELS[u.role] || u.role}), sent from ${u.branch}`,
    );
    toast(`Sent to the ${branch} Branch Head.`);
  }
  loadPendingUsers();
}
function rejectUser(pid) {
  if (!myPendingUsers().some((x) => x.id === pid) || !confirm('Reject this registration request?'))
    return;
  DB.delete('pending_users', pid);
  loadPendingUsers();
}
