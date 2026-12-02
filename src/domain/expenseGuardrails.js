export const EXPENSE_RATE_CARD = Object.freeze({
  'Hardware Purchased': 2500,
  'Wall Mounting Kit': 1500,
  'Travel Allowance': 800,
  'Parking / Toll': 500,
  Other: 1000,
});

export const RECEIPT_REQUIRED_THRESHOLD = 500;

export function validateExpenseClaim({ type, amount, notes, receipt, paidBy = 'Company' } = {}) {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { valid: false, error: 'Enter a valid positive amount.' };
  }
  if (!String(notes || '').trim()) {
    return { valid: false, error: 'Please provide notes explaining the extra charge.' };
  }
  if (!['Company', 'Customer'].includes(paidBy)) {
    return { valid: false, error: 'Payer must be Company or Customer.' };
  }

  const maxAllowed = EXPENSE_RATE_CARD[type] ?? EXPENSE_RATE_CARD.Other;
  if (numericAmount > maxAllowed) {
    return {
      valid: false,
      error: `${type || 'Expense'} exceeds the ₹${maxAllowed} rate-card limit.`,
    };
  }

  if (numericAmount > RECEIPT_REQUIRED_THRESHOLD && !receipt) {
    return {
      valid: false,
      error: `A receipt photo is required for claims above ₹${RECEIPT_REQUIRED_THRESHOLD}.`,
    };
  }

  return { valid: true, amount: numericAmount, maxAllowed };
}

export function buildUpiPaymentLink({
  pa = 'timberflow@upi',
  pn = 'TimberFlow Assembly',
  am,
  tn = 'Furniture Assembly',
  tr,
} = {}) {
  const amount = Number(am || 0);
  if (!Number.isFinite(amount) || amount <= 0) return '';
  const params = new URLSearchParams({
    pa,
    pn,
    am: amount.toFixed(2),
    cu: 'INR',
    tn: String(tn).slice(0, 50),
  });
  if (tr) params.set('tr', String(tr));
  return `upi://pay?${params.toString()}`;
}
