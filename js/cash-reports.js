'use strict';

/* Cash reports
       Totals are always computed from recorded transactions. Each finished day is saved once as a snapshot;
       saving again creates a new version, never overwriting an older one. */
let _cash = { type: 'daily', date: '' };
const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function cashRange(type, date) {
  const d = new Date((date || localDate()) + 'T00:00:00');
  if (type === 'weekly') {
    const mon = new Date(d);
    mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const sun = new Date(mon);
    sun.setDate(mon.getDate() + 6);
    return {
      from: ymd(mon),
      to: ymd(sun),
      label: `Week of ${mon.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })} – ${sun.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}`,
    };
  }
  if (type === 'monthly') {
    const a = new Date(d.getFullYear(), d.getMonth(), 1),
      b = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return {
      from: ymd(a),
      to: ymd(b),
      label: a.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' }),
    };
  }
  if (type === 'yearly')
    return {
      from: `${d.getFullYear()}-01-01`,
      to: `${d.getFullYear()}-12-31`,
      label: `Year ${d.getFullYear()}`,
    };
  return {
    from: ymd(d),
    to: ymd(d),
    label: d.toLocaleDateString('en-PH', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
  };
}
function cashTotals(from, to, branchFilter) {
  const inB = (x) => (branchFilter ? x.branch === branchFilter : inMyBranch(x));
  const pays = (DB.get('payments') || []).filter((p) => inB(p) && p.date >= from && p.date <= to);
  const ok = pays.filter(countedPay);
  const sum = (a) => a.reduce((t, x) => t + x.amount, 0);
  const refunds = getRefunds().filter(
    (r) =>
      r.status === 'released' &&
      r.releaseDate >= from &&
      r.releaseDate <= to &&
      inB({ branch: r.branch || (studentById(r.studentId) || {}).branch }),
  );
  const ch = {};
  ['cash', 'gcash', 'paypal', 'bank'].forEach((k) => {
    const l = ok.filter((p) => p.channel === k);
    ch[k] = { amount: sum(l), count: l.length };
  });
  return {
    ok,
    pays,
    refunds,
    channels: ch,
    collections: sum(ok),
    transactions: ok.length,
    refundTotal: sum(refunds),
    refundCount: refunds.length,
    net: sum(ok) - sum(refunds),
    voided: pays.filter((p) => p.status === 'void').length,
    pending: sum(pays.filter((p) => p.status === 'pending')),
    pendingCount: pays.filter((p) => p.status === 'pending').length,
  };
}
function snapshotOf(T) {
  return {
    collections: T.collections,
    transactions: T.transactions,
    channels: T.channels,
    refundTotal: T.refundTotal,
    refundCount: T.refundCount,
    net: T.net,
    voided: T.voided,
    pending: T.pending,
  };
}
// every finished day with activity gets an automatic saved report, once
function ensureDailySnapshots() {
  const reps = DB.get('cash_reports') || [];
  const today = localDate();
  let added = 0;
  const days = new Set(
    (DB.get('payments') || [])
      .map((p) => p.branch + '|' + p.date)
      .concat(
        getRefunds()
          .filter((r) => r.status === 'released')
          .map((r) => (r.branch || '') + '|' + r.releaseDate),
      ),
  );
  days.forEach((k) => {
    const [br, date] = k.split('|');
    if (!br || !date || date >= today || reps.some((r) => r.branch === br && r.date === date))
      return;
    reps.push({
      id: reps.reduce((m, r) => Math.max(m, r.id), 0) + 1,
      date,
      branch: br,
      version: 1,
      auto: true,
      savedAt: new Date().toISOString(),
      savedBy: 'System (end of day)',
      totals: snapshotOf(cashTotals(date, date, br)),
    });
    added++;
  });
  if (added) DB.set('cash_reports', reps);
}
function saveTodayCash() {
  if (!['finance', 'branch'].includes(currentUser().role)) return;
  const date = _cash.type === 'daily' && _cash.date ? _cash.date : localDate();
  const br = currentUser().branch === 'All Branches' ? null : currentUser().branch;
  if (!br) {
    toast('Choose a branch account to save branch reports.', 'error');
    return;
  }
  const reps = DB.get('cash_reports') || [];
  const prev = reps.filter((r) => r.branch === br && r.date === date);
  const totals = snapshotOf(cashTotals(date, date, br));
  if (prev.length && JSON.stringify(prev[prev.length - 1].totals) === JSON.stringify(totals)) {
    toast('Nothing changed since the last saved version of this report.');
    return;
  }
  reps.push({
    id: reps.reduce((m, r) => Math.max(m, r.id), 0) + 1,
    date,
    branch: br,
    version: prev.length + 1,
    auto: false,
    savedAt: new Date().toISOString(),
    savedBy: fullName(currentUser()),
    totals,
  });
  DB.set('cash_reports', reps);
  auditLog(
    'Cash report saved',
    'reports',
    date,
    `${br} daily cash report for ${date} (version ${prev.length + 1})`,
  );
  toast(`Saved as version ${prev.length + 1}. Earlier versions are kept.`);
  renderDailyCash();
}
function cashReportHTML(T, label, printing) {
  const rows = [
    ['Cash', 'cash'],
    ['GCash', 'gcash'],
    ['PayPal', 'paypal'],
    ['Bank transfer', 'bank'],
  ];
  return `${printing ? '' : ''}<table class="${printing ? '' : 'data-table cash-sum'}"><thead><tr><th scope="col">Channel</th><th scope="col" class="n">Transactions</th><th scope="col" class="n">Amount</th></tr></thead><tbody>
        ${rows.map(([l, k]) => `<tr><td>${printing ? l : channelChip(k)}</td><td class="n">${T.channels[k].count}</td><td class="n">${peso(T.channels[k].amount)}</td></tr>`).join('')}
        <tr class="tot"><td><strong>Total collections</strong></td><td class="n"><strong>${T.transactions}</strong></td><td class="n"><strong>${peso(T.collections)}</strong></td></tr>
        <tr><td>Less: refunds released</td><td class="n">${T.refundCount}</td><td class="n">(${peso(T.refundTotal)})</td></tr>
        <tr class="tot"><td><strong>Total collected (net)</strong></td><td></td><td class="n"><strong>${peso(T.net)}</strong></td></tr></tbody></table>
        <p class="${printing ? 'note' : 'td-muted'}">Not included: ${T.pendingCount} payment(s) worth ${peso(T.pending)} still being verified, and ${T.voided} voided receipt(s).</p>`;
}
function renderDailyCash() {
  ensureDailySnapshots();
  if (!_cash.date) _cash.date = localDate();
  const R = cashRange(_cash.type, _cash.date);
  const T = cashTotals(R.from, R.to);
  const canSave = ['finance', 'branch'].includes(currentUser().role);
  const hist = (DB.get('cash_reports') || [])
    .filter((r) => inMyBranch({ branch: r.branch }))
    .slice()
    .reverse();
  const per =
    _cash.type === 'daily'
      ? []
      : (() => {
          const keyOf = (p) => (_cash.type === 'yearly' ? p.date.slice(0, 7) : p.date);
          const m = {};
          T.ok.forEach((p) => {
            const k = keyOf(p);
            m[k] = m[k] || { n: 0, a: 0 };
            m[k].n++;
            m[k].a += p.amount;
          });
          return Object.entries(m).sort();
        })();
  document.getElementById('main-content').innerHTML = `
      <div class="card fade-up" style="margin-bottom:1rem"><div class="card-body cash-controls">
        <div class="seg" role="group" aria-label="Report period">${['daily', 'weekly', 'monthly', 'yearly'].map((t) => `<button class="${_cash.type === t ? 'active' : ''}" aria-pressed="${_cash.type === t}" onclick="_cash.type='${t}';renderDailyCash()">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
        <label class="dt-date"><span>${_cash.type === 'daily' ? 'Date' : 'Any date in the period'}</span><input type="date" id="cash-date" value="${_cash.date}" max="${localDate()}" onchange="_cash.date=this.value||localDate();renderDailyCash()"></label>
        <div class="row-actions" style="margin-left:auto"><button class="btn-outline btn-sm" onclick="printCashReport()">Print</button><button class="btn-outline btn-sm" onclick="exportCashReport()">Export CSV</button>${canSave && _cash.type === 'daily' ? `<button class="btn-primary btn-sm" onclick="saveTodayCash()">Save this day's report</button>` : ''}</div>
      </div></div>
      <div class="stats-grid fade-up d2">
        <div class="stat-card sc-gold"><div class="stat-label">Total collections</div><div class="stat-val">${peso(T.collections)}</div><div class="stat-change sc-neutral">${esc(R.label)}</div></div>
        <div class="stat-card sc-navy"><div class="stat-label">Transactions</div><div class="stat-val">${T.transactions}</div></div>
        <div class="stat-card sc-red"><div class="stat-label">Refunds released</div><div class="stat-val">${peso(T.refundTotal)}</div><div class="stat-change sc-neutral">${T.refundCount} refund(s)</div></div>
        <div class="stat-card sc-green"><div class="stat-label">Total collected (net)</div><div class="stat-val">${peso(T.net)}</div></div>
      </div>
      <div class="grid-2 fade-up d3" style="margin-bottom:1rem">
        <div class="card"><div class="card-header"><div class="card-title">By payment channel</div><span class="badge bg-gold">${esc(R.label)}</span></div><div class="card-body">${channelDonut(T.channels, 'Collections by payment channel, ' + R.label)}</div></div>
        ${
          per.length
            ? `<div class="card"><div class="card-header"><div class="card-title">Collections ${_cash.type === 'yearly' ? 'by month' : 'by day'}</div></div><div class="card-body">${barsSVG(
                per.map(([k, v]) => ({
                  label:
                    _cash.type === 'yearly'
                      ? [
                          'Jan',
                          'Feb',
                          'Mar',
                          'Apr',
                          'May',
                          'Jun',
                          'Jul',
                          'Aug',
                          'Sep',
                          'Oct',
                          'Nov',
                          'Dec',
                        ][+k.slice(5, 7) - 1]
                      : k.slice(8),
                  vals: [v.a],
                  tip: `${v.n} transaction${v.n === 1 ? '' : 's'}`,
                })),
                [{ name: 'Collected', color: CH_COL.single }],
                `Collections ${_cash.type === 'yearly' ? 'by month' : 'by day'}, ${R.label}`,
              )}<p class="field-hint">Exact figures are in the report's ${_cash.type === 'yearly' ? 'By month' : 'By day'} table.</p></div></div>`
            : ''
        }
      </div>
      <div class="grid-2 fade-up d3">
        <div class="card"><div class="card-header"><div class="card-title">${esc(R.label)}</div></div><div class="card-body">${cashReportHTML(T, R.label)}
          ${per.length ? `<h3 class="form-label" style="margin-top:1rem">${_cash.type === 'yearly' ? 'By month' : 'By day'}</h3><div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">${_cash.type === 'yearly' ? 'Month' : 'Date'}</th><th scope="col" class="n">Transactions</th><th scope="col" class="n">Collected</th></tr></thead><tbody>${per.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${v.n}</td><td class="n">${peso(v.a)}</td></tr>`).join('')}</tbody></table></div>` : ''}</div></div>
        <div class="card"><div class="card-header"><div><div class="card-title">Saved daily reports</div><div class="card-sub">Finished days are saved automatically; new saves add a version</div></div></div>
          <div class="card-body">${dataTable('cashh', {
            rows: hist,
            caption: 'Saved daily cash reports',
            placeholder: 'Search date…',
            empty: 'No saved reports yet. A day is saved automatically once it ends.',
            search: (r) => r.date + ' ' + r.branch,
            filters: [
              {
                k: 'month',
                label: 'Month',
                opts: [...new Set(hist.map((r) => r.date.slice(0, 7)))].map((m) => [m, m]),
                get: (r) => r.date.slice(0, 7),
              },
            ],
            cols: [
              { h: 'Date', v: (r) => `<strong>${esc(r.date)}</strong>` },
              { h: 'Branch', v: (r) => `<span class="td-muted">${esc(r.branch)}</span>` },
              {
                h: 'Version',
                v: (r) => `v${r.version}${r.auto ? ' <span class="td-muted">auto</span>' : ''}`,
              },
              { h: 'Collected', cls: 'n', v: (r) => peso(r.totals.collections) },
              {
                h: '<span class="sr-only">Open</span>',
                label: false,
                v: (r) =>
                  `<button class="btn-outline btn-sm" onclick="openSavedCash(${r.id})">Open</button>`,
              },
            ],
          })}</div></div>
      </div>
      <div class="card fade-up d4" style="margin-top:1rem"><div class="card-header"><div class="card-title">Transactions in this period</div></div><div class="card-body">${dataTable(
        'cashtx',
        {
          rows: T.pays.slice().reverse(),
          caption: 'Transactions',
          placeholder: 'Search OR #, student…',
          search: (p) => p.orNum + ' ' + p.studentName,
          filters: [
            {
              k: 'ch',
              label: 'Channel',
              opts: [
                ['cash', 'Cash'],
                ['gcash', 'GCash'],
                ['paypal', 'PayPal'],
                ['bank', 'Bank transfer'],
              ],
              get: (p) => p.channel,
            },
            {
              k: 'st',
              label: 'Status',
              opts: [
                ['verified', 'Verified'],
                ['pending', 'Pending'],
                ['void', 'Voided'],
              ],
              get: pStatus,
            },
          ],
          cols: [
            { h: 'Date', v: (p) => esc(p.date) },
            { h: 'OR #', v: (p) => `<span class="td-bold">${esc(p.orNum)}</span>` },
            { h: 'Student', v: (p) => esc(p.studentName) },
            { h: 'Channel', v: (p) => channelChip(p.channel) },
            { h: 'Status', v: (p) => chip('pstatus', pStatus(p), pStatus(p)) },
            { h: 'Amount', cls: 'n', v: (p) => peso(p.amount) },
          ],
        },
      )}</div></div>`;
}
function openSavedCash(id) {
  const r = (DB.get('cash_reports') || []).find((x) => x.id === id);
  if (!r) return;
  const now_ = snapshotOf(cashTotals(r.date, r.date, r.branch));
  const changed = JSON.stringify(now_) !== JSON.stringify(r.totals);
  const T = { ...r.totals, pendingCount: '—' };
  openView(
    `Daily cash report · ${r.date}`,
    `<p class="td-muted">${esc(r.branch)} · version ${r.version} · saved ${esc(new Date(r.savedAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }))} by ${esc(r.savedBy)}</p>
        ${changed ? `<div class="alert-box alert-warn" style="margin:.5rem 0"><p>Records for this day changed after it was saved</p><small>For example a receipt was voided later. Today's figures: ${peso(now_.collections)} collected, ${now_.transactions} transactions. The saved version below is kept unchanged.</small></div>` : ''}
        ${cashReportHTML({ ...T, pendingCount: r.totals.pendingCount || 0, pending: r.totals.pending || 0 }, r.date)}`,
    {
      printHTML:
        docHead('DAILY CASH REPORT', `${esc(r.date)} · v${r.version}`) +
        cashReportHTML({ ...T, pendingCount: 0 }, r.date, true),
    },
  );
}
function printCashReport() {
  const R = cashRange(_cash.type, _cash.date);
  const T = cashTotals(R.from, R.to);
  printDoc(
    'Cash report',
    docHead(`${_cash.type.toUpperCase()} CASH REPORT`, esc(R.label)) +
      cashReportHTML(T, R.label, true) +
      `<h2>Transactions</h2><table><thead><tr><th>Date</th><th>OR no.</th><th>Student</th><th>Channel</th><th class="n">Amount</th></tr></thead><tbody>${T.ok.map((p) => `<tr><td>${esc(p.date)}</td><td>${esc(p.orNum)}</td><td>${esc(p.studentName)}</td><td>${esc(CHANNEL_LABEL[p.channel])}</td><td class="n">${peso(p.amount)}</td></tr>`).join('') || '<tr><td colspan="5">No transactions.</td></tr>'}</tbody></table><div class="sig"><div>Prepared by: ${esc(fullName(currentUser()))}</div><div>Checked by</div></div>`,
  );
  auditLog('Cash report printed', 'reports', 0, `${_cash.type} report: ${R.label}`);
}
function exportCashReport() {
  const R = cashRange(_cash.type, _cash.date);
  const T = cashTotals(R.from, R.to);
  downloadCSV(
    `cash-report-${_cash.type}-${R.from}.csv`,
    [
      ['Report', R.label],
      ['Total collections', T.collections],
      ['Transactions', T.transactions],
      ['Cash', T.channels.cash.amount],
      ['GCash', T.channels.gcash.amount],
      ['PayPal', T.channels.paypal.amount],
      ['Bank transfer', T.channels.bank.amount],
      ['Refunds released', T.refundTotal],
      ['Total collected (net)', T.net],
      [],
      ['Date', 'OR #', 'Student', 'Channel', 'Status', 'Amount'],
    ].concat(
      T.pays.map((p) => [
        p.date,
        p.orNum,
        p.studentName,
        CHANNEL_LABEL[p.channel],
        pStatus(p),
        p.amount,
      ]),
    ),
  );
  auditLog('Report downloaded', 'reports', 0, `${_cash.type} cash report: ${R.label}`);
}
