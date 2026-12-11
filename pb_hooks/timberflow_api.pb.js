/// <reference path="../pb_data/types.d.ts" />
/* global routerAdd, onRecordCreate, onRecordAfterCreateSuccess, onRecordAfterUpdateSuccess, DynamicModel, Record, $app, $os, $http, $security */

function getOrCreateOrderSecret(order) {
  const orderId = order.getString('order_id') || order.id;
  try {
    return $app.findFirstRecordByFilter('order_secrets', 'order_id = {:orderId}', { orderId });
  } catch {
    const col = $app.findCollectionByNameOrId('order_secrets');
    const secret = new Record(col);
    secret.set('order_id', orderId);
    secret.set('otp', order.getString('otp') || '');
    secret.set('tech_access_pin', order.getString('tech_access_pin') || '');
    secret.set('otp_attempts', Number(order.getFloat('otp_attempts') || 0));
    secret.set('pin_attempts', Number(order.getFloat('pin_attempts') || 0));
    $app.save(secret);
    return secret;
  }
}

onRecordCreate((e) => {
  if (!e.record.getString('tracking_token')) {
    e.record.set('tracking_token', $security.randomString(24));
  }
  e.next();
}, 'orders');

onRecordAfterCreateSuccess((e) => {
  const incomingOtp = e.record.getString('otp');
  const incomingPin = e.record.getString('tech_access_pin');
  if (incomingOtp || incomingPin) {
    const secret = getOrCreateOrderSecret(e.record);
    if (incomingOtp && !secret.getString('otp')) secret.set('otp', incomingOtp);
    if (incomingPin && !secret.getString('tech_access_pin')) secret.set('tech_access_pin', incomingPin);
    $app.save(secret);
    e.record.set('otp', '');
    e.record.set('tech_access_pin', '');
    $app.save(e.record);
  }
}, 'orders');

// Server-side OTP generation/verification & PII-safe public tracking endpoint.
routerAdd('POST', '/api/timberflow/otp/send', (e) => {
  const authRecord = e.auth;
  if (!authRecord) {
    return e.json(401, { error: 'Authentication required' });
  }

  const body = new DynamicModel({ orderId: '' });
  e.bindBody(body);
  if (!body.orderId) {
    return e.json(400, { error: 'orderId is required' });
  }

  const order = $app.findFirstRecordByFilter('orders', 'order_id = {:orderId} || id = {:orderId}', {
    orderId: body.orderId,
  });

  if (authRecord.getString('role') === 'Carpenter' && order.getString('assigned_carpenter') !== authRecord.id) {
    return e.json(403, { error: 'Not authorized for this order' });
  }

  const otp = String(Math.floor(1000 + Math.random() * 9000));
  const secret = getOrCreateOrderSecret(order);
  secret.set('otp', otp);
  secret.set('otp_attempts', 0);
  $app.save(secret);

  order.set('otp', '');
  order.set('otp_sent', true);
  order.set('otp_attempts', 0);
  $app.save(order);

  const phone = String(order.getString('customer_phone') || '');
  const maskedPhone = phone.length >= 4 ? `******${phone.slice(-4)}` : '****';

  return e.json(200, { sent: true, maskedPhone });
});

routerAdd('POST', '/api/timberflow/otp/verify', (e) => {
  const authRecord = e.auth;
  if (!authRecord) {
    return e.json(401, { error: 'Authentication required' });
  }

  const body = new DynamicModel({ orderId: '', otp: '' });
  e.bindBody(body);
  if (!body.orderId || !body.otp) {
    return e.json(400, { error: 'orderId and otp are required' });
  }

  const order = $app.findFirstRecordByFilter('orders', 'order_id = {:orderId} || id = {:orderId}', {
    orderId: body.orderId,
  });

  if (authRecord.getString('role') === 'Carpenter' && order.getString('assigned_carpenter') !== authRecord.id) {
    return e.json(403, { error: 'Not authorized for this order' });
  }

  const secret = getOrCreateOrderSecret(order);
  const attempts = Number(secret.getFloat('otp_attempts') || 0);
  if (attempts >= 5) {
    return e.json(429, { verified: false, error: 'Too many failed OTP attempts. Please request a new OTP.' });
  }

  const expected = String(secret.getString('otp') || order.getString('otp') || '').trim();
  const provided = String(body.otp || '').trim();
  if (!expected || expected !== provided) {
    const nextAttempts = attempts + 1;
    secret.set('otp_attempts', nextAttempts);
    if (nextAttempts >= 5) {
      secret.set('otp', '');
      order.set('otp', '');
      order.set('otp_sent', false);
      $app.save(order);
    }
    $app.save(secret);
    return e.json(400, { verified: false, error: 'Incorrect verification code' });
  }

  secret.set('otp_attempts', 0);
  $app.save(secret);
  order.set('otp_verified', true);
  order.set('otp_attempts', 0);
  $app.save(order);

  return e.json(200, { verified: true });
});

