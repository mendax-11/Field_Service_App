import assert from 'node:assert/strict';
import test from 'node:test';

import { buildUpiPaymentLink, validateExpenseClaim } from '../src/domain/expenseGuardrails.js';

test('rejects claims exceeding the rate-card limit', () => {
  const result = validateExpenseClaim({
    type: 'Travel Allowance',
    amount: 1200,
    notes: 'Long distance cab',
    receipt: 'data:image/png;base64,abc',
  });
  assert.equal(result.valid, false);
  assert.match(result.error, /800/);
});

test('requires a receipt photo above ₹500', () => {
  const result = validateExpenseClaim({
    type: 'Hardware Purchased',
    amount: 750,
    notes: 'Heavy duty wall anchors',
    receipt: '',
  });
  assert.equal(result.valid, false);
  assert.match(result.error, /receipt/i);
});

test('accepts a valid customer-paid claim with receipt', () => {
  const result = validateExpenseClaim({
    type: 'Hardware Purchased',
    amount: 750,
    notes: 'Heavy duty wall anchors',
    receipt: 'data:image/png;base64,abc',
    paidBy: 'Customer',
  });
  assert.equal(result.valid, true);
});

test('builds a valid INR UPI payment link', () => {
  const link = buildUpiPaymentLink({ am: 1500, tr: 'AMZ-1001', tn: 'Assembly AMZ-1001' });
  assert.match(link, /^upi:\/\/pay\?/);
  assert.match(link, /am=1500\.00/);
  assert.match(link, /cu=INR/);
});

test('routes customer pay UPI link directly to carpenter VPA when provided', () => {
  const link = buildUpiPaymentLink({
    pa: 'ramesh@okicici',
    pn: 'Ramesh Kumar',
    am: 900,
    tr: 'FLP-2002',
  });
  assert.match(link, /pa=ramesh%40okicici/);
  assert.match(link, /am=900\.00/);
});
