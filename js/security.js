'use strict';

// Security: hashed passwords (PBKDF2-SHA256, random salt) and unpredictable temporary passwords
const b64e = (u8) => btoa(String.fromCharCode(...u8));
const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const SEC = {
  ITER: 100000,
  rnd(n) {
    const a = new Uint32Array(1);
    const lim = Math.floor(4294967296 / n) * n;
    let x;
    do {
      crypto.getRandomValues(a);
      x = a[0];
    } while (x >= lim);
    return x % n;
  },
  // exactly 12 characters with at least one uppercase, one lowercase and one number (look-alike characters left out)
  randomPassword() {
    const U = 'ABCDEFGHJKLMNPQRSTUVWXYZ',
      L = 'abcdefghijkmnpqrstuvwxyz',
      D = '23456789',
      A = U + L + D;
    const p = [U[this.rnd(U.length)], L[this.rnd(L.length)], D[this.rnd(D.length)]];
    while (p.length < 12) p.push(A[this.rnd(A.length)]);
    for (let i = p.length - 1; i > 0; i--) {
      const j = this.rnd(i + 1);
      [p[i], p[j]] = [p[j], p[i]];
    }
    return p.join('');
  },
  async hash(pw, saltB64) {
    if (!(window.crypto && crypto.subtle))
      throw new Error('Secure password hashing needs the site to be opened over https.');
    const salt = saltB64 ? b64d(saltB64) : crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(pw),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: this.ITER, hash: 'SHA-256' },
      key,
      256,
    );
    return { hash: b64e(new Uint8Array(bits)), salt: b64e(salt) };
  },
  async verify(pw, user) {
    if (!user || !user.pwHash || !user.pwSalt) return false;
    const h = (await this.hash(pw, user.pwSalt)).hash;
    let diff = h.length ^ user.pwHash.length;
    for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ (user.pwHash.charCodeAt(i) || 0);
    return diff === 0;
  },
  async setPassword(userId, pw, mustChange) {
    const h = await this.hash(pw);
    DB.update('users', userId, {
      pwHash: h.hash,
      pwSalt: h.salt,
      password: undefined,
      mustChange: !!mustChange,
      pwSetAt: new Date().toISOString(),
    });
  },
  // 8–15 characters with an uppercase letter, a lowercase letter and a number
  strong(pw) {
    return (
      typeof pw === 'string' &&
      pw.length >= 8 &&
      pw.length <= 15 &&
      /[A-Z]/.test(pw) &&
      /[a-z]/.test(pw) &&
      /\d/.test(pw)
    );
  },
  RULE: 'Use 8–15 characters with an uppercase letter, a lowercase letter and a number.',
};
// Any account still holding a plain-text password from an older version is converted once, then the plain text is deleted
let _secReady = null;
function migratePasswords() {
  _secReady = (async () => {
    for (const key of ['users', 'pending_users']) {
      const list = DB.get(key) || [];
      let changed = false;
      for (const u of list) {
        if (typeof u.password === 'string') {
          const h = await SEC.hash(u.password);
          u.pwHash = h.hash;
          u.pwSalt = h.salt;
          delete u.password;
          changed = true;
        }
      }
      if (changed) DB.set(key, list);
    }
  })().catch((e) => {
    console.error(e);
  });
  return _secReady;
}
