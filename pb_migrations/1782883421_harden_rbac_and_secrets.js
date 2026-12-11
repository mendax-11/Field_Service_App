/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const staff = '(@request.auth.role = "Super Admin" || @request.auth.role = "Dispatcher" || @request.auth.role = "Inventory Manager" || @request.auth.role = "Customer Support")';
  const authStaff = `@request.auth.id != "" && ${staff}`;

  const tighten = (name, rules) => {
    try {
      const col = app.findCollectionByNameOrId(name);
      if (rules.listRule !== undefined) col.listRule = rules.listRule;
      if (rules.viewRule !== undefined) col.viewRule = rules.viewRule;
      if (rules.createRule !== undefined) col.createRule = rules.createRule;
      if (rules.updateRule !== undefined) col.updateRule = rules.updateRule;
      app.save(col);
    } catch {
      // ignore if collection is absent
    }
  };

  tighten('payout_ledger', {
    listRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && technician_id = @request.auth.id)`,
    viewRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && technician_id = @request.auth.id)`,
    createRule: authStaff,
    updateRule: authStaff,
  });

  tighten('installations', {
    listRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && assigned_technician_id = @request.auth.id)`,
    viewRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && assigned_technician_id = @request.auth.id)`,
    createRule: authStaff,
    updateRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && assigned_technician_id = @request.auth.id)`,
  });

  tighten('assignments', {
    listRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && technician_id = @request.auth.id)`,
    viewRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && technician_id = @request.auth.id)`,
    createRule: authStaff,
    updateRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && technician_id = @request.auth.id)`,
  });

  tighten('audit_events', {
    listRule: authStaff,
    viewRule: authStaff,
    createRule: `@request.auth.id != "" && (${staff} || @request.auth.role = "Carpenter")`,
    updateRule: authStaff,
  });

  tighten('replacement_tickets', {
    listRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && requested_by = @request.auth.name)`,
    viewRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && requested_by = @request.auth.name)`,
    updateRule: authStaff,
  });

  tighten('expense_claims', {
    listRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && requested_by = @request.auth.name)`,
    viewRule: `${authStaff} || (@request.auth.id != "" && @request.auth.role = "Carpenter" && requested_by = @request.auth.name)`,
    updateRule: authStaff,
  });

  try {
    app.findCollectionByNameOrId('order_secrets');
  } catch {
    const orderSecrets = new Collection({
      type: 'base',
      name: 'order_secrets',
      fields: [
        new TextField({ name: 'order_id', required: true }),
        new TextField({ name: 'otp' }),
        new TextField({ name: 'tech_access_pin' }),
        new NumberField({ name: 'otp_attempts' }),
        new NumberField({ name: 'pin_attempts' }),
      ],
      listRule: '@request.auth.id != "" && (@request.auth.role = "Super Admin" || @request.auth.role = "Dispatcher")',
      viewRule: '@request.auth.id != "" && (@request.auth.role = "Super Admin" || @request.auth.role = "Dispatcher")',
      createRule: '@request.auth.id != "" && (@request.auth.role = "Super Admin" || @request.auth.role = "Dispatcher")',
      updateRule: '@request.auth.id != "" && (@request.auth.role = "Super Admin" || @request.auth.role = "Dispatcher")',
      deleteRule: '@request.auth.role = "Super Admin"',
    });
    app.save(orderSecrets);
  }
}, (app) => {
  try {
    const col = app.findCollectionByNameOrId('order_secrets');
    if (col) app.delete(col);
  } catch {
    // ignore
  }
});
