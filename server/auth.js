// Sign-in on the server: checks the password, then gives the browser a session cookie.
// Every portal data route asks requireUser() first, so the records are never sent to someone who has not signed in.

import { createHash, pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

import { HttpError } from './errors.js';
import { readJson } from './http-utils.js';

const derive = promisify(pbkdf2);
const COOKIE = 'mtcgs_sid';
const SESSION_MS = 12 * 60 * 60 * 1000;
const ITERATIONS = 100000;            // same as js/security.js, so hashes made in the browser still match
const LOCK_AFTER = 5;
const LOCK_MS = 5 * 60 * 1000;
const MAX_PENDING = 200;              // registration is public: cap how many requests can wait
const STAFF_ROLES = new Set(['finance', 'registrar', 'branch', 'teacher']);
const NAME_OK = (v) => /^[A-Za-zÀ-ÖØ-öø-ÿ\s.\-]{1,60}$/.test(v) && /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(v);
const EMAIL_OK = (v) => v.length <= 120 && /^[^\s@<>()]+@[^\s@<>()]+\.[A-Za-z]{2,}$/.test(v);
const STRONG = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 15 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p);

export async function hashPassword(password, saltB64) {
  const salt = saltB64 ? Buffer.from(saltB64, 'base64') : randomBytes(16);
  const bits = await derive(password, salt, ITERATIONS, 32, 'sha256');

  return { hash: bits.toString('base64'), salt: salt.toString('base64') };
}

export async function checkPassword(password, user) {
  if (!user?.pwHash || !user.pwSalt) {
    return false;
  }

  const a = Buffer.from((await hashPassword(password, user.pwSalt)).hash);
  const b = Buffer.from(user.pwHash);

  return a.length === b.length && timingSafeEqual(a, b);
}

const tokenHash = (token) => createHash('sha256').update(token).digest('hex');