routerAdd('GET', '/api/timberflow/track/{orderId}', (e) => {
  const orderId = e.request.pathValue('orderId');
  if (!orderId) {
    return e.json(400, { error: 'orderId is required' });
  }

  const order = $app.findFirstRecordByFilter('orders', 'order_id = {:orderId} || id = {:orderId}', {
    orderId,
  });

  const expectedToken = String(order.getString('tracking_token') || '').trim();
  const providedToken = String(e.request.url.query().get('token') || '').trim();
  if (!expectedToken || !providedToken || !$security.equal(providedToken, expectedToken)) {
    return e.json(403, { error: 'Invalid or missing tracking token' });
  }

  const fullName = String(order.getString('assigned_carpenter_name') || '');
  const firstName = fullName ? fullName.split(' ')[0] : 'Your Technician';

  return e.json(200, {
    orderId: order.getString('order_id'),
    platform: order.getString('platform'),
    jobStatus: order.getString('assembly_status') || order.getString('status') || 'Unassigned',
    deliveryStatus: order.getString('delivery_status') || 'Pending',
    promiseDate: order.getString('promise_date') || '',
    slotWindow: order.getString('slot_window') || '',
    assignedCarpenter: firstName,
    photos: order.get('photos') || { before: null, after: null },
    productReviewLink: order.getString('product_review_link') || '',
    sellerReviewLink: order.getString('seller_review_link') || '',
  });
});

routerAdd('POST', '/api/timberflow/track/{orderId}/reschedule', (e) => {
  const orderId = e.request.pathValue('orderId');
  const body = new DynamicModel({ promiseDate: '', slotWindow: '', trackingToken: '' });
  e.bindBody(body);

  if (!orderId || !body.promiseDate || !body.slotWindow) {
    return e.json(400, { error: 'orderId, promiseDate, and slotWindow are required' });
  }

  const order = $app.findFirstRecordByFilter('orders', 'order_id = {:orderId} || id = {:orderId}', {
    orderId,
  });

  const expectedToken = String(order.getString('tracking_token') || '').trim();
  const providedToken = String(body.trackingToken || e.request.url.query().get('token') || '').trim();
  if (!expectedToken || !providedToken || !$security.equal(providedToken, expectedToken)) {
    return e.json(403, { error: 'Invalid or missing tracking token' });
  }

  const status = order.getString('assembly_status') || order.getString('status') || 'Unassigned';
  if (['In Progress', 'Completed', 'Cancelled'].includes(status)) {
    return e.json(409, { error: `Order cannot be rescheduled once ${status}` });
  }

  order.set('promise_date', body.promiseDate);
  order.set('slot_window', body.slotWindow);
  order.set('version', Number(order.getFloat('version') || 0) + 1);
  $app.save(order);

  return e.json(200, {
    rescheduled: true,
    promiseDate: body.promiseDate,
    slotWindow: body.slotWindow,
  });
});

