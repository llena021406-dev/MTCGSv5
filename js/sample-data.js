'use strict';

/* SAMPLE DATA (demo / testing)
       Every section gets realistic students. Balances are produced by the same ledger() used everywhere,
       so payments, discounts, vouchers, refunds and balances always agree. Seeded random = same data each time. */
const DATA_VER = 3;
function samplePdf(text) {
  const t = String(text).replace(/[()\\]/g, '');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const stream = `BT /F1 20 Tf 60 760 Td (${t}) Tj 0 -30 Td /F1 12 Tf (Sample document generated for MTCGS demo data - not a real record.) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n';
  const off = [];
  objs.forEach((o, i) => {
    off.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const x = out.length;
  out +=
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return new Blob([out], { type: 'application/pdf' });
}
async function storeSampleFiles() {
  try {
    for (const [k, l] of REQS) {
      const id = 'sample-' + k;
      if (!(await FILES.get(id)))
        await FILES.put({
          id,
          name: `sample-${k}.pdf`,
          type: 'application/pdf',
          size: samplePdf(l).size,
          blob: samplePdf('SAMPLE: ' + l),
          uploadedAt: new Date().toISOString(),
          by: 'Sample data',
        });
    }
  } catch (e) {
    console.warn('Sample files not stored:', e.message);
  }
}
function generateSampleData() {
  const R = rng(20261118);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const between = (a, b) => a + Math.floor(R() * (b - a + 1));
  const MALE = [
    'Juan Miguel',
    'Paolo',
    'Gabriel',
    'Rafael',
    'Joshua',
    'Carlo',
    'Miguel',
    'Nathaniel',
    'Jerome',
    'Kenneth',
    'Mark Anthony',
    'John Lloyd',
    'Christian',
    'Adrian',
    'Vincent',
    'Bryan',
    'Lance',
    'Ethan',
    'Andrei',
    'Joaquin',
    'Daniel',
    'Renz',
    'Kyle',
    'Francis',
  ];
  const FEMALE = [
    'Angelica',
    'Maria Clara',
    'Princess',
    'Kristine',
    'Bea',
    'Andrea',
    'Nicole',
    'Samantha',
    'Erica',
    'Jasmine',
    'Patricia',
    'Kimberly',
    'Joanna',
    'Althea',
    'Sofia',
    'Rhea',
    'Camille',
    'Danica',
    'Hannah',
    'Mikaela',
    'Trisha',
    'Bianca',
    'Janine',
    'Alyssa',
  ];
  const LAST = [
    'Dela Cruz',
    'Santos',
    'Reyes',
    'Garcia',
    'Mendoza',
    'Torres',
    'Villanueva',
    'Ramos',
    'Castillo',
    'Bautista',
    'Aquino',
    'Navarro',
    'Salazar',
    'Domingo',
    'Gonzales',
    'Lopez',
    'Morales',
    'Pascual',
    'Rivera',
    'Manalo',
    'Soriano',
    'Mercado',
    'Valdez',
    'Francisco',
    'Cabrera',
    'Agustin',
    'De Leon',
    'Panganiban',
    'Lacson',
    'Ocampo',
    'Sison',
    'Tolentino',
    'Gatchalian',
    'Samonte',
    'Javier',
    'Del Rosario',
    'Esguerra',
    'Malabanan',
    'Dimaculangan',
    'Macaraeg',
  ];
  const TOWNS = ['Noveleta', 'Rosario', 'Kawit', 'Cavite City', 'General Trias', 'Tanza'];
  const BRGY = [
    'Poblacion',
    'San Antonio',
    'Santa Rosa',
    'Magdiwang',
    'San Juan',
    'Salinas',
    'Ligtong',
    'Wawa',
    'Bagbag',
    'Sapa',
  ];
  const JOBS = [
    'Teacher',
    'Nurse',
    'Seafarer',
    'Sales clerk',
    'Driver',
    'Engineer',
    'Call center agent',
    'Vendor',
    'Office staff',
    'OFW',
    'Farmer',
    'Fisherman',
    'Housewife',
    'Electrician',
    'Government employee',
  ];
  const REL = ['Mother', 'Mother', 'Mother', 'Father', 'Father', 'Grandmother', 'Aunt'];
  const today = localDate();
  const days = [];
  for (let d = new Date('2026-06-08T00:00'); ymd(d) <= today; d.setDate(d.getDate() + 1))
    if (d.getDay() !== 0) days.push(ymd(d));
  const dayIn = (lo, hi) =>
    days[
      Math.min(
        days.length - 1,
        between(Math.floor(lo * (days.length - 1)), Math.floor(hi * (days.length - 1))),
      )
    ];
  const sections = getSections()
    .slice()
    .sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name));
  const users = (DB.get('users') || []).filter(
    (u) => u.role !== 'parent' || u.email === 'parent@mtcgs.edu.ph',
  );
  let uid = users.reduce((m, u) => Math.max(m, u.id), 0) + 1;
  const students = [],
    payments = [],
    refunds = [],
    adjust = [];
  let seq = 0,
    pid = 0,
    orSeq = 1800;
  const guardians = [];
  const sibGroups = [];
  const scen = [
    'full',
    'partial',
    'unpaid',
    'vapproved',
    'vpending',
    'partial',
    'discount',
    'excess',
  ];
  sections.forEach((sec, si) => {
    const n = 5 + (si % 3 === 0 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      seq++;
      const female = R() < 0.5;
      const lvl = levelOf(sec.grade);
      let lname = pick(LAST),
        gRec = null,
        isSib = false;
      // about every 6th student is a younger/older sibling of someone already enrolled in a lower grade
      if (seq % 6 === 0 && guardians.length && students.length) {
        const older = students.filter(
          (s) => s.grade < sec.grade && !sibGroups.some((g) => g.includes(s.id)),
        )[between(0, Math.max(0, students.filter((s) => s.grade < sec.grade).length - 1))];
        if (older) {
          lname = older.lname;
          gRec = guardians.find((g) => g.id === older.guardianId);
          isSib = true;
          sibGroups.push([older.id, seq]);
        }
      }
      const fname = pick(female ? FEMALE : MALE);
      const lrn = `109001${String(26 - (Number(sec.grade) - 7)).padStart(2, '0')}${String(seq).padStart(4, '0')}`;
      if (!gRec) {
        const rel = pick(REL);
        const gf = pick(['Mother', 'Grandmother', 'Aunt'].includes(rel) ? FEMALE : MALE).split(
          ' ',
        )[0];
        gRec = {
          id: uid++,
          role: 'parent',
          fname: gf,
          lname: rel === 'Aunt' || rel === 'Grandmother' ? pick(LAST) : lname,
          username: guardianUsername(lname, lrn),
          email: '',
          relationship: rel,
          contact: '09' + String(between(100000000, 999999999)),
          branch: sec.branch,
          status: 'active',
          initials: '',
          createdAt: '2026-06-01T08:00:00.000Z',
          sample: true,
        };
        gRec.initials = (gRec.fname[0] + gRec.lname[0]).toUpperCase();
        guardians.push(gRec);
      }
      const sc = isSib ? (R() < 0.7 ? 'sibling' : 'partial') : scen[(k + si) % scen.length];
      const voucher =
        ['vapproved', 'vpending', 'excess'].includes(sc) || R() < 0.25
          ? lvl === 'SHS'
            ? 'SHS'
            : 'ESC'
          : '';
      const vStatus = !voucher
        ? 'none'
        : sc === 'vpending'
          ? 'pending'
          : sc === 'vapproved' || sc === 'excess'
            ? 'approved'
            : R() < 0.5
              ? 'approved'
              : 'pending';
      const discount =
        sc === 'sibling'
          ? 'sibling'
          : sc === 'discount'
            ? pick(['alumni', 'employee', 'honor'])
            : 'none';
      const age = Number(sec.grade) + 5 + between(0, 1);
      const dob = `${2026 - age}-${String(between(1, 12)).padStart(2, '0')}-${String(between(1, 28)).padStart(2, '0')}`;
      const town = pick(TOWNS);
      const s = {
        id: seq,
        lrn,
        fname,
        lname,
        grade: String(sec.grade),
        sectionId: sec.id,
        section: sec.name,
        strand:
          lvl === 'SHS'
            ? strandKey(sec.strand)
                .replace('TVL - ICT / Arts and Design', 'TVL')
                .replace('TVL - Home Economics', 'TVL')
            : 'JHS',
        branch: sec.branch,
        sy: SY_KEY,
        status: 'enrolled',
        fees: feesFor(sec.grade),
        voucher,
        voucherAmt: voucher ? VOUCHER_AMT[voucher] : 0,
        voucherStatus: vStatus,
        discount,
        guardianId: gRec.id,
        enrolledAt: '2026-06-0' + between(1, 5) + 'T09:00:00.000Z',
        enrolledBy: 'Jose Reyes',
        sample: true,
        ...(vStatus === 'approved'
          ? {
              voucherApprovedBy: 'Ana Cruz',
              voucherApprovedAt: dayIn(0.05, 0.5) + 'T10:00:00.000Z',
            }
          : {}),
        requirements: Object.fromEntries(
          REQS.map(([key]) => {
            const r = R();
            const st = r < 0.72 ? 'completed' : r < 0.86 ? 'submitted' : 'pending';
            return [
              key,
              st === 'pending'
                ? { status: 'pending' }
                : {
                    status: st,
                    file: {
                      id: 'sample-' + key,
                      name: `sample-${key}.pdf`,
                      type: 'application/pdf',
                      size: 900,
                      uploadedAt: '2026-06-03T09:00:00.000Z',
                      by: 'Jose Reyes',
                    },
                    updatedAt: '2026-06-03T09:00:00.000Z',
                    by: 'Jose Reyes',
                    ...(st === 'completed'
                      ? { completedBy: 'Jose Reyes', completedAt: '2026-06-04T09:00:00.000Z' }
                      : {}),
                  },
            ];
          }),
        ),
        enrollmentDetails: {
          gender: female ? 'Female' : 'Male',
          dob,
          age: String(age),
          birthplace: town + ', Cavite',
          religion: pick([
            'Roman Catholic',
            'Roman Catholic',
            'Roman Catholic',
            'Iglesia ni Cristo',
            'Born Again Christian',
          ]),
          siblings: String(between(0, 4)),
          transferee: R() < 0.1 ? 'yes' : 'no',
          schoolLastAttended: pick([
            'Noveleta Elementary School',
            'Rosario Central School',
            'Kawit National High School',
            'MTCGS',
          ]),
          vaccinated: R() < 0.8 ? 'yes' : 'no',
          guardianName: fullName(gRec),
          guardianRelationship: gRec.relationship,
          guardianOccupation: pick(JOBS),
          guardianIncome: '₱' + between(12, 60) + ',000',
          address: `Brgy. ${pick(BRGY)}, ${town}, Cavite`,
          contact: gRec.contact,
          motherName: pick(FEMALE).split(' ')[0] + ' ' + pick(LAST),
          motherOccupation: pick(JOBS),
          fatherName: pick(MALE).split(' ')[0] + ' ' + lname,
          fatherOccupation: pick(JOBS),
          verifiedBy: 'Jose Reyes',
          verifiedAt: 'Jun 3, 09:00 AM',
        },
      };
      students.push(s);
      // payments that make the scenario true
      const before = ledger(
        { ...s, voucherStatus: sc === 'excess' ? 'pending' : s.voucherStatus },
        [],
        [],
      );
      const target =
        sc === 'full' || sc === 'excess'
          ? before.net
          : sc === 'unpaid'
            ? 0
            : Math.round((before.net * (0.25 + R() * 0.5)) / 500) * 500;
      let left = target;
      const parts = left ? between(1, Math.min(4, Math.ceil(left / 5000))) : 0;
      for (let i = 0; i < parts; i++) {
        const amt =
          i === parts - 1
            ? left
            : Math.min(left, i === 0 ? 5000 : Math.round(left / (parts - i) / 500) * 500);
        if (amt <= 0) continue;
        left -= amt;
        const ch = R() < 0.5 ? 'cash' : R() < 0.6 ? 'gcash' : 'bank';
        const date = dayIn((i / parts) * 0.97, (i + 1) / parts);
        payments.push({
          id: ++pid,
          studentId: s.id,
          studentName: `${s.lname}, ${s.fname}`,
          amount: amt,
          channel: ch,
          type: i === 0 ? 'enrollment' : R() < 0.85 ? 'tuition' : 'misc',
          orNum: `2026-${String(++orSeq).padStart(5, '0')}`,
          date,
          ts: date + 'T09:30:00.000Z',
          notes: i === 0 ? 'Upon enrollment' : '',
          ref: ch === 'cash' ? '' : `${ch === 'gcash' ? 'GC' : 'BT'}-${between(100000, 999999)}`,
          status: 'verified',
          branch: s.branch,
          byId: 1,
          by: pick(['Maria Santos', 'Carla Mendoza']),
          firstEnrollment: i === 0,
        });
      }
      if (sc === 'partial' && R() < 0.35) {
        const date = dayIn(0.9, 1);
        payments.push({
          id: ++pid,
          studentId: s.id,
          studentName: `${s.lname}, ${s.fname}`,
          amount: 2000,
          channel: 'gcash',
          type: 'tuition',
          orNum: `2026-${String(++orSeq).padStart(5, '0')}`,
          date,
          ts: date + 'T15:00:00.000Z',
          notes: '',
          ref: 'GC-' + between(100000, 999999),
          status: 'pending',
          branch: s.branch,
          byId: 9,
          by: 'Carla Mendoza',
          firstEnrollment: !payments.some((p) => p.studentId === s.id),
        });
      }
      const mine = payments.filter((p) => p.studentId === s.id);
      const L = ledger(s, mine, []);
      if (sc === 'excess') {
        adjust.push({
          id: adjust.length + 1,
          studentId: s.id,
          studentName: `${s.lname}, ${s.fname}`,
          kind: 'Voucher approved',
          before: { net: before.net, balance: before.balance - target, excess: 0 },
          after: { net: L.net, balance: L.balance, excess: L.excess },
          note: `${voucher} voucher ${peso(VOUCHER_AMT[voucher])}`,
          by: 'Ana Cruz',
          at: s.voucherApprovedAt,
        });
        refunds.push({
          id: refunds.length + 1,
          studentId: s.id,
          studentName: `${s.lname}, ${s.fname}`,
          guardianId: gRec.id,
          amount: L.excess,
          status: 'eligible',
          reason: `${voucher} voucher approved after payment`,
          createdAt: s.voucherApprovedAt,
          createdBy: 'Ana Cruz',
          branch: s.branch,
          history: [],
        });
      } else if (vStatus === 'approved')
        adjust.push({
          id: adjust.length + 1,
          studentId: s.id,
          studentName: `${s.lname}, ${s.fname}`,
          kind: 'Voucher approved',
          before: { net: L.net + L.voucher, balance: L.balance + L.voucher, excess: 0 },
          after: { net: L.net, balance: L.balance, excess: L.excess },
          note: `${voucher} voucher`,
          by: 'Ana Cruz',
          at: s.voucherApprovedAt,
        });
      Object.assign(s, { balance: L.balance, excess: L.excess, netFee: L.net });
    }
  });
  // demo guardian: the parent@mtcgs.edu.ph account is the guardian of the first sibling pair
  const demo = users.find((u) => u.email === 'parent@mtcgs.edu.ph');
  if (demo && sibGroups.length) {
    const kid = students.find((s) => s.id === sibGroups[0][0]);
    const sib = students.find((s) => s.id === sibGroups[0][1]);
    const g = guardians.find((x) => x.id === kid.guardianId);
    Object.assign(demo, {
      fname: g.fname,
      lname: g.lname,
      username: g.username,
      relationship: g.relationship,
      contact: g.contact,
      branch: kid.branch,
      initials: g.initials,
      studentId: undefined,
    });
    [kid, sib].forEach((x) => {
      x.guardianId = demo.id;
      x.enrollmentDetails.guardianName = fullName(demo);
    });
    guardians.splice(guardians.indexOf(g), 1);
  }
  DB.set('users', users.concat(guardians));
  DB.set('students', students);
  DB.set('payments', payments);
  DB.set('refunds', refunds);
  DB.set('fee_adjustments', adjust);
  DB.set('removed_students', []);
  DB.set('cash_reports', []);
  DB.set('lrn_seq', seq);
  // the three demo log lines from the original seed describe records that no longer exist; drop them before the log is sealed
  {
    const a = DB.get('audit') || [];
    if (!a.some((e) => e.hash))
      DB.set(
        'audit',
        a.filter(
          (e) =>
            !(
              e.id <= 3 &&
              !e.at &&
              /^May 2\d,/.test(e.ts || '') &&
              /2025-05|Kevin/.test(e.detail || '')
            ),
        ),
      );
  }
  DB.set(
    'notifications',
    (DB.get('notifications') || []).filter((n) => n.forRole),
  );
  DB.set('dataVer', DATA_VER);
  return {
    students: students.length,
    guardians: guardians.length + (demo ? 1 : 0),
    payments: payments.length,
    siblings: sibGroups.length,
  };
}
// runs once per browser after an upgrade
function upgradeData() {
  // repair: older versions gave several demo accounts the same id; ids must be unique for updates and links
  {
    const list = DB.get('users') || [];
    const seen = new Set();
    let max = list.reduce((m, u) => Math.max(m, u.id || 0), 0),
      fixed = 0;
    list.forEach((u) => {
      if (seen.has(u.id)) {
        u.id = ++max;
        fixed++;
      }
      seen.add(u.id);
    });
    if (fixed) {
      DB.set('users', list);
      DB.set('dataVer', 0);
    }
  }
  // only the report card, good moral certificate and PSA are tracked now; drop entries for documents no longer required
  {
    const keep = new Set(REQS.map(([k]) => k));
    const st = getStudents();
    let ch = false;
    st.forEach((x) => {
      if (!x.requirements) return;
      Object.keys(x.requirements).forEach((k) => {
        if (!keep.has(k)) {
          delete x.requirements[k];
          ch = true;
        }
      });
    });
    if (ch) DB.set('students', st);
  }
  const users = DB.get('users') || [];
  // old single-child parent link → guardian link on the student
  users
    .filter((u) => u.role === 'parent' && u.studentId)
    .forEach((u) => {
      const s = getStudents().find((x) => x.id === u.studentId);
      if (s && !s.guardianId) DB.update('students', s.id, { guardianId: u.id });
    });
  if (DB.get('dataVer') !== DATA_VER) {
    const r = generateSampleData();
    sealAudit();
    auditLog(
      'Sample data loaded',
      'students',
      0,
      `${r.students} students, ${r.guardians} guardian accounts, ${r.payments} payments, ${r.siblings} sibling links`,
    );
  } else sealAudit();
  // voucher states from older versions
  const st = getStudents();
  let ch = false;
  st.forEach((s) => {
    if (s.voucherStatus === 'verified') {
      s.voucherStatus = 'approved';
      ch = true;
    }
    if (s.voucher && !s.voucherStatus) {
      s.voucherStatus = 'pending';
      ch = true;
    }
    if (!s.fees) {
      s.fees = feesFor(s.grade);
      ch = true;
    }
  });
  if (ch) DB.set('students', st);
  // the school's own file double-books some teachers and leaves a few periods empty; fix those once
  if (DB.get('tt_repair') !== 1) {
    try {
      resolveScheduleIssues();
    } catch (e) {
      console.error(e);
    }
    DB.set('tt_repair', 1);
  }
  storeSampleFiles();
}