function readCookie(req) {
  const match = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,})`));

  return match ? match[1] : null;
}

function setCookie(req, res, value, maxAgeSec) {
  // Behind Railway/Render the app sees plain http; the proxy says the visitor used https.
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';

  res.setHeader('Set-Cookie', `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}${secure}`);
}

const safeUser = ({ pwHash, pwSalt, password, ...rest }) => rest;
const nowLabel = () => new Date().toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Manila' });

export async function createAuth(store) {
  // A brand-new, empty database is filled with the portal's starting data by the first browser that opens it.
  // shortcut: that first visit needs no sign-in; open the site yourself right after the first deploy.
  let setupOpen = !((await store.readValue('users')) || []).length;

  async function requireUser(req) {
    const token = readCookie(req);
    const session = token && await store.getSession(tokenHash(token));

    if (session) {
      return session;
    }

    // the first visit's seeding ends by hashing the starting passwords: once any hash exists, setup is over
    if (setupOpen && !((await store.readValue('users')) || []).some((u) => u.pwHash)) {
      return { userId: null, setup: true };
    }

    setupOpen = false;

    throw new HttpError(401, 'Please sign in again.');
  }

  async function login(req, res) {
    const { id, password } = await readJson(req, 4096);
    const name = String(id || '').trim().toLowerCase();

    if (!name || typeof password !== 'string' || !password) {
      throw new HttpError(400, 'Enter your username or email and your password.');
    }

    const users = (await store.readValue('users')) || [];
    const user = users.find((u) => (u.email || '').toLowerCase() === name || (u.username || '').toLowerCase() === name);

    if (user?.lockUntil && Date.now() < user.lockUntil) {
      const at = new Date(user.lockUntil).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
      throw new HttpError(423, `Too many wrong passwords. Try again after ${at}, or ask the school to reset it.`);
    }

    if (user?.status === 'active' && !user.pwHash) {
      throw new HttpError(403, 'This account has no password yet. Ask the school office to issue a temporary password.');
    }

    if (!(user?.status === 'active' && await checkPassword(password, user))) {
      if (user) {
        const failed = (user.failed || 0) + 1;
        Object.assign(user, failed >= LOCK_AFTER ? { failed: 0, lockUntil: Date.now() + LOCK_MS } : { failed });
        await store.setValue('users', JSON.stringify(users));
      }

      throw new HttpError(401, 'Invalid username/email or password');
    }

    Object.assign(user, { failed: 0, lockUntil: null, lastLogin: new Date().toISOString() });
    await store.setValue('users', JSON.stringify(users));

    const token = randomBytes(32).toString('base64url');
    await store.createSession(tokenHash(token), user.id, Date.now() + SESSION_MS);
    setCookie(req, res, token, SESSION_MS / 1000);
    setupOpen = false;

    return { user: safeUser(user) };
  }

  async function logout(req, res) {
    const token = readCookie(req);

    if (token) {
      await store.deleteSession(tokenHash(token));
    }

    setCookie(req, res, '', 0);

    return { ok: true };
  }

  // Staff ask for an account before they can sign in, so this route is open. The Branch Head approves it in the portal.
  async function register(req) {
    const body = await readJson(req, 4096);
    const text = (k) => String(body[k] || '').trim();
    const fname = text('fname');
    const lname = text('lname');
    const email = text('email').toLowerCase();
    const role = text('role');
    const branch = text('branch');

    if (!NAME_OK(fname) || !NAME_OK(lname)) {
      throw new HttpError(400, 'Names may contain letters, spaces, hyphens and periods only.');
    }

    if (!EMAIL_OK(email) || email.endsWith('@mtcgs.edu.ph')) {
      throw new HttpError(400, 'Enter your own personal email address.');
    }

    if (!STAFF_ROLES.has(role) || !['Patnubay', 'Noveleta'].includes(branch)) {
      throw new HttpError(400, 'Choose a staff role and a branch.');
    }

    if (!STRONG(body.password)) {
      throw new HttpError(400, 'Use 8–15 characters with an uppercase letter, a lowercase letter and a number.');
    }

    const users = (await store.readValue('users')) || [];
    const pending = (await store.readValue('pending_users')) || [];
    const taken = users.some((u) => u.role !== 'parent' && [u.email, u.personalEmail].some((x) => (x || '').toLowerCase() === email))
      || pending.some((p) => (p.email || '').toLowerCase() === email);

    if (taken) {
      throw new HttpError(409, 'This email already has an account or a request waiting for approval. If you worked here before, ask your Branch Head to delete your old account first.');
    }

    if (pending.length >= MAX_PENDING) {
      throw new HttpError(429, 'Too many requests are waiting for approval. Please contact the school office.');
    }

    const { hash, salt } = await hashPassword(body.password);
    const nextId = (list) => list.reduce((max, x) => Math.max(max, x.id || 0), 0) + 1;

    pending.push({ id: nextId(pending), fname, lname, email, role, branch, pwHash: hash, pwSalt: salt, ts: new Date().toISOString().slice(0, 10) });
    await store.setValue('pending_users', JSON.stringify(pending));

    const notes = (await store.readValue('notifications')) || [];
    const label = { finance: 'Finance / Cashier', registrar: 'Registrar', branch: 'Branch Head', teacher: 'Teacher' }[role];
    notes.push({ id: nextId(notes), msg: `New registration request: ${fname} ${lname} (${label})`, type: 'info', read: false, ts: nowLabel(), forRole: 'branch', forBranch: branch });
    await store.setValue('notifications', JSON.stringify(notes));

    return { ok: true };
  }

  return {
    requireUser,
    routes: [
      { method: 'POST', pattern: /^\/api\/auth\/login$/, run: (req, params, res) => login(req, res) },
      { method: 'POST', pattern: /^\/api\/auth\/logout$/, run: (req, params, res) => logout(req, res) },
      { method: 'POST', pattern: /^\/api\/auth\/register$/, run: (req) => register(req) },
    ],
  };
}
