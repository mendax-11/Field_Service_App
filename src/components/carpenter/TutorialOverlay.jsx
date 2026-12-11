import {
  X,
  LayoutDashboard,
  CheckSquare,
  CreditCard,
  Settings,
  Navigation,
  Phone,
  Play,
  Camera,
  Send,
  PenTool,
  AlertTriangle,
  IndianRupee,
  WifiOff,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
} from 'lucide-react';

const GUIDE_SECTIONS = [
  {
    id: 'buttons',
    pill: 'Buttons & Tabs',
    title: 'App Navigation & Buttons',
    subtitle: 'Where to find everything on your phone screen.',
    steps: [
      {
        label: 'Bottom Navigation Bar',
        desc: 'Switch between your 3 main screens anytime:',
        chips: [
          { icon: LayoutDashboard, text: 'Dashboard', tone: 'primary' },
          { icon: CheckSquare, text: 'Jobs', tone: 'primary' },
          { icon: CreditCard, text: 'Wallet', tone: 'primary' },
        ],
      },
      {
        label: 'Top-Right Settings Button',
        desc: 'Tap the gear icon to change Language, Dark/Light mode, Install App, or Logout.',
        chips: [{ icon: Settings, text: 'Settings', tone: 'neutral' }],
      },
      {
        label: 'Offline & Sync Pill',
        desc: 'If you lose signal, work is saved locally. Tap the Sync pill in the header when back online to retry or inspect queued updates.',
        chips: [{ icon: WifiOff, text: 'Sync: Pending', tone: 'warning' }],
      },
    ],
  },
  {
    id: 'start',
    pill: 'Start Job',
    title: 'How to Start a Job',
    subtitle: 'Follow these taps before heading to the customer site.',
    steps: [
      {
        label: '1. Open Your Assigned Job',
        desc: 'On Dashboard, tap Open on the Up Next card, or go to the Jobs tab and tap any job card.',
        chips: [{ icon: CheckSquare, text: 'Jobs → Tap Order', tone: 'primary' }],
      },
      {
        label: '2. Call or Navigate to Customer',
        desc: 'Check the Delivery Status and Assembly Address, then tap:',
        chips: [
          { icon: Phone, text: 'Call', tone: 'neutral' },
          { icon: Navigation, text: 'Google Maps', tone: 'neutral' },
        ],
      },
      {
        label: "3. Tap \"I'm On My Way\" FIRST",
        desc: "You MUST tap I'm On My Way first before starting work. This changes the job to In Progress, activates live GPS, and unlocks the checklist, photos, OTP, and signature steps.",
        chips: [{ icon: Play, text: "I'm On My Way", tone: 'primary' }],
      },
      {
        label: '4. What to Do Next (In Order)',
        desc: 'Once In Progress: 1) Take Before Photo → 2) Complete Checklist → 3) Take After Photo → 4) Collect Payment (if Customer Pay) → 5) Verify OTP → 6) Customer Signature.',
        chips: [
          { icon: Camera, text: 'Before → Checklist → After', tone: 'neutral' },
          { icon: Send, text: 'OTP → Sign', tone: 'success' },
        ],
      },
      {
        label: 'Unable to Attend? (Optional)',
        desc: 'If you cannot take the job, tap Reject / Skip Order and pick a reason so Dispatch can reassign it.',
        chips: [{ icon: AlertTriangle, text: 'Reject / Skip Order', tone: 'danger' }],
      },
    ],
  },
  {
    id: 'close',
    pill: 'Close Job',
    title: 'How to Close a Job & Required Details',
    subtitle: "First tap I'm On My Way to start the job, then complete all items below in order.",
    steps: [
      {
        label: '1. Before & After Photos',
        desc: 'Upload a Before Photo (unopened boxes/area) and an After Photo (finished furniture).',
        chips: [
          { icon: Camera, text: 'Before Photo', tone: 'neutral' },
          { icon: Camera, text: 'After Photo', tone: 'neutral' },
        ],
      },
      {
        label: '2. Assembly Checklist',
        desc: 'Tick every item in the Assembly Checklist to confirm all parts are installed safely.',
        chips: [{ icon: CheckCircle2, text: 'Tick All Checklist Items', tone: 'success' }],
      },
      {
        label: '3. Payment (Customer Pay Orders Only)',
        desc: 'If the job is Customer Pay, show the UPI QR Code or select Cash and enter the UPI reference.',
        chips: [{ icon: IndianRupee, text: 'UPI QR / Cash', tone: 'warning' }],
      },
      {
        label: '4. Customer OTP Verification',
        desc: 'Tap Send OTP, get the 4-digit code from the customer, enter it, and tap Verify OTP.',
        chips: [{ icon: Send, text: 'Send OTP → Verify OTP', tone: 'primary' }],
      },
      {
        label: '5. Customer Signature & Save',
        desc: 'Have the customer sign on the Signature pad and tap Save / Complete Job.',
        chips: [{ icon: PenTool, text: 'Signature → Complete', tone: 'success' }],
      },
    ],
  },
  {
    id: 'replacement',
    pill: 'Replacement',
    title: 'How to Create a Replacement Request',
    subtitle: 'Use this when a part is damaged, defective, or missing from the box.',
    steps: [
      {
        label: '1. Open the Damage Form',
        desc: 'Inside the job detail screen, scroll to and tap:',
        chips: [{ icon: AlertTriangle, text: 'Report Damage / Missing Part', tone: 'danger' }],
      },
      {
        label: '2. Fill Required Details',
        desc: 'Enter the damaged/missing Part Name, describe the issue in Notes, and attach clear Damage Photos.',
        chips: [{ icon: Camera, text: 'Part Name + Notes + Photo', tone: 'neutral' }],
      },
      {
        label: '3. Submit to Logistics',
        desc: 'Tap Submit Report. Logistics and Dispatch are notified immediately to ship a replacement.',
        chips: [{ icon: Send, text: 'Submit Report', tone: 'primary' }],
      },
    ],
  },
  {
    id: 'extra_charge',
    pill: 'Extra Charge',
    title: 'How to Request Additional Charges',
    subtitle: 'Claim extra hardware, wall-mounting, or site expense reimbursements.',
    steps: [
      {
        label: '1. Open the Extra Charge Form',
        desc: 'Inside the job detail screen, tap:',
        chips: [{ icon: IndianRupee, text: 'Request Extra Charge', tone: 'warning' }],
      },
      {
        label: '2. Enter Claim Details',
        desc: 'Select Charge Type (e.g. Hardware Purchased), enter Amount (₹), and add Notes.',
        chips: [{ icon: IndianRupee, text: 'Type + Amount (₹) + Notes', tone: 'neutral' }],
      },
      {
        label: '3. Attach Receipt Photo',
        desc: 'A receipt photo is mandatory for claims above ₹500 (recommended for all claims).',
        chips: [{ icon: Camera, text: 'Attach Receipt Photo', tone: 'warning' }],
      },
      {
        label: '4. Submit Claim',
        desc: 'Tap Submit Request. Once approved by Admin, it appears in your payout record.',
        chips: [{ icon: Send, text: 'Submit Request', tone: 'primary' }],
      },
    ],
  },
];

