/// <reference path="../pb_data/types.d.ts" />
/* global routerAdd, DynamicModel, Record, $app, $os */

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
  order.set('otp', otp);
  order.set('otp_sent', true);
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

  const expected = String(order.getString('otp') || '').trim();
  const provided = String(body.otp || '').trim();
  if (!expected || expected !== provided) {
    return e.json(400, { verified: false, error: 'Incorrect verification code' });
  }

  order.set('otp_verified', true);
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

  const fullName = String(order.getString('assigned_carpenter_name') || '');
  const firstName = fullName ? fullName.split(' ')[0] : 'Your Technician';

  return e.json(200, {
    orderId: order.getString('order_id'),
    platform: order.getString('platform'),
    jobStatus: order.getString('assembly_status') || order.getString('status') || 'Unassigned',
    deliveryStatus: order.getString('delivery_status') || 'Pending',
    promiseDate: order.getString('promise_date') || '',
    assignedCarpenter: firstName,
    photos: order.get('photos') || { before: null, after: null },
    productReviewLink: order.getString('product_review_link') || '',
    sellerReviewLink: order.getString('seller_review_link') || '',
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

  const expectedPin = String(order.getString('tech_access_pin') || '').trim();
  const providedPin = String(body.pin || '').trim();
  if (!expectedPin || expectedPin !== providedPin) {
    return e.json(403, { error: 'Invalid verification PIN' });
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
  const configuredSecret = $os.getenv('TIMBERFLOW_PAYMENT_WEBHOOK_SECRET');
  if (configuredSecret) {
    const provided = e.request.header.get('X-Webhook-Secret');
    if (provided !== configuredSecret) {
      return e.json(401, { error: 'Invalid webhook secret' });
    }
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
