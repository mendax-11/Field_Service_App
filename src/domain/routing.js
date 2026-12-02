const RANK_SCORE = { Expert: 3, Intermediate: 2, Apprentice: 1 };
const CLOSED_STATES = new Set(['Completed', 'Cancelled']);

export function haversineKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some(v => v === null || v === undefined || Number.isNaN(Number(v)))) {
    return null;
  }
  const toRad = deg => (Number(deg) * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLng = toRad(Number(lng2) - Number(lng1));
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isOrderActive(order) {
  const status = order.jobStatus || order.status || 'Unassigned';
  return !CLOSED_STATES.has(status) && !order.archived && !order.is_archived;
}

export function allocateOrders(orders = [], carpenters = [], { maxActiveJobs = 3, now = new Date() } = {}) {
  const todayStr = now.toISOString();
  const activeWorkloads = new Map();
  const activeSlots = new Map();

  carpenters.forEach((c) => {
    const activeForTech = orders.filter(o => o.assignedCarpenter === c.name && isOrderActive(o));
    activeWorkloads.set(c.name, activeForTech.length);
    activeSlots.set(
      c.name,
      new Set(activeForTech.map(o => `${String(o.promiseDate || o.promise_date || '').slice(0, 10)}|${o.slotWindow || o.slot_window || ''}`).filter(k => !k.endsWith('|')))
    );
  });

  let allocatedCount = 0;
  let uncoveredCount = 0;

  const updatedOrders = orders.map((order) => {
    const deliveryStatus = order.deliveryStatus || order.delivery_status || '';
    const jobStatus = order.jobStatus || order.status || '';
    const isAssignable = !order.archived
      && !order.is_archived
      && !order.assignmentHold
      && !order.assignment_hold
      && deliveryStatus !== 'Cancelled'
      && deliveryStatus === 'Delivered'
      && jobStatus !== 'Completed';

    if (!isAssignable || (jobStatus !== 'Unassigned' && order.assignedCarpenter)) {
      return order;
    }

    const orderPincode = String(order.pincode || '').trim();
    const matchingCarpenters = carpenters.filter(
      c => Array.isArray(c.pincodes) && orderPincode && c.pincodes.map(p => String(p).trim()).includes(orderPincode)
    );

    if (matchingCarpenters.length === 0) {
      uncoveredCount += 1;
      return {
        ...order,
        allocationFailureReason: orderPincode
          ? `No technician coverage for pincode ${orderPincode}`
          : 'Missing order pincode',
      };
    }

    const orderPayout = Number(order.payout || order.assembly_payout || 0);
    const minRankNeeded = orderPayout >= 1000 ? 'Expert' : orderPayout >= 600 ? 'Intermediate' : 'Apprentice';
    const minScore = RANK_SCORE[minRankNeeded] || 1;

    const eligibleCarpenters = matchingCarpenters.filter(c => (RANK_SCORE[c.rank] || 1) >= minScore);
    const candidatePool = eligibleCarpenters.length > 0 ? eligibleCarpenters : matchingCarpenters;

    const orderSlotKey = `${String(order.promiseDate || order.promise_date || '').slice(0, 10)}|${order.slotWindow || order.slot_window || ''}`;
    const hasSlot = !orderSlotKey.endsWith('|');

    const underCapacity = candidatePool.filter((c) => {
      const limit = Number(c.maxActiveJobs ?? c.max_active_jobs ?? maxActiveJobs);
      const active = activeWorkloads.get(c.name) || 0;
      const slotBusy = hasSlot && activeSlots.get(c.name)?.has(orderSlotKey);
      return active < limit && !slotBusy;
    });

    if (underCapacity.length === 0) {
      return {
        ...order,
        allocationFailureReason: 'All eligible technicians in pincode are at capacity or slot-booked',
      };
    }

    const scored = underCapacity.map((c) => {
      const qs = Number(c.qualityScore || 100);
      const limit = Number(c.maxActiveJobs ?? c.max_active_jobs ?? maxActiveJobs);
      const active = activeWorkloads.get(c.name) || 0;
      const qualityPoints = qs / 2;
      const capacityPoints = (limit - active) * 10;
      const rankPoints = c.rank === 'Expert' ? 15 : c.rank === 'Intermediate' ? 10 : 5;
      const distanceKm = haversineKm(c.lat, c.lng, order.lat, order.lng);
      const distancePenalty = distanceKm !== null ? Math.min(25, distanceKm) : 0;
      const totalScore = qualityPoints + capacityPoints + rankPoints - distancePenalty;

      return {
        carpenter: c,
        totalScore,
        breakdown: `Quality: ${qs} (+${qualityPoints}pts) | Capacity: ${limit - active} spare (+${capacityPoints}pts) | Rank: ${c.rank} (+${rankPoints}pts)${distanceKm !== null ? ` | Dist: ${distanceKm.toFixed(1)}km (-${distancePenalty.toFixed(1)}pts)` : ''} | Total = ${totalScore.toFixed(1)}`,
      };
    });

    scored.sort((a, b) => b.totalScore - a.totalScore);
    const winner = scored[0];
    if (!winner) return order;

    const best = winner.carpenter;
    activeWorkloads.set(best.name, (activeWorkloads.get(best.name) || 0) + 1);
    if (hasSlot) activeSlots.get(best.name)?.add(orderSlotKey);
    allocatedCount += 1;

    return {
      ...order,
      assignedCarpenter: best.name,
      assignedCarpenterId: best.id,
      assigned_carpenter_name: best.name,
      assigned_carpenter_id: best.id,
      assignmentHold: false,
      assignment_hold: false,
      allocationFailureReason: '',
      jobStatus: 'Assigned',
      assignedDate: todayStr,
      auditLogs: [
        ...(order.auditLogs || []),
        {
          timestamp: todayStr,
          action: 'Carpenter Assigned (Auto-Weighted)',
          user: 'Auto-Allocation Engine',
          comments: `Assigned to ${best.name} based on Weighted Score: [${winner.breakdown}]`,
        },
      ],
    };
  });

  return { updatedOrders, allocatedCount, uncoveredCount };
}
