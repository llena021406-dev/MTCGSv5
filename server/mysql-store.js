// MySQL storage for the whole portal (schema mtcgs, browse it in MySQL Workbench):
//   gcash_payments - GCash QR payments (track / get / update, same as store.js)
//   app_data       - every portal record, one row per key, as JSON text
//   app_files      - uploaded photos and PDFs
// The database and table are created on first start if they are missing.

import mysql from 'mysql2/promise';

import { createErdStore, ERD_DDL } from './erd-store.js';

const ERD_MARK = '__erd:';
const SAFE_NAME = /^[A-Za-z0-9_]+$/;

const CREATE_TABLE = `
  CREATE TABLE IF NOT EXISTS gcash_payments (
    intent_id   VARCHAR(64)   NOT NULL PRIMARY KEY,
    reference   VARCHAR(120)  NULL,
    student_id  VARCHAR(64)   NULL,
    amount      DECIMAL(12,2) NULL,
    state       VARCHAR(16)   NOT NULL DEFAULT 'pending',
    payment_id  VARCHAR(64)   NULL,
    reason      VARCHAR(255)  NULL,
    expires_at  BIGINT        NULL,
    created_at  BIGINT        NOT NULL,
    updated_at  BIGINT        NOT NULL,
    KEY idx_gcash_payments_student (student_id),
    KEY idx_gcash_payments_state (state)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// A confirmed payment never moves back, so state / payment_id / reason are only written while not yet paid.
const CREATE_DATA = `
  CREATE TABLE IF NOT EXISTS app_data (
    k          VARCHAR(150) NOT NULL PRIMARY KEY,
    v          LONGTEXT     NOT NULL,
    updated_at BIGINT       NOT NULL,
    KEY idx_app_data_updated (updated_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

const CREATE_FILES = `
  CREATE TABLE IF NOT EXISTS app_files (
    id         VARCHAR(100) NOT NULL PRIMARY KEY,
    meta       TEXT         NOT NULL,
    data       LONGBLOB     NOT NULL,
    created_at BIGINT       NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// Signed-in browsers. Only a hash of each cookie is kept, so a copy of this table cannot be used to sign in.
const CREATE_SESSIONS = `
  CREATE TABLE IF NOT EXISTS app_sessions (
    token_hash CHAR(64) NOT NULL PRIMARY KEY,
    user_id    INT      NOT NULL,
    expires_at BIGINT   NOT NULL,
    KEY idx_app_sessions_expires (expires_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

const UPSERT = `
  INSERT INTO gcash_payments
    (intent_id, reference, student_id, amount, state, payment_id, reason, expires_at, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON DUPLICATE KEY UPDATE
    reference  = COALESCE(VALUES(reference), reference),
    student_id = COALESCE(VALUES(student_id), student_id),
    amount     = COALESCE(VALUES(amount), amount),
    expires_at = COALESCE(VALUES(expires_at), expires_at),
    state      = IF(state = 'paid', state, VALUES(state)),
    payment_id = IF(state = 'paid', payment_id, COALESCE(VALUES(payment_id), payment_id)),
    reason     = IF(state = 'paid', reason, VALUES(reason)),
    updated_at = VALUES(updated_at)`;

export async function createMysqlStore({ host, port, user, password, name }) {
  if (!SAFE_NAME.test(name)) {
    throw new Error('DB_NAME may only contain letters, numbers and underscores.');
  }

  try {
    const setup = await mysql.createConnection({ host, port, user, password });
    await setup.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4`);
    await setup.end();
  } catch (error) {
    throw new Error(`Cannot reach MySQL at ${host}:${port} as ${user} (${error.code || error.message}). Is the MySQL service running, and are DB_USER / DB_PASSWORD in .env right?`);
  }

  const pool = mysql.createPool({ host, port, user, password, database: name, connectionLimit: 5 });
  await pool.query(CREATE_TABLE);
  await pool.query(CREATE_DATA);
  await pool.query(CREATE_FILES);
  await pool.query(CREATE_SESSIONS);

  for (const ddl of ERD_DDL) {
    await pool.query(`${ddl} ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  }

  const erd = createErdStore(pool);

  function fromRow(row) {
    if (!row) {
      return null;
    }

    return {
      intentId: row.intent_id,
      reference: row.reference,
      studentId: row.student_id,
      amount: row.amount === null ? null : Number(row.amount),
      state: row.state,
      paymentId: row.payment_id,
      reason: row.reason,
      expiresAt: row.expires_at === null ? null : Number(row.expires_at),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  async function get(intentId) {
    const [rows] = await pool.query('SELECT * FROM gcash_payments WHERE intent_id = ?', [intentId]);

    return fromRow(rows[0]);
  }

  async function save(record) {
    await pool.query(UPSERT, [
      record.intentId,
      record.reference ?? null,
      record.studentId === undefined || record.studentId === null ? null : String(record.studentId),
      record.amount ?? null,
      record.state ?? 'pending',
      record.paymentId ?? null,
      record.reason ?? null,
      record.expiresAt ?? null,
      record.createdAt,
      record.updatedAt,
    ]);

    return get(record.intentId);
  }

  async function track(intentId, record) {
    const now = Date.now();

    return save({ intentId, ...record, createdAt: now, updatedAt: now });
  }

  async function update(intentId, patch) {
    const current = (await get(intentId)) ?? { intentId, createdAt: Date.now() };

    if (current.state === 'paid') {
      return current;
    }

    return save({ ...current, ...patch, updatedAt: Date.now() });
  }

  // Records changed at or after `since` (ms). `>=` so two writes in the same millisecond are never missed.
  // Lists kept in the ERD tables leave a marker row in app_data; the list itself is rebuilt from its tables.
  async function changedSince(since) {
    const [rows] = await pool.query('SELECT k, v, updated_at FROM app_data WHERE updated_at >= ?', [since]);

    return Promise.all(rows.map(async (row) => {
      const at = Number(row.updated_at);

      if (!row.k.startsWith(ERD_MARK)) {
        return { key: row.k, value: row.v, at };
      }

      const key = row.k.slice(ERD_MARK.length);

      return { key, value: JSON.stringify(await erd.load(key)), at };
    }));
  }

  // One record, parsed (null if missing). Used by the server's own sign-in and registration.
  async function readValue(key) {
    if (erd.has(key)) {
      const [rows] = await pool.query('SELECT 1 FROM app_data WHERE k = ?', [ERD_MARK + key]);
      return rows.length ? erd.load(key) : null;
    }

    const [rows] = await pool.query('SELECT v FROM app_data WHERE k = ?', [key]);
    return rows.length ? JSON.parse(rows[0].v) : null;
  }

  async function createSession(tokenHash, userId, expiresAt) {
    await pool.query('DELETE FROM app_sessions WHERE expires_at < ?', [Date.now()]);
    await pool.query('INSERT INTO app_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [tokenHash, userId, expiresAt]);
  }

  // shortcut: a session lasts until logout or 12 hours, even if the account is disabled meanwhile; check the user here if that matters.
  async function getSession(tokenHash) {
    const [rows] = await pool.query('SELECT user_id FROM app_sessions WHERE token_hash = ? AND expires_at > ?', [tokenHash, Date.now()]);
    return rows.length ? { userId: rows[0].user_id } : null;
  }

  async function deleteSession(tokenHash) {
    await pool.query('DELETE FROM app_sessions WHERE token_hash = ?', [tokenHash]);
  }

  async function setValue(key, value) {
    if (erd.has(key)) {
      await erd.save(key, JSON.parse(value));
      await writeData(ERD_MARK + key, '');
      return;
    }

    await writeData(key, value);

    if (key === 'timetables') {
      await erd.projectTimetables(JSON.parse(value));
    }
  }

  async function writeData(key, value) {
    await pool.query(
      'INSERT INTO app_data (k, v, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_at = VALUES(updated_at)',
      [key, value, Date.now()],
    );
  }

  async function putFile(id, meta, data) {
    await pool.query('REPLACE INTO app_files (id, meta, data, created_at) VALUES (?, ?, ?, ?)', [id, meta, data, Date.now()]);
  }

  async function getFile(id) {
    const [rows] = await pool.query('SELECT meta, data FROM app_files WHERE id = ?', [id]);

    return rows[0] ?? null;
  }

  async function deleteFile(id) {
    await pool.query('DELETE FROM app_files WHERE id = ?', [id]);
  }

  return { track, get, update, changedSince, readValue, setValue, putFile, getFile, deleteFile, createSession, getSession, deleteSession };
}
