import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export default function UpiQrCode({ upiLink, payeeVpa, amount }) {
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    if (!upiLink) {
      setQrDataUrl('');
      return undefined;
    }
    QRCode.toDataURL(upiLink, { width: 168, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [upiLink]);

  if (!upiLink || !qrDataUrl) return null;

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '6px',
      padding: '10px',
      borderRadius: '8px',
      background: '#ffffff',
      color: '#0f172a',
      width: '100%',
      boxSizing: 'border-box',
    }}>
      <img src={qrDataUrl} alt={`UPI QR for ₹${amount}`} style={{ width: '148px', height: '148px' }} />
      <span style={{ fontSize: '0.7rem', fontWeight: 700 }}>
        Scan to pay ₹{amount} directly to {payeeVpa}
      </span>
    </div>
  );
}
