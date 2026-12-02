/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const orders = app.findCollectionByNameOrId('orders');
  const existingFields = new Set(orders.fields.map((f) => f.name));

  if (!existingFields.has('version')) {
    orders.fields.add(new NumberField({ name: 'version' }));
  }
  if (!existingFields.has('lat')) {
    orders.fields.add(new NumberField({ name: 'lat' }));
  }
  if (!existingFields.has('lng')) {
    orders.fields.add(new NumberField({ name: 'lng' }));
  }
  if (!existingFields.has('slot_window')) {
    orders.fields.add(new TextField({ name: 'slot_window' }));
  }
  if (!existingFields.has('tracking_token')) {
    orders.fields.add(new TextField({ name: 'tracking_token' }));
  }
  if (!existingFields.has('media_files')) {
    orders.fields.add(new FileField({
      name: 'media_files',
      maxSelect: 20,
      maxSize: 5242880,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    }));
  }
  app.save(orders);

  const staffOrCarpenter = '@request.auth.id != "" && (@request.auth.role = "Super Admin" || @request.auth.role = "Dispatcher" || @request.auth.role = "Inventory Manager" || @request.auth.role = "Customer Support" || @request.auth.role = "Carpenter")';
  const staffOnly = '@request.auth.id != "" && (@request.auth.role = "Super Admin" || @request.auth.role = "Dispatcher" || @request.auth.role = "Inventory Manager" || @request.auth.role = "Customer Support")';

  const ensureCollection = (name, fields, rules = {}) => {
    try {
      app.findCollectionByNameOrId(name);
      return;
    } catch {
      const col = new Collection({
        type: 'base',
        name,
        fields,
        listRule: rules.listRule ?? staffOrCarpenter,
        viewRule: rules.viewRule ?? staffOrCarpenter,
        createRule: rules.createRule ?? staffOrCarpenter,
        updateRule: rules.updateRule ?? staffOnly,
        deleteRule: rules.deleteRule ?? '@request.auth.role = "Super Admin"',
      });
      app.save(col);
    }
  };

  ensureCollection('replacement_tickets', [
    new TextField({ name: 'order_id', required: true }),
    new TextField({ name: 'part_name', required: true }),
    new TextField({ name: 'notes' }),
    new TextField({ name: 'status', required: true }),
    new NumberField({ name: 'round' }),
    new TextField({ name: 'awb_number' }),
    new TextField({ name: 'courier' }),
    new JSONField({ name: 'photos' }),
    new TextField({ name: 'requested_by' }),
    new TextField({ name: 'resolved_by' }),
  ]);

  ensureCollection('expense_claims', [
    new TextField({ name: 'order_id', required: true }),
    new TextField({ name: 'claim_type', required: true }),
    new NumberField({ name: 'amount', required: true }),
    new TextField({ name: 'notes' }),
    new TextField({ name: 'status', required: true }),
    new TextField({ name: 'paid_by' }),
    new BoolField({ name: 'customer_approved' }),
    new TextField({ name: 'receipt_data' }),
    new TextField({ name: 'requested_by' }),
    new TextField({ name: 'resolved_by' }),
    new TextField({ name: 'ledger_entry_id' }),
  ]);

  ensureCollection('client_errors', [
    new TextField({ name: 'message', required: true }),
    new TextField({ name: 'stack' }),
    new TextField({ name: 'component_stack' }),
    new TextField({ name: 'user_role' }),
    new TextField({ name: 'url' }),
    new TextField({ name: 'timestamp' }),
  ], {
    listRule: '@request.auth.role = "Super Admin"',
    viewRule: '@request.auth.role = "Super Admin"',
    createRule: '@request.auth.id != ""',
    updateRule: '@request.auth.role = "Super Admin"',
  });
}, (app) => {
  for (const name of ['replacement_tickets', 'expense_claims', 'client_errors']) {
    try {
      const col = app.findCollectionByNameOrId(name);
      if (col) app.delete(col);
    } catch {
      // ignore if absent
    }
  }
});
