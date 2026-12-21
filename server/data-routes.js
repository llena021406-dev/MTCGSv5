// Portal data API: the browser keeps its records (students, users, payments ledger, ...) and uploaded files in MySQL.
// Signed-in users only (requireUser in auth.js).

import { HttpError } from './errors.js';
import { readJson } from './http-utils.js';

const DATA_LIMIT = 20 * 1024 * 1024;   // one record, as JSON text
const FILE_LIMIT = 8 * 1024 * 1024;    // a 5 MB upload as base64, plus its details
const KEY = /^[A-Za-z0-9_.:-]{1,150}$/;
const FILE_ID = /^[A-Za-z0-9_-]{1,100}$/;

export function createDataRoutes(store, requireUser) {
  return [
    {
      method: 'GET',
      pattern: /^\/api\/db$/,
      run: async (req) => {
        await requireUser(req);
        const since = Number(new URL(req.url, 'http://localhost').searchParams.get('since')) || 0;
        const rows = await store.changedSince(since);

        return {
          at: rows.reduce((max, row) => Math.max(max, row.at), since),
          items: Object.fromEntries(rows.map((row) => [row.key, row.value])),
        };
      },
    },
    {
      method: 'PUT',
      pattern: /^\/api\/db\/([^/]+)$/,
      run: async (req, [key]) => {
        await requireUser(req);
        const { v } = await readJson(req, DATA_LIMIT);
        const name = decodeURIComponent(key);

        if (!KEY.test(name) || typeof v !== 'string') {
          throw new HttpError(400, 'Invalid record.');
        }

        await store.setValue(name, v);

        return { ok: true };
      },
    },
    {
      method: 'PUT',
      pattern: /^\/api\/files\/([A-Za-z0-9_-]+)$/,
      run: async (req, [id]) => {
        await requireUser(req);
        const { meta, data } = await readJson(req, FILE_LIMIT);

        if (!FILE_ID.test(id) || !meta || typeof meta !== 'object' || typeof data !== 'string') {
          throw new HttpError(400, 'Invalid file.');
        }

        await store.putFile(id, JSON.stringify(meta), Buffer.from(data, 'base64'));

        return { ok: true };
      },
    },
    {
      method: 'GET',
      pattern: /^\/api\/files\/([A-Za-z0-9_-]+)$/,
      run: async (req, [id]) => {
        await requireUser(req);
        const row = await store.getFile(id);

        if (!row) {
          throw new HttpError(404, 'File not found.');
        }

        return { meta: JSON.parse(row.meta), data: row.data.toString('base64') };
      },
    },
    {
      method: 'DELETE',
      pattern: /^\/api\/files\/([A-Za-z0-9_-]+)$/,
      run: async (req, [id]) => {
        await requireUser(req);
        await store.deleteFile(id);

        return { ok: true };
      },
    },
  ];
}