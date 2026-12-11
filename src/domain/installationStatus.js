export const INSTALLATION_STATES = Object.freeze([
  'Unassigned',
  'Assigned',
  'Accepted',
  'Rejected',
  'In Progress',
  'Awaiting Verification',
  'Replacement Hold',
  'Completed',
  'Cancelled',
]);

const STATUS_ALIASES = {
  'On Hold - Parts Requested': 'Replacement Hold',
};

export function normalizeInstallationState(status) {
  const raw = String(status || 'Unassigned').trim();
  return STATUS_ALIASES[raw] || raw;
}

const TRANSITIONS = {
  Unassigned: ['Assigned', 'Cancelled'],
  Assigned: ['Accepted', 'Rejected', 'Replacement Hold', 'Cancelled'],
  Accepted: ['In Progress', 'Rejected', 'Replacement Hold', 'Cancelled'],
  Rejected: ['Assigned', 'Cancelled'],
  'In Progress': ['Awaiting Verification', 'Completed', 'Replacement Hold', 'Cancelled'],
  'Awaiting Verification': ['Completed', 'Replacement Hold'],
  'Replacement Hold': ['Assigned', 'In Progress', 'Cancelled'],
  Completed: [],
  Cancelled: [],
};

export function canTransitionInstallation(from, to) {
  const normalizedFrom = normalizeInstallationState(from);
  const normalizedTo = normalizeInstallationState(to);
  return INSTALLATION_STATES.includes(normalizedFrom)
    && INSTALLATION_STATES.includes(normalizedTo)
    && TRANSITIONS[normalizedFrom]?.includes(normalizedTo) === true;
}

export function validateInstallationTransition(from, to, context = {}) {
  const normalizedFrom = normalizeInstallationState(from);
  const normalizedTo = normalizeInstallationState(to);
  if (!canTransitionInstallation(normalizedFrom, normalizedTo)) {
    throw new Error(`Invalid installation transition: ${from} -> ${to}`);
  }

  if (normalizedTo === 'Completed' && context.otpVerified !== true) {
    throw new Error('Customer verification is required before completion');
  }

  return true;
}
