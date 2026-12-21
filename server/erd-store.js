// Stores the portal's main records in the normalized tables of the school ERD
// (users/roles, students/enrollments/requirements, sections, teachers, payments, audit_logs, ...).
// The browser still saves whole lists (e.g. "students"); this file splits each list into rows and rebuilds it on read.
//
// How a record round-trips without losing anything:
//   - fields the ERD has a column for (and whose type matches) live in that column;
//   - every other field lives in the row's `extra` JSON, so the portal's own fields are never dropped;
//   - lookups (roles, school years, grade levels, strands, subjects, payment methods) are filled in as
//     projections: the original field stays in `extra` and the row also points at the lookup row.

const SAFE_INT = (v) => Number.isSafeInteger(v);
const OK = { s: (v) => typeof v === 'string', n: (v) => typeof v === 'number' && Number.isFinite(v) };

function pack(obj, map) {
  const cols = {};
  const rest = { ...obj };

  for (const [col, [field, type]] of Object.entries(map)) {
    if (OK[type](obj[field])) {
      cols[col] = obj[field];
      delete rest[field];
    }
  }

  return { cols, rest };
}

function unpack(row, map) {
  const out = {};

  for (const [col, [field]] of Object.entries(map)) {
    if (row[col] !== null && row[col] !== undefined) {
      out[field] = row[col];
    }
  }

  return out;
}

const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

