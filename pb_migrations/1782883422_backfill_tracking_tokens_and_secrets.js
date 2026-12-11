/// <reference path="../pb_data/types.d.ts" />
/* global $security */

migrate((app) => {
  const orders = app.findRecordsByFilter('orders', 'id != ""', '-created', 5000, 0);
  let secretsCol = null;
  try {
    secretsCol = app.findCollectionByNameOrId('order_secrets');
  } catch {
    secretsCol = null;
  }

  for (const order of orders) {
    let dirty = false;

    if (!order.getString('tracking_token')) {
      order.set('tracking_token', $security.randomString(24));
      dirty = true;
    }

    const legacyOtp = order.getString('otp');
    const legacyPin = order.getString('tech_access_pin');
    if ((legacyOtp || legacyPin) && secretsCol) {
      const orderId = order.getString('order_id') || order.id;
      let secret = null;
      try {
        secret = app.findFirstRecordByFilter('order_secrets', 'order_id = {:orderId}', { orderId });
      } catch {
        secret = new Record(secretsCol);
        secret.set('order_id', orderId);
      }
      if (legacyOtp && !secret.getString('otp')) secret.set('otp', legacyOtp);
      if (legacyPin && !secret.getString('tech_access_pin')) secret.set('tech_access_pin', legacyPin);
      app.save(secret);

      order.set('otp', '');
      order.set('tech_access_pin', '');
      dirty = true;
    }

    if (dirty) {
      app.save(order);
    }
  }
}, () => {
  // Non-destructive backfill
});
