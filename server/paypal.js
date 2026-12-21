// PayPal checkout (Orders v2): create an order, capture it once the payer approves.
// The client secret stays here. The amount and student of an order are remembered on the server,
// so the browser cannot change them between "create" and "capture".

import { HttpError, NotConfiguredError, ValidationError } from './errors.js';

const BASE = { sandbox: 'https://api-m.sandbox.paypal.com', live: 'https://api-m.paypal.com' };
const TIMEOUT_MS = 15000;
const ORDER_TTL_MS = 3 * 60 * 60 * 1000;
const CURRENCY = 'PHP';

export function createPaypalService({ config, fetchImpl = fetch }) {
  const { clientId, clientSecret, env } = config.paypal;
  const orders = new Map();   // orderId -> { studentId, amount, reference, createdAt, captured }
  let token = null;

  const enabled = () => Boolean(clientId && clientSecret);

  function requireConfigured() {
    if (!enabled()) {
      throw new NotConfiguredError('PayPal is not set up on this server yet (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET are missing).');
    }
  }

  async function call(method, path, { body, headers, auth } = {}) {
    let response;

    try {
      response = await fetchImpl(`${BASE[env]}${path}`, {
        method,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: auth, ...headers },
        body: typeof body === 'string' ? body : body && JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new HttpError(502, 'PayPal could not be reached. Try again in a moment.');
    }

    const json = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new HttpError(502, json.details?.[0]?.description || json.message || `PayPal refused the request (${response.status}).`);
    }

    return json;
  }

  async function bearer() {
    if (!token || token.expiresAt < Date.now() + 60000) {
      const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      const json = await call('POST', '/v1/oauth2/token', {
        body: 'grant_type=client_credentials',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        auth: `Basic ${basic}`,
      });

      token = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    }

    return `Bearer ${token.value}`;
  }

  function forget() {
    for (const [id, order] of orders) {
      if (Date.now() - order.createdAt > ORDER_TTL_MS) orders.delete(id);
    }
  }

  async function createOrder(body) {
    requireConfigured();

    const studentId = Number(body?.studentId);
    const amount = Math.round(Number(body?.amount) * 100) / 100;

    if (!Number.isSafeInteger(studentId) || !(amount >= 1 && amount <= 1000000)) {
      throw new ValidationError('Send a student and an amount of at least 1.00.');
    }

    const reference = `MTCGS-${studentId}-${Date.now().toString(36).toUpperCase()}`;
    const order = await call('POST', '/v2/checkout/orders', {
      auth: await bearer(),
      body: {
        intent: 'CAPTURE',
        purchase_units: [{
          reference_id: reference,
          custom_id: String(studentId),
          description: 'School fees - Mother Theresa Colegio Group of Schools',
          amount: { currency_code: CURRENCY, value: amount.toFixed(2) },
        }],
      },
    });

    forget();
    orders.set(order.id, { studentId, amount, reference, createdAt: Date.now(), captured: null });

    return { orderId: order.id };
  }

  async function captureOrder(orderId) {
    requireConfigured();

    const order = orders.get(orderId);

    if (!order) {
      throw new ValidationError('This PayPal order is unknown or too old. Start the payment again.');
    }

    // Capturing twice (a double click) returns the first result instead of charging again.
    if (order.captured) {
      return order.captured;
    }

    const result = await call('POST', `/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, { auth: await bearer(), headers: { 'PayPal-Request-Id': orderId } });
    const capture = result.purchase_units?.[0]?.payments?.captures?.[0];
    const paid = result.status === 'COMPLETED' && capture?.status === 'COMPLETED'
      && capture.amount?.currency_code === CURRENCY && Number(capture.amount.value) === order.amount;

    if (!paid) {
      throw new HttpError(402, 'PayPal did not complete the payment. Nothing was posted.');
    }

    order.captured = { state: 'paid', studentId: order.studentId, amount: order.amount, reference: order.reference, captureId: capture.id };

    return order.captured;
  }

  return { enabled, clientId: () => clientId, createOrder, captureOrder };
}
