import assert from 'node:assert/strict';
import test from 'node:test';

import { allocateOrders } from '../src/domain/routing.js';

test('does not fall back to out-of-pincode carpenters when no carpenter covers the pincode', () => {
  const orders = [
    { orderId: 'AMZ-1', pincode: '560001', deliveryStatus: 'Delivered', jobStatus: 'Unassigned', payout: 800 },
  ];
  const carpenters = [
    { id: 'c1', name: 'Delhi Tech', pincodes: ['110001'], rank: 'Expert', qualityScore: 100, maxActiveJobs: 3 },
  ];

  const { updatedOrders, allocatedCount, uncoveredCount } = allocateOrders(orders, carpenters);
  assert.equal(allocatedCount, 0);
  assert.equal(uncoveredCount, 1);
  assert.equal(updatedOrders[0].jobStatus, 'Unassigned');
  assert.match(updatedOrders[0].allocationFailureReason, /560001/);
});

test('prevents double-booking the same technician in the same time slot', () => {
  const orders = [
    { orderId: 'AMZ-1', pincode: '400001', deliveryStatus: 'Delivered', jobStatus: 'Assigned', assignedCarpenter: 'Tech A', promiseDate: '2026-12-03', slotWindow: '10:00-13:00', payout: 500 },
    { orderId: 'AMZ-2', pincode: '400001', deliveryStatus: 'Delivered', jobStatus: 'Unassigned', promiseDate: '2026-12-03', slotWindow: '10:00-13:00', payout: 500 },
  ];
  const carpenters = [
    { id: 'c1', name: 'Tech A', pincodes: ['400001'], rank: 'Expert', qualityScore: 100, maxActiveJobs: 3 },
  ];

  const { updatedOrders, allocatedCount } = allocateOrders(orders, carpenters);
  assert.equal(allocatedCount, 0);
  assert.equal(updatedOrders[1].jobStatus, 'Unassigned');
});
