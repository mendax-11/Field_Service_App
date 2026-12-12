// src/components/CustomerPortal.jsx
import { useState, useEffect } from 'react';
import './CustomerPortal.css';
import { updateOrder, triggerN8nWebhook, pb, mapRecordToOrder, fsaQueries, normalizeOrder, fetchPublicOrderTracking, reschedulePublicOrder, escapePocketBaseFilterString } from '../utils/stateManager';
import { useQuery } from '@tanstack/react-query';

import { ClipboardList, CheckCircle, Clock, Truck, AlertTriangle, Package, MapPin, Star, ExternalLink, Phone } from 'lucide-react';

const STATUS_STEPS = [
  { key: 'ordered',    label: 'Order Received',   icon: Package },
  { key: 'delivered',  label: 'Item Delivered',    icon: Truck },
  { key: 'assigned',   label: 'Tech Assigned',     icon: ClipboardList },
  { key: 'in_progress',label: 'Assembly Started',  icon: Clock },
  { key: 'completed',  label: 'Job Complete',       icon: CheckCircle },
];

function getStepIndex(order) {
  const s = (order.jobStatus || order.status || '').toLowerCase();
  if (s === 'completed') return 4;
  if (s === 'in progress') return 3;
  if (s === 'assigned') return 2;
  if (order.deliveryStatus === 'Delivered') return 1;
  return 0;
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch { return iso; }
}

function maskName(name) {
  if (!name) return 'Your Technician';
  const parts = name.split(' ');
  return parts[0]; // First name only — PII-safe
}