routerAdd('POST', '/api/timberflow/direct-job', (e) => {
  const body = new DynamicModel({ jobId: '', pin: '' });
  e.bindBody(body);
  if (!body.jobId || !body.pin) {
    return e.json(400, { error: 'jobId and pin are required' });
  }

  const order = $app.findFirstRecordByFilter('orders', 'order_id = {:jobId} || id = {:jobId}', {
    jobId: body.jobId,
  });

  const secret = getOrCreateOrderSecret(order);
  const pinAttempts = Number(secret.getFloat('pin_attempts') || 0);
  if (pinAttempts >= 5) {
    return e.json(429, { error: 'PIN locked due to too many failed attempts. Contact your dispatcher.' });
  }

  const expectedPin = String(secret.getString('tech_access_pin') || order.getString('tech_access_pin') || '').trim();
  const providedPin = String(body.pin || '').trim();
  if (!expectedPin || expectedPin !== providedPin) {
    secret.set('pin_attempts', pinAttempts + 1);
    $app.save(secret);
    return e.json(403, { error: 'Invalid verification PIN' });
  }

  if (pinAttempts > 0) {
    secret.set('pin_attempts', 0);
    $app.save(secret);
  }

  return e.json(200, {
    id: order.id,
    orderId: order.getString('order_id'),
    sku: order.getString('product_sku') || '',
    platform: order.getString('platform') || 'Amazon',
    customerName: order.getString('customer_name') || '',
    customerPhone: order.getString('customer_phone') || '',
    customerAddress: order.getString('customer_address') || '',
    city: order.getString('city') || '',
    state: order.getString('state') || '',
    pincode: order.getString('pincode') || '',
    jobStatus: order.getString('assembly_status') || order.getString('status') || 'Assigned',
    paymentStatus: order.getString('payment_status') || 'Unpaid',
    paymentType: order.getString('payment_type') || 'Company Pay',
    payout: Number(order.getFloat('assembly_payout') || 0),
    deliveryStatus: order.getString('delivery_status') || 'Pending',
    deliveryDate: order.getString('delivery_date') || '',
    promiseDate: order.getString('promise_date') || '',
    checklist: order.get('checklist') || [],
    photos: order.get('photos') || { before: null, after: null },
    comments: order.get('comments') || [],
    extraCharges: order.get('extra_charges') || [],
    damageReport: order.get('damage_report') || null,
    otpSent: order.getBool('otp_sent'),
    otpVerified: order.getBool('otp_verified'),
    version: Number(order.getFloat('version') || 0),
  });
});

routerAdd('POST', '/api/timberflow/auto-allocate', (e) => {
  const authRecord = e.auth;
  if (!authRecord || !['Super Admin', 'Dispatcher'].includes(authRecord.getString('role'))) {
    return e.json(403, { error: 'Dispatcher or Super Admin access required' });
  }

  let allocatedCount = 0;
  let uncoveredCount = 0;

  $app.runInTransaction((txApp) => {
    const carpenters = txApp.findRecordsByFilter('users', 'role = "Carpenter"', '-created', 500, 0);
    const activeOrders = txApp.findRecordsByFilter('orders', 'assembly_status != "Completed" && assembly_status != "Cancelled"', '-created', 500, 0);

    const workloads = {};
    for (const o of activeOrders) {
      const name = o.getString('assigned_carpenter_name');
      if (name) workloads[name] = (workloads[name] || 0) + 1;
    }

    const RANK_SCORE = { Expert: 3, Intermediate: 2, Apprentice: 1 };

    for (const order of activeOrders) {
      const status = order.getString('assembly_status') || order.getString('status') || 'Unassigned';
      const deliveryStatus = order.getString('delivery_status') || '';
      if (status !== 'Unassigned' || deliveryStatus !== 'Delivered' || order.getBool('archived')) {
        continue;
      }

      const pincode = String(order.getString('pincode') || '').trim();
      const matching = carpenters.filter((c) => {
        const pins = c.get('pincodes') || [];
        return pincode && Array.isArray(pins) && pins.map(String).includes(pincode);
      });

      if (matching.length === 0) {
        uncoveredCount += 1;
        continue;
      }

      const payout = Number(order.getFloat('assembly_payout') || 0);
      const minScore = payout >= 1000 ? 3 : payout >= 600 ? 2 : 1;
      const eligible = matching.filter(c => (RANK_SCORE[c.getString('rank') || 'Apprentice'] || 1) >= minScore);
      const pool = eligible.length > 0 ? eligible : matching;

      const underCap = pool.filter((c) => {
        const limit = Number(c.getFloat('max_active_jobs') || 3);
        const name = c.getString('name') || c.getString('username');
        return (workloads[name] || 0) < limit;
      });

      if (underCap.length === 0) continue;

      underCap.sort((a, b) => {
        const aName = a.getString('name') || a.getString('username');
        const bName = b.getString('name') || b.getString('username');
        const aScore = (Number(a.getFloat('quality_score') || 100) / 2) + ((Number(a.getFloat('max_active_jobs') || 3) - (workloads[aName] || 0)) * 10);
        const bScore = (Number(b.getFloat('quality_score') || 100) / 2) + ((Number(b.getFloat('max_active_jobs') || 3) - (workloads[bName] || 0)) * 10);
        return bScore - aScore;
      });

      const winner = underCap[0];
      const winnerName = winner.getString('name') || winner.getString('username');
      workloads[winnerName] = (workloads[winnerName] || 0) + 1;

      order.set('assigned_carpenter', winner.id);
      order.set('assigned_carpenter_name', winnerName);
      order.set('status', 'Assigned');
      order.set('assembly_status', 'Assigned');
      order.set('assigned_date', new Date().toISOString());
      order.set('version', Number(order.getFloat('version') || 0) + 1);
      txApp.save(order);
      allocatedCount += 1;
    }
  });

  return e.json(200, { allocatedCount, uncoveredCount });
});

