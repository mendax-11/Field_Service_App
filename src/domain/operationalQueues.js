const CLOSED_STATES = new Set(['Completed', 'Cancelled']);
const IST_OFFSET_MS = 330 * 60 * 1000;

function istDateOnly(value) {
  if (!value) return null;
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const date = new Date(`${raw}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  const ist = new Date(parsed.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
}

export function getOperationalQueues(orders = [], now = new Date()) {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const today = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()));
  const queues = {
    unassigned: [],
    slaRisk: [],
    rejected: [],
    replacementHold: [],
    paymentPending: [],
  };

  for (const order of orders) {
    const status = order.jobStatus || order.status || 'Unassigned';
    const paymentStatus = order.paymentStatus || order.payment_status || '';
    const replacement = order.damageReport || order.damage_report || order.replacementRequest || order.replacement_request;
    const promiseDate = istDateOnly(order.promiseDate || order.promise_date);

    if (status === 'Unassigned') queues.unassigned.push(order);
    if (status === 'Rejected') queues.rejected.push(order);
    if (status === 'Replacement Hold' || status === 'On Hold - Parts Requested' || replacement?.status === 'Pending' || replacement?.status === 'Requested') queues.replacementHold.push(order);
    if (!CLOSED_STATES.has(status) && promiseDate && promiseDate <= today) queues.slaRisk.push(order);
    if (status === 'Completed' && paymentStatus && !['Paid', 'Collected on-site'].includes(paymentStatus)) queues.paymentPending.push(order);
  }

  return queues;
}
