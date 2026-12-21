/* PayPal checkout dialog. The server creates and captures the order (server/paypal.js);
   the browser only shows PayPal's buttons and posts the payment once the server says it is paid.
   Uses the same dialog look as the GCash QR (gcash-qr.css). */

const PaypalPay = {
  state: null,
  sdk: null,

  async open(studentId) {
    const student = studentById(studentId);

    if (!student) {
      return;
    }

    const balance = ledger(student).balance;

    if (balance <= 0) {
      toast('This account has no balance due.', 'error');
      return;
    }

    PaypalPay.state = { phase: 'setup', studentId, studentName: `${student.fname} ${student.lname}`, maxAmount: balance, amount: balance, recordId: null };
    PaypalPay.render();
    openModal('modal-paypal');
  },

  render() {
    const s = PaypalPay.state;
    const body = document.getElementById('paypal-body');
    const facts = `
      <div class="gq-merchant"><span class="gq-merchant-name">${esc(GCASH_MERCHANT)}</span><span class="gq-merchant-sub">School fees · ${esc(s.studentName)}</span></div>
      <dl class="gq-facts"><div class="gq-fact"><dt>Amount</dt><dd class="gq-amount">${GcashFormat.peso(s.amount)}</dd></div></dl>`;

    if (s.phase === 'setup') {
      body.innerHTML = `<div class="gq">${facts}
        <form class="gq-form" id="pp-form" novalidate>
          <label class="form-label" for="pp-amount">Amount to pay (PHP)</label>
          <input class="form-input gq-amount-input" id="pp-amount" type="number" min="1" max="${s.maxAmount}" step="0.01" value="${s.amount}" required>
          <p class="gq-hint">Balance due: ${GcashFormat.peso(s.maxAmount)}.</p>
        </form>
        <div class="gq-actions"><button type="submit" form="pp-form" class="btn-primary">Continue to PayPal</button></div></div>`;
    } else if (s.phase === 'pay') {
      body.innerHTML = `<div class="gq">${facts}<div id="pp-buttons"></div>
        <div class="gq-actions"><button type="button" class="btn-outline" data-pp="back">Change amount</button></div></div>`;
    } else if (s.phase === 'busy') {
      body.innerHTML = `<div class="gq">${facts}<div class="gq-box"><span class="gq-spinner" aria-hidden="true"></span></div><p class="gq-caption">${esc(s.message)}</p></div>`;
    } else if (s.phase === 'paid') {
      body.innerHTML = `<div class="gq">${facts}<div class="gq-box"><span class="gq-icon gq-icon--paid" aria-hidden="true">✓</span></div>
        <p class="gq-caption">Payment received and posted to the student's account.</p>
        <div class="gq-actions"><button type="button" class="btn-primary" data-pp="receipt">View receipt</button></div></div>`;
    } else {
      body.innerHTML = `<div class="gq">${facts}<div class="gq-box"><span class="gq-icon gq-icon--failed" aria-hidden="true">!</span></div>
        <p class="gq-caption">${esc(s.message)}</p>
        <div class="gq-actions"><button type="button" class="btn-primary" data-pp="back">Try again</button></div></div>`;
    }

    document.getElementById('paypal-live').textContent = s.phase === 'paid' ? 'Paid' : '';
  },

  update(patch) {
    Object.assign(PaypalPay.state, patch);
    PaypalPay.render();
  },

  async api(url, options = {}) {
    let response;

    try {
      response = await fetch(url, options);
    } catch {
      throw new Error(GcashApi.unreachableMessage());
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || `The payment server answered with an error (${response.status}).`);
    }

    return data;
  },

  post(url, body) {
    return PaypalPay.api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  },

  loadSdk(clientId) {
    PaypalPay.sdk ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');

      script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=PHP&intent=capture&components=buttons`;
      script.onload = () => resolve(window.paypal);
      script.onerror = () => { PaypalPay.sdk = null; reject(new Error('PayPal could not be loaded. Check the internet connection.')); };
      document.head.appendChild(script);
    });

    return PaypalPay.sdk;
  },

  async start() {
    const input = document.getElementById('pp-amount');
    const amount = Math.round(Number(input.value) * 100) / 100;

    if (!(amount >= 1 && amount <= PaypalPay.state.maxAmount)) {
      toast(`Enter an amount from ₱1.00 to ${GcashFormat.peso(PaypalPay.state.maxAmount)}.`, 'error');
      input.focus();
      return;
    }

    PaypalPay.update({ phase: 'busy', amount, message: 'Opening PayPal…' });

    try {
      const { clientId } = await PaypalPay.api('/api/paypal/config');
      const paypal = await PaypalPay.loadSdk(clientId);
      const { studentId } = PaypalPay.state;

      PaypalPay.update({ phase: 'pay' });

      await paypal.Buttons({
        createOrder: async () => (await PaypalPay.post('/api/paypal/order', { studentId, amount })).orderId,
        onApprove: async (data) => {
          PaypalPay.update({ phase: 'busy', message: 'Confirming your payment…' });
          PaypalPay.finish(await PaypalPay.post(`/api/paypal/capture/${encodeURIComponent(data.orderID)}`, {}));
        },
        onCancel: () => toast('PayPal payment cancelled. Nothing was charged.'),
        onError: (error) => PaypalPay.update({ phase: 'failed', message: error.message || 'The PayPal payment did not go through.' }),
      }).render('#pp-buttons');
    } catch (error) {
      PaypalPay.update({ phase: 'failed', message: error.message });
    }
  },

  // The server has confirmed the capture: post it once (its reference stops a double post).
  finish(result) {
    const existing = (DB.get('payments') || []).find((p) => p.ref === result.reference);
    const recordId = existing ? existing.id : postPayment({
      sid: result.studentId,
      amount: result.amount,
      channel: 'paypal',
      type: 'tuition',
      notes: `PayPal · ${result.captureId}`,
      ref: result.reference,
      verifiedBy: 'PayPal',
    });

    PaypalPay.update({ phase: 'paid', recordId });
    toast(`PayPal payment of ${GcashFormat.peso(result.amount)} received and posted.`);
  },
};

(function wirePaypalDialog() {
  const body = document.getElementById('paypal-body');

  body.addEventListener('submit', (event) => {
    event.preventDefault();
    PaypalPay.start();
  });

  body.addEventListener('click', (event) => {
    const action = event.target.closest('[data-pp]')?.dataset.pp;

    if (action === 'back') {
      PaypalPay.update({ phase: 'setup' });
    } else if (action === 'receipt') {
      closeModal('modal-paypal');
      showOR(PaypalPay.state.recordId);
    }
  });
}());
