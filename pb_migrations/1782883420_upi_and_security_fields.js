/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  const existingUserFields = new Set(users.fields.map((f) => f.name));
  if (!existingUserFields.has('upi_id')) {
    users.fields.add(new TextField({ name: 'upi_id' }));
    app.save(users);
  }

  const orders = app.findCollectionByNameOrId('orders');
  const existingOrderFields = new Set(orders.fields.map((f) => f.name));
  if (!existingOrderFields.has('otp_attempts')) {
    orders.fields.add(new NumberField({ name: 'otp_attempts' }));
  }
  if (!existingOrderFields.has('pin_attempts')) {
    orders.fields.add(new NumberField({ name: 'pin_attempts' }));
  }
  app.save(orders);
}, (app) => {
  try {
    const users = app.findCollectionByNameOrId('users');
    users.fields.removeByName('upi_id');
    app.save(users);
  } catch {
    // ignore
  }
  try {
    const orders = app.findCollectionByNameOrId('orders');
    orders.fields.removeByName('otp_attempts');
    orders.fields.removeByName('pin_attempts');
    app.save(orders);
  } catch {
    // ignore
  }
});