export default function TutorialOverlay({ showTutorial, setShowTutorial, tutorialStep, setTutorialStep }) {
  if (!showTutorial) return null;

  const safeIndex = Math.min(Math.max(tutorialStep || 0, 0), GUIDE_SECTIONS.length - 1);
  const current = GUIDE_SECTIONS[safeIndex];

  const handleClose = () => {
    setShowTutorial(false);
    try {
      localStorage.setItem('fsa_carpenter_tutorial_completed', 'true');
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <div className="tutorial-modal-overlay" onClick={handleClose}>
      <div className="guide-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="guide-modal-header">
          <div>
            <h3>Technician Field Guide</h3>
            <span>Step-by-step button &amp; workflow reference</span>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={handleClose}
            aria-label="Close technician guide"
          >
            <X size={18} />
          </button>
        </div>

        <div className="guide-topic-pills" role="tablist" aria-label="Guide topics">
          {GUIDE_SECTIONS.map((sec, idx) => (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={idx === safeIndex}
              className={`guide-topic-pill ${idx === safeIndex ? 'active' : ''}`}
              onClick={() => setTutorialStep(idx)}
            >
              {sec.pill}
            </button>
          ))}
        </div>

        <div className="guide-modal-body">
          <h4 className="guide-section-title">{current.title}</h4>
          <p className="guide-section-subtitle">{current.subtitle}</p>

          <div className="guide-steps-list">
            {current.steps.map((step) => (
              <div key={step.label} className="guide-step-card">
                <div className="guide-step-label">{step.label}</div>
                <p className="guide-step-desc">{step.desc}</p>
                {step.chips && step.chips.length > 0 && (
                  <div className="guide-chip-row">
                    {step.chips.map((chip) => {
                      const Icon = chip.icon;
                      return (
                        <span key={chip.text} className={`guide-btn-chip ${chip.tone}`}>
                          <Icon size={13} />
                          <span>{chip.text}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="guide-modal-footer">
          <button
            type="button"
            className="tutorial-btn-skip"
            onClick={() => (safeIndex > 0 ? setTutorialStep(safeIndex - 1) : handleClose())}
          >
            {safeIndex > 0 ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <ChevronLeft size={14} /> Back
              </span>
            ) : (
              'Close'
            )}
          </button>
          <button
            type="button"
            className="tutorial-btn-next"
            onClick={() =>
              safeIndex < GUIDE_SECTIONS.length - 1 ? setTutorialStep(safeIndex + 1) : handleClose()
            }
          >
            {safeIndex < GUIDE_SECTIONS.length - 1 ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                Next <ChevronRight size={14} />
              </span>
            ) : (
              'Got It'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