routerAdd('POST', '/api/timberflow/payments/webhook', (e) => {
  const configuredSecret = String($os.getenv('TIMBERFLOW_PAYMENT_WEBHOOK_SECRET') || '').trim();
  if (!configuredSecret) {
    return e.json(503, { error: 'Payment webhook secret is not configured on server' });
  }
  const provided = String(e.request.header.get('X-Webhook-Secret') || '').trim();
  if (!provided || !$security.equal(provided, configuredSecret)) {
    return e.json(401, { error: 'Invalid webhook secret' });
  }

  const body = new DynamicModel({ orderId: '', paymentRef: '', amount: 0, provider: '' });
  e.bindBody(body);
  if (!body.orderId || !body.paymentRef) {
    return e.json(400, { error: 'orderId and paymentRef are required' });
  }

  const order = $app.findFirstRecordByFilter('orders', 'order_id = {:orderId} || id = {:orderId}', {
    orderId: body.orderId,
  });

  order.set('payment_status', 'Paid');
  order.set('version', Number(order.getFloat('version') || 0) + 1);
  $app.save(order);

  const ledgerCol = $app.findCollectionByNameOrId('payout_ledger');
  const ledger = new Record(ledgerCol);
  ledger.set('order_id', order.getString('order_id'));
  ledger.set('technician_id', order.getString('assigned_carpenter') || '');
  ledger.set('entry_type', 'CustomerPaymentReceived');
  ledger.set('amount', Number(body.amount || order.getFloat('assembly_payout') || 0));
  ledger.set('reason', `Payment verified via ${body.provider || 'UPI/Gateway'}`);
  ledger.set('settlement_reference', body.paymentRef);
  $app.save(ledger);

  return e.json(200, { status: 'recorded', orderId: order.getString('order_id'), paymentRef: body.paymentRef });
});

onRecordAfterUpdateSuccess((e) => {
  const webhookUrl = $os.getenv('N8N_WEBHOOK_URL');
  if (!webhookUrl) return;

  const currentStatus = e.record.getString('assembly_status') || e.record.getString('status');
  const prevStatus = e.record.original()?.getString('assembly_status') || e.record.original()?.getString('status');
  if (!currentStatus || currentStatus === prevStatus) return;

  const eventName = currentStatus === 'In Progress'
    ? 'transit_started'
    : currentStatus === 'Completed'
      ? 'job_completed'
      : '';
  if (!eventName) return;

  try {
    $http.send({
      url: webhookUrl,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: eventName,
        timestamp: new Date().toISOString(),
        data: {
          orderId: e.record.getString('order_id'),
          customerName: e.record.getString('customer_name'),
          customerPhone: e.record.getString('customer_phone'),
          carpenterName: e.record.getString('assigned_carpenter_name'),
        },
      }),
      timeout: 5,
    });
  } catch {
    // Non-blocking webhook dispatch
  }
}, 'orders');
