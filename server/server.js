// MTCGS portal server: serves the portal, the GCash QR API and the approval email.
// Start with start.bat or `npm start`. See README.md.

import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { configWarnings, loadConfig, loadEnvFile } from './config.js';
import { HttpError } from './errors.js';
import { createGcashService } from './gcash-service.js';
import { readBody, readJson, sendJson } from './http-utils.js';
import { createPaypalService } from './paypal.js';
import { createPaymongoClient } from './paymongo-client.js';
import { createStaticHandler } from './static-files.js';
import { createMysqlStore } from './mysql-store.js';
import { createDataRoutes } from './data-routes.js';
import { createAuth } from './auth.js';
import { createWelcomeMailer } from './welcome-mail.js';

const JSON_LIMIT = 10 * 1024;
const WEBHOOK_LIMIT = 1024 * 1024;
// 127.0.0.1 on your own computer; hosts such as Railway set HOST=0.0.0.0 so their HTTPS proxy can reach the app.
const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

loadEnvFile(path.join(APP_ROOT, '.env'));

const HOST = process.env.HOST || '127.0.0.1';

const config = loadConfig();
const serveStatic = createStaticHandler(APP_ROOT);
// MySQL (the same server MySQL Workbench connects to) holds everything: payments, portal records, uploads.
const store = await createMysqlStore(config.db);
const auth = await createAuth(store);
const { requireUser } = auth;
const gcash = createGcashService({
  config,
  client: createPaymongoClient(config.secretKey),
  store,
});
const paypal = createPaypalService({ config });
const welcomeMail = createWelcomeMailer(config);

const routes = [
  {
    method: 'POST',
    pattern: /^\/api\/gcash\/qr$/,
    run: async (req) => (await requireUser(req), gcash.createQr(await readJson(req, JSON_LIMIT))),
  },
  {
    method: 'GET',
    pattern: /^\/api\/gcash\/status\/(pi_[A-Za-z0-9]+)$/,
    run: async (req, [intentId]) => (await requireUser(req), gcash.getStatus(intentId)),
  },
  {
    method: 'POST',
    pattern: /^\/api\/paymongo\/webhook$/,
    run: async (req) => gcash.handleWebhook(await readBody(req, WEBHOOK_LIMIT), signatureOf(req)),
  },
  {
    method: 'POST',
    pattern: /^\/api\/mail\/welcome$/,
    run: async (req) => (await requireUser(req), welcomeMail.send(await readJson(req, JSON_LIMIT))),
  },
  {
    method: 'GET',
    pattern: /^\/api\/paypal\/config$/,
    run: () => {
      if (!paypal.enabled()) {
        throw new HttpError(503, 'PayPal is not set up on this server yet (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET are missing).');
      }

      return { clientId: paypal.clientId() };
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/paypal\/order$/,
    run: async (req) => (await requireUser(req), paypal.createOrder(await readJson(req, JSON_LIMIT))),
  },
  {
    method: 'POST',
    pattern: /^\/api\/paypal\/capture\/([A-Za-z0-9-]+)$/,
    run: async (req, [orderId]) => (await requireUser(req), paypal.captureOrder(orderId)),
  },
  ...auth.routes,
  ...createDataRoutes(store, requireUser),
];

function signatureOf(req) {
  return req.headers['paymongo-signature'] ?? req.headers['x-paymongo-signature'];
}

function findRoute(req) {
  const { pathname } = new URL(req.url, 'http://localhost');

  for (const route of routes) {
    const match = pathname.match(route.pattern);

    if (match && route.method === req.method) {
      return { route, params: match.slice(1) };
    }
  }

  return null;
}

async function runApi(req, res, { route, params }) {
  try {
    sendJson(res, 200, await route.run(req, params, res));
  } catch (error) {
    const status = error.status || 500;

    if (status === 500) {
      console.error(error);
    } else if (status === 502) {
      console.warn(`PayMongo: ${error.message}`);
    }

    sendJson(res, status, { error: status === 500 ? 'Something went wrong on the portal server.' : error.message });
  }
}

const server = http.createServer((req, res) => {
  const found = findRoute(req);

  if (found) {
    return runApi(req, res, found);
  }

  if (req.url.startsWith('/api/')) {
    return sendJson(res, 404, { error: 'Not found.' });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  return serveStatic(req, res);
});

server.listen(config.port, HOST, () => {
  console.log(`MTCGS portal running at ${config.appBaseUrl}`);
  console.log(`Everything is stored in MySQL (${config.db.host}:${config.db.port}/${config.db.name}).`);

  for (const warning of configWarnings(config)) {
    console.warn(`! ${warning}`);
  }
});
