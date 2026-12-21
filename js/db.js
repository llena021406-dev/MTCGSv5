'use strict';

// MySQL DB adapter
const DB = {
  _c: {},
  _at: 0,
  _wc: 0,
  _pending: 0,
  _q: Promise.resolve(),
  get(k) {
    try {
      return JSON.parse(this._c[k] ?? 'null');
    } catch (e) {
      return null;
    }
  },
  set(k, v) {
    const s = JSON.stringify(v) ?? 'null';
    this._c[k] = s;
    this._push(k, s);
    if (typeof onDataChange === 'function') onDataChange();
    return v;
  },
  remove(k) {
    return this.set(k, null);
  },
  push(k, item) {
    const a = this.get(k) || [];
    a.push(item);
    this.set(k, a);
    return item;
  },
  update(k, id, data) {
    const a = this.get(k) || [];
    const i = a.findIndex((x) => x.id === id);
    if (i > -1) {
      a[i] = { ...a[i], ...data };
      this.set(k, a);
      return a[i];
    }
    return null;
  },
  delete(k, id) {
    this.set(
      k,
      (this.get(k) || []).filter((x) => x.id !== id),
    );
  },
  nextId(k) {
    const a = this.get(k) || [];
    return a.length > 0 ? Math.max(...a.map((x) => x.id || 0)) + 1 : 1;
  },
  // Reads come from this in-memory copy; every write is sent to MySQL through the server, in order.
  _push(k, s) {
    this._wc++;
    this._pending++;
    this._q = this._q
      .then(async () => {
        const r = await fetch('/api/db/' + encodeURIComponent(k), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ v: s }),
        });
        if (!r.ok) throw new Error(r.status);
      })
      .catch((e) =>
        toast(
          e.message === '401'
            ? 'You were signed out, so this change was not saved. Please sign in again.'
            : 'Could not save to the database. Is the portal server running?',
          'error',
        ),
      )
      .finally(() => {
        this._pending--;
      });
  },
  // Pulls whatever changed in MySQL since the last call (everything on the first call). Returns true if the copy changed.
  async sync() {
    const wc = this._wc;
    const r = await fetch('/api/db?since=' + this._at, { cache: 'no-store' });
    if (!r.ok)
      throw Object.assign(new Error('The portal server could not read the database.'), { status: r.status });
    const d = await r.json();
    if (wc !== this._wc || this._pending)
      return false; /* a local write raced this read: keep ours, try again next time */
    let changed = false;
    for (const k in d.items)
      if (this._c[k] !== d.items[k]) {
        this._c[k] = d.items[k];
        changed = true;
      }
    this._at = d.at;
    return changed;
  },
};

// Transactions: run several related writes as one unit. If anything throws, every record is put back as it was.
DB.tx = function (fn) {
  const snap = { ...DB._c };
  try {
    return fn();
  } catch (err) {
    for (const k of Object.keys(DB._c))
      if (DB._c[k] !== (snap[k] ?? 'null')) {
        DB._c[k] = snap[k] ?? 'null';
        DB._push(k, DB._c[k]);
      }
    if (typeof onDataChange === 'function') onDataChange();
    throw err;
  }
};