export const ERD_DDL = [
  `CREATE TABLE IF NOT EXISTS roles (
    role_id INT AUTO_INCREMENT PRIMARY KEY, role_name VARCHAR(60) NOT NULL UNIQUE, description VARCHAR(255) NULL)`,
  `CREATE TABLE IF NOT EXISTS school_years (
    school_year_id INT AUTO_INCREMENT PRIMARY KEY, school_year VARCHAR(20) NOT NULL UNIQUE, is_active TINYINT(1) NOT NULL DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS grade_levels (
    grade_level_id INT AUTO_INCREMENT PRIMARY KEY, grade_level VARCHAR(30) NOT NULL UNIQUE, description VARCHAR(255) NULL)`,
  `CREATE TABLE IF NOT EXISTS strands (
    strand_id INT AUTO_INCREMENT PRIMARY KEY, strand_name VARCHAR(80) NOT NULL UNIQUE, description VARCHAR(255) NULL)`,
  `CREATE TABLE IF NOT EXISTS subjects (
    subject_id INT AUTO_INCREMENT PRIMARY KEY, subject_code VARCHAR(30) NULL, subject_name VARCHAR(100) NOT NULL UNIQUE,
    description VARCHAR(255) NULL, units DECIMAL(4,1) NULL, is_active TINYINT(1) NOT NULL DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS rooms (
    room_id INT AUTO_INCREMENT PRIMARY KEY, room_code VARCHAR(30) NULL, room_name VARCHAR(80) NULL, capacity INT NULL,
    type VARCHAR(30) NULL, is_active TINYINT(1) NOT NULL DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS payment_methods (
    payment_method_id INT AUTO_INCREMENT PRIMARY KEY, method VARCHAR(40) NOT NULL UNIQUE)`,
  `CREATE TABLE IF NOT EXISTS users (
    user_id INT PRIMARY KEY, username VARCHAR(190) NULL, password VARCHAR(255) NULL, first_name VARCHAR(100) NULL,
    last_name VARCHAR(100) NULL, contact_number VARCHAR(40) NULL, status VARCHAR(20) NULL, role_id INT NULL,
    extra LONGTEXT NOT NULL, seq INT NOT NULL,
    KEY idx_users_username (username), CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles (role_id))`,
  `CREATE TABLE IF NOT EXISTS students (
    student_id INT PRIMARY KEY, student_no VARCHAR(30) NULL, first_name VARCHAR(100) NULL, middle_name VARCHAR(100) NULL,
    last_name VARCHAR(100) NULL, date_of_birth VARCHAR(30) NULL, gender VARCHAR(20) NULL, address VARCHAR(255) NULL,
    contact_number VARCHAR(40) NULL, email VARCHAR(190) NULL, guardian_name VARCHAR(150) NULL, guardian_contact VARCHAR(40) NULL,
    date_created VARCHAR(40) NULL, extra LONGTEXT NOT NULL, seq INT NOT NULL, KEY idx_students_no (student_no))`,
  `CREATE TABLE IF NOT EXISTS enrollments (
    enrollment_id INT PRIMARY KEY, student_id INT NOT NULL UNIQUE, school_year_id INT NULL, grade_level_id INT NULL,
    strand_id INT NULL, enrollment_date VARCHAR(30) NULL, status VARCHAR(30) NULL, date_updated BIGINT NOT NULL,
    CONSTRAINT fk_enr_student FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE,
    CONSTRAINT fk_enr_sy FOREIGN KEY (school_year_id) REFERENCES school_years (school_year_id),
    CONSTRAINT fk_enr_grade FOREIGN KEY (grade_level_id) REFERENCES grade_levels (grade_level_id),
    CONSTRAINT fk_enr_strand FOREIGN KEY (strand_id) REFERENCES strands (strand_id))`,
  `CREATE TABLE IF NOT EXISTS enrollment_requirements (
    req_id INT AUTO_INCREMENT PRIMARY KEY, enrollment_id INT NOT NULL, document_name VARCHAR(100) NOT NULL,
    submitted VARCHAR(3) NOT NULL, submission_date VARCHAR(30) NULL, remarks VARCHAR(255) NULL, detail LONGTEXT NOT NULL,
    KEY idx_req_enrollment (enrollment_id),
    CONSTRAINT fk_req_enr FOREIGN KEY (enrollment_id) REFERENCES enrollments (enrollment_id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS sections (
    section_id INT PRIMARY KEY, grade_level_id INT NULL, strand_id INT NULL, school_year_id INT NULL, section_name VARCHAR(100) NULL,
    max_capacity INT NULL, adviser_id VARCHAR(64) NULL, extra LONGTEXT NOT NULL, seq INT NOT NULL,
    CONSTRAINT fk_sec_grade FOREIGN KEY (grade_level_id) REFERENCES grade_levels (grade_level_id),
    CONSTRAINT fk_sec_strand FOREIGN KEY (strand_id) REFERENCES strands (strand_id),
    CONSTRAINT fk_sec_sy FOREIGN KEY (school_year_id) REFERENCES school_years (school_year_id))`,
  `CREATE TABLE IF NOT EXISTS student_sections (
    student_section_id INT AUTO_INCREMENT PRIMARY KEY, enrollment_id INT NOT NULL UNIQUE, section_id INT NOT NULL, enrolled_at BIGINT NOT NULL,
    KEY idx_ss_section (section_id),
    CONSTRAINT fk_ss_enr FOREIGN KEY (enrollment_id) REFERENCES enrollments (enrollment_id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS teachers (
    teacher_id VARCHAR(64) PRIMARY KEY, employee_no VARCHAR(30) NULL, first_name VARCHAR(150) NULL, middle_name VARCHAR(100) NULL,
    last_name VARCHAR(100) NULL, email VARCHAR(190) NULL, contact_number VARCHAR(40) NULL, qualification VARCHAR(190) NULL,
    status VARCHAR(20) NULL, extra LONGTEXT NOT NULL, seq INT NOT NULL)`,
  // One row per batch ("morning"/"afternoon", in start_time) and period number (in end_time); day_of_week is Mon-Fri for all.
  `CREATE TABLE IF NOT EXISTS teacher_availability (
    availability_id INT AUTO_INCREMENT PRIMARY KEY, teacher_id VARCHAR(64) NOT NULL, day_of_week VARCHAR(10) NOT NULL DEFAULT 'Mon-Fri',
    start_time VARCHAR(20) NOT NULL, end_time VARCHAR(20) NOT NULL, is_available VARCHAR(3) NOT NULL,
    CONSTRAINT fk_av_teacher FOREIGN KEY (teacher_id) REFERENCES teachers (teacher_id) ON DELETE CASCADE)`,
  // Derived from the portal's timetables every time they are saved (the timetable grid itself stays in app_data).
  `CREATE TABLE IF NOT EXISTS class_schedules (
    schedule_id INT AUTO_INCREMENT PRIMARY KEY, section_id INT NOT NULL, subject_id INT NULL, teacher_id VARCHAR(64) NULL,
    day_of_week VARCHAR(10) NOT NULL, start_time VARCHAR(5) NOT NULL, end_time VARCHAR(5) NOT NULL, room_id INT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1, KEY idx_cs_section (section_id), KEY idx_cs_teacher (teacher_id),
    CONSTRAINT fk_cs_subject FOREIGN KEY (subject_id) REFERENCES subjects (subject_id),
    CONSTRAINT fk_cs_room FOREIGN KEY (room_id) REFERENCES rooms (room_id))`,
  `CREATE TABLE IF NOT EXISTS payments (
    payment_id INT PRIMARY KEY, enrollment_id INT NULL, payment_method_id INT NULL, payment_date VARCHAR(30) NULL, amount DOUBLE NULL,
    reference_no VARCHAR(60) NULL, remarks VARCHAR(255) NULL, recorded_by INT NULL, extra LONGTEXT NOT NULL, seq INT NOT NULL,
    KEY idx_pay_enrollment (enrollment_id),
    CONSTRAINT fk_pay_method FOREIGN KEY (payment_method_id) REFERENCES payment_methods (payment_method_id))`,
  `CREATE TABLE IF NOT EXISTS fees (
    fee_id INT AUTO_INCREMENT PRIMARY KEY, grade_level_id INT NULL, strand_id INT NULL, school_year_id INT NULL,
    fee_description VARCHAR(190) NULL, amount DECIMAL(12,2) NULL, is_active TINYINT(1) NOT NULL DEFAULT 1,
    CONSTRAINT fk_fee_grade FOREIGN KEY (grade_level_id) REFERENCES grade_levels (grade_level_id),
    CONSTRAINT fk_fee_strand FOREIGN KEY (strand_id) REFERENCES strands (strand_id),
    CONSTRAINT fk_fee_sy FOREIGN KEY (school_year_id) REFERENCES school_years (school_year_id))`,
  `CREATE TABLE IF NOT EXISTS payment_details (
    payment_detail_id INT AUTO_INCREMENT PRIMARY KEY, payment_id INT NOT NULL, fee_id INT NULL, amount_due DECIMAL(12,2) NULL,
    amount_paid DECIMAL(12,2) NULL, balance DECIMAL(12,2) NULL, KEY idx_pd_payment (payment_id),
    CONSTRAINT fk_pd_fee FOREIGN KEY (fee_id) REFERENCES fees (fee_id))`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    log_id INT PRIMARY KEY, user_id INT NULL, action VARCHAR(190) NULL, table_name VARCHAR(60) NULL, record_id VARCHAR(64) NULL,
    description TEXT NULL, created_at VARCHAR(40) NULL, extra LONGTEXT NOT NULL, seq INT NOT NULL, KEY idx_audit_user (user_id))`,
  `CREATE TABLE IF NOT EXISTS ai_scheduling_logs (
    ai_log_id INT AUTO_INCREMENT PRIMARY KEY, generated_at BIGINT NULL, generated_by INT NULL, parameters LONGTEXT NULL, notes VARCHAR(255) NULL)`,
  `CREATE TABLE IF NOT EXISTS ai_scheduling_results (
    ai_result_id INT AUTO_INCREMENT PRIMARY KEY, ai_log_id INT NOT NULL, schedule_id INT NULL, confidence_score DECIMAL(5,2) NULL,
    status VARCHAR(20) NULL, remarks VARCHAR(255) NULL,
    CONSTRAINT fk_air_log FOREIGN KEY (ai_log_id) REFERENCES ai_scheduling_logs (ai_log_id) ON DELETE CASCADE)`,
];

export function createErdStore(pool) {
  const dimCache = new Map();
  const saved = new Map();   // key -> Map(pk -> JSON of the record as last saved), so only changed records are written

  async function dim(conn, table, idCol, nameCol, value) {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const name = String(value).slice(0, 100);
    const cacheKey = `${table}:${name}`;

    if (!dimCache.has(cacheKey)) {
      await conn.query(`INSERT IGNORE INTO ${table} (${nameCol}) VALUES (?)`, [name]);
      const [rows] = await conn.query(`SELECT ${idCol} AS id FROM ${table} WHERE ${nameCol} = ?`, [name]);
      dimCache.set(cacheKey, rows[0].id);
    }

    return dimCache.get(cacheKey);
  }

  const roleId = (c, o) => dim(c, 'roles', 'role_id', 'role_name', o.role);
  const syId = (c, o) => dim(c, 'school_years', 'school_year_id', 'school_year', o.sy);
  const gradeId = (c, o) => dim(c, 'grade_levels', 'grade_level_id', 'grade_level', o.grade);
  const strandId = (c, o) => dim(c, 'strands', 'strand_id', 'strand_name', o.strand);

  // Each entity: table, primary key (type s = text, n = number), column map, and optional hooks:
  //   split(o)  takes fields out of the record that belong in child tables
  //   proj(c,o) extra lookup columns (the original field stays in `extra`)
  //   write(c, o, parts, pk)  writes child rows;  attach(rows)  puts child rows back on rebuilt records
  const ENTITIES = {
    users: {
      table: 'users', pk: 'user_id', pkType: 'n',
      map: { username: ['email', 's'], password: ['pwHash', 's'], first_name: ['fname', 's'], last_name: ['lname', 's'], contact_number: ['contact', 's'], status: ['status', 's'] },
      proj: async (c, o) => ({ role_id: await roleId(c, o) }),
    },

    students: {
      table: 'students', pk: 'student_id', pkType: 'n',
      map: {
        student_no: ['lrn', 's'], first_name: ['fname', 's'], middle_name: ['mname', 's'], last_name: ['lname', 's'], date_of_birth: ['dob', 's'],
        gender: ['gender', 's'], address: ['address', 's'], contact_number: ['contact', 's'], email: ['email', 's'],
        guardian_name: ['guardianName', 's'], guardian_contact: ['guardianContact', 's'], date_created: ['createdAt', 's'],
      },
      split(o) {
        const rest = { ...o };
        const parts = {};

        if (typeof o.status === 'string') { parts.status = o.status; delete rest.status; }
        if (SAFE_INT(o.sectionId)) { parts.sectionId = o.sectionId; delete rest.sectionId; }
        if (o.requirements && typeof o.requirements === 'object' && !Array.isArray(o.requirements)) { parts.requirements = o.requirements; delete rest.requirements; }

        return { rest, parts };
      },
      async write(c, o, parts, pk) {
        await c.query(
          `INSERT INTO enrollments (enrollment_id, student_id, school_year_id, grade_level_id, strand_id, status, date_updated) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE school_year_id = VALUES(school_year_id), grade_level_id = VALUES(grade_level_id), strand_id = VALUES(strand_id),
             status = VALUES(status), date_updated = VALUES(date_updated)`,
          [pk, pk, await syId(c, o), await gradeId(c, o), await strandId(c, o), parts.status ?? null, Date.now()],
        );
        await c.query('DELETE FROM enrollment_requirements WHERE enrollment_id = ?', [pk]);

        for (const [name, detail] of Object.entries(parts.requirements ?? {})) {
          const done = ['submitted', 'completed'].includes(detail?.status);

          await c.query(
            'INSERT INTO enrollment_requirements (enrollment_id, document_name, submitted, submission_date, remarks, detail) VALUES (?, ?, ?, ?, ?, ?)',
            [pk, name.slice(0, 100), done ? 'Yes' : 'No', typeof detail?.updatedAt === 'string' ? detail.updatedAt.slice(0, 10) : null, null, JSON.stringify(detail ?? null)],
          );
        }

        await c.query('DELETE FROM student_sections WHERE enrollment_id = ?', [pk]);

        if (parts.sectionId !== undefined) {
          await c.query('INSERT INTO student_sections (enrollment_id, section_id, enrolled_at) VALUES (?, ?, ?)', [pk, parts.sectionId, Date.now()]);
        }
      },
      async attach(c, objs) {
        if (!objs.length) return;
        const [enr] = await c.query('SELECT student_id, status FROM enrollments');
        const [reqs] = await c.query('SELECT enrollment_id, document_name, detail FROM enrollment_requirements ORDER BY req_id');
        const [ss] = await c.query('SELECT enrollment_id, section_id FROM student_sections');
        const byId = new Map(objs.map((o) => [o.id, o]));

        for (const r of enr) { if (r.status !== null && byId.has(r.student_id)) byId.get(r.student_id).status = r.status; }
        for (const r of ss) { if (byId.has(r.enrollment_id)) byId.get(r.enrollment_id).sectionId = r.section_id; }
        for (const r of reqs) {
          const o = byId.get(r.enrollment_id);

          if (o) { (o.requirements ??= {})[r.document_name] = JSON.parse(r.detail); }
        }
      },
    },

    teachers: {
      table: 'teachers', pk: 'teacher_id', pkType: 's',
      map: { first_name: ['name', 's'], email: ['email', 's'], qualification: ['spec', 's'], status: ['status', 's'] },
      split(o) {
        const rest = { ...o };
        const a = o.avail;
        const valid = a && typeof a === 'object' && Object.values(a).every((v) => Array.isArray(v) && v.every((b) => typeof b === 'boolean'));

        if (valid) { delete rest.avail; }

        return { rest, parts: valid ? { avail: a } : {} };
      },
      async write(c, o, parts, pk) {
        await c.query('DELETE FROM teacher_availability WHERE teacher_id = ?', [pk]);

        for (const [batch, list] of Object.entries(parts.avail ?? {})) {
          for (let i = 0; i < list.length; i++) {
            await c.query('INSERT INTO teacher_availability (teacher_id, start_time, end_time, is_available) VALUES (?, ?, ?, ?)', [pk, batch, String(i), list[i] ? 'Yes' : 'No']);
          }
        }
      },
      async attach(c, objs) {
        const [rows] = await c.query('SELECT teacher_id, start_time, end_time, is_available FROM teacher_availability ORDER BY availability_id');
        const byId = new Map(objs.map((o) => [o.id, o]));

        for (const r of rows) {
          const o = byId.get(r.teacher_id);

          if (o) { ((o.avail ??= {})[r.start_time] ??= [])[Number(r.end_time)] = r.is_available === 'Yes'; }
        }
      },
    },

    sections: {
      table: 'sections', pk: 'section_id', pkType: 'n',
      map: { section_name: ['name', 's'], max_capacity: ['capacity', 'n'], adviser_id: ['adviser', 's'] },
      proj: async (c, o) => ({ grade_level_id: await gradeId(c, o), strand_id: await strandId(c, o), school_year_id: await syId(c, o) }),
    },

    payments: {
      table: 'payments', pk: 'payment_id', pkType: 'n',
      map: { enrollment_id: ['studentId', 'n'], payment_date: ['date', 's'], amount: ['amount', 'n'], reference_no: ['orNum', 's'], remarks: ['notes', 's'], recorded_by: ['byId', 'n'] },
      proj: async (c, o) => ({ payment_method_id: await dim(c, 'payment_methods', 'payment_method_id', 'method', o.channel) }),
    },

    audit: {
      table: 'audit_logs', pk: 'log_id', pkType: 'n',
      map: { user_id: ['userId', 'n'], action: ['action', 's'], table_name: ['table', 's'], description: ['detail', 's'], created_at: ['at', 's'] },
      proj: async (c, o) => ({ record_id: o.recordId === undefined || o.recordId === null ? null : String(o.recordId).slice(0, 64) }),
    },
  };

  const keys = Object.keys(ENTITIES);

  async function load(key) {
    const e = ENTITIES[key];
    const [rows] = await pool.query(`SELECT * FROM ${e.table} ORDER BY seq`);
    const objs = rows.map((row) => ({ ...JSON.parse(row.extra), ...unpack(row, e.map) }));

    await e.attach?.(pool, objs);

    return objs;
  }

  async function save(key, list) {
    const e = ENTITIES[key];

    if (!Array.isArray(list) || !list.every((o) => o && typeof o === 'object' && OK[e.pkType](o.id) && (e.pkType === 's' || SAFE_INT(o.id)))) {
      throw new Error(`"${key}" must be a list of records with ${e.pkType === 's' ? 'text' : 'whole-number'} ids.`);
    }

    if (!saved.has(key)) {
      saved.set(key, new Map((await load(key)).map((o) => [o.id, JSON.stringify(o)])));
    }

    const before = saved.get(key);
    const after = new Map();
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      for (const [seq, o] of list.entries()) {
        const json = JSON.stringify(o);

        after.set(o.id, json);

        const { rest, parts } = e.split ? e.split(o) : { rest: o, parts: {} };
        const { cols, rest: extra } = pack(rest, e.map);
        const blank = Object.fromEntries(Object.keys(e.map).map((col) => [col, null]));   // a field that vanished must clear its column
        const row = { [e.pk]: o.id, ...blank, ...cols, ...(await e.proj?.(conn, o)), extra: JSON.stringify(extra), seq };

        // seq changes whenever a record moves in the list, so compare position too
        const unchanged = before.get(o.id) === json && saved.get(`${key}#seq`)?.get(o.id) === seq;

        if (unchanged) continue;

        const names = Object.keys(row);
        const updates = names.filter((n) => n !== e.pk).map((n) => `${n} = VALUES(${n})`).join(', ');

        await conn.query(`INSERT INTO ${e.table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')}) ON DUPLICATE KEY UPDATE ${updates}`, names.map((n) => row[n]));
        await e.write?.(conn, o, parts, o.id);
      }

      const gone = [...before.keys()].filter((id) => !after.has(id));

      if (gone.length) {
        await conn.query(`DELETE FROM ${e.table} WHERE ${e.pk} IN (?)`, [gone]);
      }

      await conn.commit();
    } catch (error) {
      await conn.rollback();
      saved.delete(key);
      saved.delete(`${key}#seq`);   // unknown state: re-read from MySQL on the next save
      throw error;
    } finally {
      conn.release();
    }

    saved.set(key, after);
    saved.set(`${key}#seq`, new Map(list.map((o, i) => [o.id, i])));
  }

  // class_schedules mirrors the portal's timetables (one row per section, day and period).
  async function projectTimetables(list) {
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();
      await conn.query('DELETE FROM class_schedules');

      for (const tt of Array.isArray(list) ? list : []) {
        if (!SAFE_INT(tt?.sectionId)) continue;

        for (const row of tt.rows ?? []) {
          if (row?.k !== 'sub') continue;

          for (const [d, cell] of (row.c ?? []).entries()) {
            if (!cell?.sub || d >= DAYS.length) continue;

            const subject = await dim(conn, 'subjects', 'subject_id', 'subject_name', cell.sub);

            await conn.query(
              'INSERT INTO class_schedules (section_id, subject_id, teacher_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)',
              [tt.sectionId, subject, typeof cell.t === 'string' ? cell.t.slice(0, 64) : null, DAYS[d], hhmm(row.s), hhmm(row.e)],
            );
          }
        }
      }

      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  return { keys, has: (key) => keys.includes(key), load, save, projectTimetables };
}