export default function CustomerPortal({ orderId }) {
  const [order, setOrder] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [rated, setRated] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleSlot, setRescheduleSlot] = useState('09:00-12:00');
  const [rescheduleFeedback, setRescheduleFeedback] = useState('');
  const [rescheduling, setRescheduling] = useState(false);
  const [selfUpiInput, setSelfUpiInput] = useState('');
  const [selfUpiSaved, setSelfUpiSaved] = useState(false);
  const [trackingToken] = useState(() => new URLSearchParams(window.location.search).get('token') || '');
  const { data: ordersData } = useQuery(fsaQueries.orders.all(1, 500));
  const { data: carpentersData = { items: [] } } = useQuery(fsaQueries.carpenters.all(1, 200));

  useEffect(() => {
    let active = true;
    let unsubscribeFn = null;

    const fetchOrder = async () => {
      let localFound = null;
      // 1. Try local cache first to display instantly
      if (ordersData?.items) {
        localFound = ordersData.items.map(normalizeOrder).find(
          o => o.orderId?.toLowerCase() === orderId?.toLowerCase() ||
               o.order_id?.toLowerCase() === orderId?.toLowerCase()
        );
        if (localFound && active) {
          setOrder(localFound);
          setNotFound(false);
        }
      }

      // 2. Try PII-safe public tracking endpoint first (works without auth)
      const publicTrack = await fetchPublicOrderTracking(orderId, trackingToken);
      if (publicTrack && active) {
        setOrder(normalizeOrder(publicTrack));
        setNotFound(false);
        return;
      }

      // 3. Query PocketBase directly for the single order (when authenticated)
      try {
        const record = await pb.collection('orders').getFirstListItem(`order_id="${escapePocketBaseFilterString(orderId)}"`, { 
          expand: 'assigned_carpenter',
          $autoCancel: false 
        });
        
        if (record && active) {
          const mapped = mapRecordToOrder(record);
          setOrder(mapped);
          setNotFound(false);

          // 3. Subscribe to real-time updates for only this record ID
          try {
            unsubscribeFn = await pb.collection('orders').subscribe(record.id, async (e) => {
              if (e.action === 'update' && active) {
                // Fetch full record to get expanded carpenter fields
                try {
                  const fullRecord = await pb.collection('orders').getOne(record.id, { 
                    expand: 'assigned_carpenter',
                    $autoCancel: false 
                  });
                  if (active) {
                    setOrder(mapRecordToOrder(fullRecord));
                  }
                } catch (err) {
                  if (active) {
                    setOrder(mapRecordToOrder(e.record));
                  }
                }
              }
            });
          } catch (subErr) {
            console.warn('[CustomerPortal] PocketBase subscription failed:', subErr);
          }
        }
      } catch (err) {
        console.warn('[CustomerPortal] PocketBase fetch failed:', err);
        // If not found locally either, set notFound
        if (!localFound && active) {
          setNotFound(true);
        }
      }
    };

    fetchOrder();

    // Listen to local changes (e.g. if updated on same browser/tab session)
    const handleStorageUpdate = () => {
      if (ordersData?.items) {
        const localFound = ordersData.items.map(normalizeOrder).find(
          o => o.orderId?.toLowerCase() === orderId?.toLowerCase() ||
               o.order_id?.toLowerCase() === orderId?.toLowerCase()
        );
        if (localFound && active) {
          setOrder(localFound);
          setNotFound(false);
        }
      }
    };
    window.addEventListener('fsa_storage_update', handleStorageUpdate);

    return () => {
      active = false;
      window.removeEventListener('fsa_storage_update', handleStorageUpdate);
      if (unsubscribeFn) {
        unsubscribeFn();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  if (notFound) {
    return (
      <div className="cp-wrapper">
        <div className="cp-card cp-notfound">
          <div className="cp-notfound-icon"><AlertTriangle size={40} /></div>
          <h2>Order Not Found</h2>
          <p>We couldn't find order <strong>{orderId}</strong>. Please check your tracking ID or contact support.</p>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="cp-wrapper">
        <div className="cp-card">
          <div className="cp-loading">
            <div className="cp-spinner"></div>
            <p>Loading your order...</p>
          </div>
        </div>
      </div>
    );
  }

  const stepIndex = getStepIndex(order);
  const isCompleted = stepIndex === 4;
  const techName = maskName(order.assignedCarpenter || order.assigned_carpenter);
  const matchedCarpenter = (carpentersData?.items || []).find(
    (c) =>
      (order.assignedCarpenterId && c.id === order.assignedCarpenterId) ||
      (order.assignedCarpenter && c.name?.toLowerCase() === order.assignedCarpenter.toLowerCase())
  );
  const rawTechPhone =
    order.assignedCarpenterPhone ||
    order.assigned_carpenter_phone ||
    order.expand?.assigned_carpenter?.phone ||
    matchedCarpenter?.phone ||
    '';
  const cleanTechPhone = String(rawTechPhone).replace(/[^0-9+]/g, '');
  const canCallTechnician =
    !isCompleted &&
    Boolean(cleanTechPhone) &&
    ['assigned', 'in progress'].includes((order.jobStatus || order.status || '').toLowerCase());
  const hasGps = order.gpsCoords && order.gpsCoords.lat && order.gpsCoords.lng;
  const afterPhotos = Array.isArray(order.photos?.after)
    ? order.photos.after.filter(Boolean)
    : (order.photos?.after ? [order.photos.after] : []);
  const completionProofPhoto = afterPhotos[0] || '';

  const handleRate = (stars) => {
    setRating(stars);
    setRated(true);

    const oldLogs = order.auditLogs || order.audit_logs || [];
    updateOrder(order.orderId, {
      rating: stars,
      auditLogs: [
        ...oldLogs,
        {
          timestamp: new Date().toISOString(),
          action: 'Customer Rated Job',
          user: 'Customer',
          comments: `Customer rated the assembly experience: ${stars} Stars.`
        }
      ]
    });

    triggerN8nWebhook('customer_rated', {
      orderId: order.orderId,
      customerName: order.customerName,
      customerPhone: order.customerPhone || '',
      rating: stars
    });
  };

  return (
    <div className="cp-wrapper">
      {/* Header */}
      <header className="cp-header">
        <div className="cp-header-brand">
          <div className="cp-header-icon"><ClipboardList size={20} /></div>
          <div>
            <h1>TimberFlow</h1>
            <span>Order Tracking</span>
          </div>
        </div>
        <div className={`cp-status-badge ${isCompleted ? 'completed' : 'active'}`}>
          {isCompleted ? '✓ Completed' : '● In Progress'}
        </div>
      </header>

      <main className="cp-main">
        {/* Replacement Hold Banner */}
        {(order.jobStatus === 'Replacement Hold' || order.jobStatus === 'On Hold - Parts Requested') && (
          <div style={{
            backgroundColor: 'rgba(245, 158, 11, 0.14)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            borderRadius: '10px',
            padding: '12px',
            marginBottom: '16px',
            color: '#fde68a',
            fontSize: '0.85rem',
          }}>
            <strong>Waiting for Replacement Part:</strong> Our team has flagged a damaged/missing part and is dispatching a replacement before scheduling your return visit.
          </div>
        )}

        {order.slotWindow && (
          <div style={{
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid rgba(16, 185, 129, 0.25)',
            borderRadius: '10px',
            padding: '10px 12px',
            marginBottom: '16px',
            color: '#a7f3d0',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}>
            <Clock size={14} />
            <span>Scheduled Visit Slot: <strong>{order.slotWindow}</strong></span>
          </div>
        )}

        {!['in progress', 'completed', 'cancelled'].includes(String(order.jobStatus || order.status || '').toLowerCase()) && (
          <div className="cp-card" style={{ marginBottom: '16px', padding: '14px' }}>
            <div style={{ fontSize: '0.85rem', fontWeight: 700, marginBottom: '8px' }}>
              Need a Different Visit Slot?
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setRescheduling(true);
                setRescheduleFeedback('');
                const res = await reschedulePublicOrder(order.orderId || orderId, {
                  promiseDate: rescheduleDate,
                  slotWindow: rescheduleSlot,
                  trackingToken,
                });
                setRescheduling(false);
                if (res.rescheduled) {
                  setOrder(prev => ({ ...prev, promiseDate: res.promiseDate, slotWindow: res.slotWindow }));
                  setRescheduleFeedback(`Visit rescheduled to ${res.promiseDate} (${res.slotWindow}).`);
                } else {
                  setRescheduleFeedback(res.error || 'Could not reschedule.');
                }
              }}
              style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}
            >
              <input
                type="date"
                required
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
                style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(15,23,42,0.7)', color: '#f8fafc', fontSize: '0.8rem' }}
              />
              <select
                value={rescheduleSlot}
                onChange={(e) => setRescheduleSlot(e.target.value)}
                style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(15,23,42,0.7)', color: '#f8fafc', fontSize: '0.8rem' }}
              >
                <option value="09:00-12:00">09:00 – 12:00</option>
                <option value="12:00-15:00">12:00 – 15:00</option>
                <option value="15:00-18:00">15:00 – 18:00</option>
                <option value="18:00-21:00">18:00 – 21:00</option>
              </select>
              <button
                type="submit"
                disabled={rescheduling}
                style={{ padding: '6px 12px', borderRadius: '6px', border: 'none', background: '#3b82f6', color: '#fff', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
              >
                {rescheduling ? 'Saving...' : 'Update Slot'}
              </button>
            </form>
            {rescheduleFeedback && (
              <div style={{ marginTop: '8px', fontSize: '0.78rem', color: '#93c5fd' }}>
                {rescheduleFeedback}
              </div>
            )}
          </div>
        )}

        {/* Mock SMS Notification Banner simulation for customer */}
        {order.otpSent && !order.otpVerified && (
          <div className="mock-notification-banner" style={{
            backgroundColor: 'rgba(59, 130, 246, 0.1)',
            border: '1px solid rgba(59, 130, 246, 0.2)',
            borderRadius: '8px',
            padding: '12px',
            marginBottom: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--color-primary, #3b82f6)' }}>
              <Clock size={14} />
              <strong style={{ fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Mock SMS Received</strong>
            </div>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-light, #f8fafc)', lineHeight: '1.4' }}>
              "Dear {order.customerName || 'Customer'}, your TimberFlow assembly verification code is <strong style={{ color: 'var(--color-warning, #f59e0b)', fontSize: '0.95rem' }}>{order.otp}</strong>. Please share this with your technician."
            </p>
          </div>
        )}

        {/* Order Summary Card */}
        <div className="cp-card cp-summary-card">
          <div className="cp-summary-row">
            <div className="cp-summary-item">
              <span className="cp-label">Order ID</span>
              <span className="cp-value cp-order-id">{order.orderId || order.order_id}</span>
            </div>
            <div className="cp-summary-item">
              <span className="cp-label">Product SKU</span>
              <span className="cp-value">{order.sku || order.product_sku || '—'}</span>
            </div>
          </div>
          <div className="cp-summary-row">
            <div className="cp-summary-item">
              <span className="cp-label">Promise Date</span>
              <span className="cp-value">{formatDate(order.promiseDate || order.promise_date)}</span>
            </div>
            <div className="cp-summary-item">
              <span className="cp-label">Delivery</span>
              <span className={`cp-value cp-delivery-badge ${order.deliveryStatus === 'Delivered' ? 'delivered' : 'pending'}`}>
                {order.deliveryStatus || 'Pending'}
              </span>
            </div>
          </div>
        </div>

        {/* Progress Timeline */}
        <div className="cp-card">
          <h3 className="cp-card-title">Assembly Progress</h3>
          <div className="cp-timeline">
            {STATUS_STEPS.map((step, idx) => {
              const Icon = step.icon;
              const isDone = idx <= stepIndex;
              const isCurrent = idx === stepIndex;
              return (
                <div key={step.key} className={`cp-step ${isDone ? 'done' : ''} ${isCurrent ? 'current' : ''}`}>
                  <div className="cp-step-icon-wrap">
                    <div className="cp-step-icon">
                      <Icon size={14} />
                    </div>
                    {idx < STATUS_STEPS.length - 1 && (
                      <div className={`cp-step-line ${isDone && idx < stepIndex ? 'filled' : ''}`}></div>
                    )}
                  </div>
                  <div className="cp-step-label">
                    <span className="cp-step-name">{step.label}</span>
                    {isCurrent && !isCompleted && (
                      <span className="cp-step-current-badge">Current</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Customer Self-Installation Card (Optional UPI submission) */}
        {order.selfInstall && (
          <div className="cp-card">
            <h3 className="cp-card-title">Customer Self-Installation</h3>
            <p style={{ margin: '0 0 10px 0', fontSize: '0.85rem', color: 'var(--text-muted, #94a3b8)', lineHeight: 1.45 }}>
              {order.paymentStatus === 'Paid'
                ? `Your self-installation reimbursement of ₹${order.payout || 0} has been paid${order.payoutReference ? ` (Ref: ${order.payoutReference})` : ''}.`
                : `Arranged your own carpenter? Share your UPI ID below (optional) to receive your ₹${order.payout || 0} reimbursement.`}
            </p>
            {order.paymentStatus !== 'Paid' && (
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <input
                  type="text"
                  value={selfUpiInput || order.customerUpiId || ''}
                  onChange={(e) => { setSelfUpiInput(e.target.value); setSelfUpiSaved(false); }}
                  placeholder="Enter your UPI ID (e.g. name@upi)"
                  style={{
                    flex: 1,
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                    background: 'rgba(15, 23, 42, 0.6)',
                    color: '#f8fafc',
                    fontSize: '0.85rem',
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const cleanUpi = (selfUpiInput || order.customerUpiId || '').trim();
                    if (!cleanUpi) return;
                    updateOrder(order.orderId, { customerUpiId: cleanUpi, customer_upi_id: cleanUpi });
                    setOrder((prev) => (prev ? { ...prev, customerUpiId: cleanUpi, customer_upi_id: cleanUpi } : prev));
                    setSelfUpiSaved(true);
                  }}
                  style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#3b82f6',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  {selfUpiSaved ? 'Saved' : 'Save UPI'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Technician Card */}
        {!order.selfInstall && order.assignedCarpenter && (
          <div className="cp-card cp-tech-card">
            <h3 className="cp-card-title">Your Technician</h3>
            <div className="cp-tech-row">
              <div className="cp-tech-avatar">
                {techName.charAt(0).toUpperCase()}
              </div>
              <div className="cp-tech-info">
                <strong>{techName}</strong>
                <span>Certified Assembly Technician</span>
                {hasGps && (
                  <a
                    href={`https://www.google.com/maps?q=${order.gpsCoords.lat},${order.gpsCoords.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cp-track-link"
                  >
                    <MapPin size={12} />
                    Live Location
                    <ExternalLink size={11} />
                  </a>
                )}
                {!hasGps && !isCompleted && order.jobStatus === 'In Progress' && (
                  <span className="cp-eta-text">🚗 En route to your location</span>
                )}
                {canCallTechnician && (
                  <a
                    href={`tel:${cleanTechPhone}`}
                    className="cp-track-link"
                    style={{ marginTop: '6px' }}
                  >
                    <Phone size={12} />
                    Call Technician
                  </a>
                )}
              </div>
              <div className={`cp-tech-status ${isCompleted ? 'idle' : order.jobStatus === 'In Progress' ? 'active' : 'idle'}`}>
                {isCompleted ? 'Completed' : order.jobStatus === 'In Progress' ? 'On-site' : 'Assigned'}
              </div>
            </div>
          </div>
        )}

        {/* Checklist Progress (public version) */}
        {!order.selfInstall && order.checklist && order.checklist.length > 0 && (
          <div className="cp-card">
            <h3 className="cp-card-title">Assembly Checklist</h3>
            <div className="cp-checklist">
              {order.checklist.map((item, idx) => (
                <div key={idx} className={`cp-check-row ${item.checked ? 'checked' : ''}`}>
                  <div className={`cp-check-dot ${item.checked ? 'done' : ''}`}>
                    {item.checked && <CheckCircle size={13} />}
                  </div>
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
            <div className="cp-checklist-progress">
              <div className="cp-cl-bar-bg">
                <div
                  className="cp-cl-bar-fill"
                  style={{ width: `${(order.checklist.filter(i => i.checked).length / order.checklist.length) * 100}%` }}
                ></div>
              </div>
              <span>{order.checklist.filter(i => i.checked).length} of {order.checklist.length} steps done</span>
            </div>
          </div>
        )}

        {/* Completion Proof */}
        {isCompleted && (
          <div className="cp-card cp-completion-card">
            <div className="cp-completion-icon"><CheckCircle size={36} /></div>
            <h3>Assembly Complete!</h3>
            <p>Your furniture has been successfully assembled by {techName}.</p>
            {completionProofPhoto && (
              <div className="cp-proof-photo">
                <img src={completionProofPhoto} alt="Assembly complete proof" />
                <span>Final assembly photo</span>
              </div>
            )}
          </div>
        )}

        {/* Rating Card (after completion) */}
        {isCompleted && (
          <div className="cp-card cp-rating-card">
            <h3 className="cp-card-title">Rate Your Experience</h3>
            {rated ? (
              <div className="cp-rated-thanks">
                <CheckCircle size={24} />
                <p>Thank you for your feedback!</p>
              </div>
            ) : (
              <div className="cp-stars">
                {[1,2,3,4,5].map(star => (
                  <button
                    key={star}
                    type="button"
                    className={`cp-star ${(hoverRating || rating) >= star ? 'lit' : ''}`}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => handleRate(star)}
                  >
                    <Star size={28} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="cp-footer">
          <p>Need help? Contact us at <strong>support@timberflow.in</strong></p>
          <p className="cp-tracking-id">Tracking ID: {orderId}</p>
        </div>
      </main>
    </div>
  );
}
