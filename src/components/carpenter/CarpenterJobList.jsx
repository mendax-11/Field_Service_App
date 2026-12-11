import { CheckSquare, User, MapPin, ChevronRight, RefreshCw, Image, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getDeliveryTiming } from '../../utils/deliveryTiming';

export default function CarpenterJobList({ activeJobs, setSelectedJobId, refetchJobs }) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [lightboxImage, setLightboxImage] = useState(null);

  const handleRefresh = async () => {
    if (refetchJobs) {
      setIsRefreshing(true);
      await refetchJobs();
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  const handleOpenProductImage = (event, job) => {
    event.stopPropagation();
    const imageUrl = job.productImage || job.product_image_url || job.product_image;
    if (imageUrl) {
      setLightboxImage({ url: imageUrl, caption: job.productName || job.id });
    }
  };

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeJobs.filter((j) => {
      const deliveryStatus = (j.deliveryStatus || j.delivery_status || 'Pending').toLowerCase();
      if (statusFilter === 'in-progress' && j.status !== 'In Progress') return false;
      if (statusFilter === 'assigned' && j.status !== 'Assigned') return false;
      if (statusFilter === 'delivered' && deliveryStatus !== 'delivered') return false;

      if (!q) return true;
      const haystack = [
        j.id,
        j.orderId,
        j.productName,
        j.customerName,
        j.customerAddress,
        j.customer_address,
        j.pincode,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [activeJobs, searchQuery, statusFilter]);

  return (
    <>
      {/* Sticky Search & Filter Toolbar */}
      <div className="jobs-toolbar">
        <div className="jobs-search-row">
          <div className="jobs-search-input-wrap">
            <Search size={16} />
            <input
              type="search"
              className="jobs-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order ID, customer, area..."
              aria-label="Search work orders"
            />
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            className="btn-icon"
            aria-label="Refresh work orders"
            title="Refresh"
            disabled={isRefreshing}
          >
            <RefreshCw size={16} className={isRefreshing ? 'spin-anim' : ''} />
          </button>
        </div>

        <div className="jobs-filter-chips">
          {[
            { id: 'all', label: `All (${activeJobs.length})` },
            { id: 'in-progress', label: 'In Progress' },
            { id: 'assigned', label: 'Assigned' },
            { id: 'delivered', label: 'Delivered' },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              className={`filter-chip ${statusFilter === chip.id ? 'active' : ''}`}
              onClick={() => setStatusFilter(chip.id)}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Jobs Stack */}
      <div className="jobs-list-stack">
        {filteredJobs.length === 0 ? (
          <div className="empty-view">
            <CheckSquare size={36} />
            <p>
              {activeJobs.length === 0
                ? 'No active jobs! Take a break or check with Dispatch.'
                : 'No jobs match your current search or filter.'}
            </p>
          </div>
        ) : (
          filteredJobs.map(j => (
            <div 
              key={j.id} 
              className="job-card" 
              onClick={() => setSelectedJobId(j.id)}
            >
              <div className="job-card-header">
                <span className="job-id-badge">{j.id}</span>
                <span className={`status-badge ${j.status.toLowerCase().replace(/\s+/g, '-')}`}>
                  {j.status}
                </span>
              </div>
              
              <div className="job-card-body">
                {(() => {
                  const address = j.customerAddress || j.customer_address || j.address || '';
                  const deliveryStatus = j.deliveryStatus || j.delivery_status || 'Pending';
                  const deliveryDate = j.deliveryDate || j.delivery_date || '';
                  const deliveryTiming = getDeliveryTiming(deliveryStatus, deliveryDate);
                  return (
                    <>
                <button
                  type="button"
                  className="job-thumb-button"
                  onClick={(event) => handleOpenProductImage(event, j)}
                  aria-label={`Open product image for ${j.productName}`}
                >
                  <img 
                    src={j.productImage} 
                    alt={j.productName} 
                    className="job-thumb"
                    onError={(e) => { e.target.src = 'https://images.unsplash.com/photo-1581428982868-e410dd047a90?w=100'; }}
                  />
                  <span className="job-thumb-action">
                    <Image size={13} />
                  </span>
                </button>
                <div className="job-desc">
                  <h4>{j.productName}</h4>
                  <p>
                    <User size={13} style={{ flexShrink: 0 }} />
                    <span>{j.customerName}</span>
                  </p>
                  <p>
                    <MapPin size={13} style={{ flexShrink: 0 }} />
                    <span style={{ 
                      whiteSpace: 'nowrap', 
                      overflow: 'hidden', 
                      textOverflow: 'ellipsis', 
                      maxWidth: '175px' 
                    }}>
                      {address || 'Address unavailable'}
                    </span>
                    {(j.pincode || j.customer_pincode) && (
                      <span style={{ fontWeight: 700, color: 'var(--primary)', flexShrink: 0 }}>
                        • {j.pincode || j.customer_pincode}
                      </span>
                    )}
                  </p>
                  <p className="job-delivery-summary">
                    <span className={`delivery-status-badge delivery-${deliveryStatus.toLowerCase().replace(/\s+/g, '-')}`}>{deliveryStatus}</span>
                    <span className={`delivery-timing ${deliveryTiming.className}`}>{deliveryTiming.label}</span>
                  </p>
                  <p className="job-contact-summary">
                    <span>
                      {(j.status === 'Completed' || j.jobStatus === 'Completed')
                        ? 'Hidden after completion'
                        : (j.customerPhone || j.customer_phone || j.customer_number || 'Contact number unavailable')}
                    </span>
                  </p>
                </div>
                <ChevronRight size={18} className="text-muted" />
                    </>
                  );
                })()}
              </div>

              <div className="job-card-footer">
                <span className="job-pay-type">{j.paymentType} Pay</span>
                <button
                  type="button"
                  className="job-view-product-btn"
                  onClick={(event) => handleOpenProductImage(event, j)}
                >
                  <Image size={13} />
                  View Product
                </button>
                <span className="job-payout">₹{j.payoutAmount}</span>
              </div>
            </div>
          ))
        )}
      </div>

      {lightboxImage && (
        <div className="photo-lightbox-overlay" onClick={() => setLightboxImage(null)}>
          <button
            type="button"
            className="photo-lightbox-close"
            onClick={() => setLightboxImage(null)}
            aria-label="Close image preview"
          >
            <X size={20} />
          </button>
          <img
            src={lightboxImage.url}
            alt={lightboxImage.caption}
            className="photo-lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
          {lightboxImage.caption && (
            <div className="photo-lightbox-caption">{lightboxImage.caption}</div>
          )}
        </div>
      )}
    </>
  );
}
