import { useState, useEffect, useRef } from 'react';
import { 
  CheckSquare, 
  CreditCard, 
  HelpCircle,
  Moon, 
  Sun,
  LayoutDashboard,
  Lock,
  MessageCircle,
  Send,
  AlertTriangle,
  LogOut,
  Settings,
  Download,
  X,
  RefreshCw
} from 'lucide-react';
import { stateManager, saveOrders, triggerN8nWebhook, fsaQueries, normalizeOrder, isActiveOrder, buildInstallationCommand, getSyncStatus, getSyncQueueItems, retrySyncCommand, discardSyncCommand, pb, queueSyncOperation, sendOrderOtp, verifyOrderOtp, fetchDirectJobWithPin, recordPayoutLedgerEntry } from '../utils/stateManager';
import { persistInstallationCommand } from '../services/operationalCommands';
import { useQuery } from '@tanstack/react-query';
import { getTranslation } from '../utils/translations';
import { captureAndStampPhoto } from '../utils/photoStamper';
import { validateExpenseClaim } from '../domain/expenseGuardrails';
import { usePwaInstall } from '../hooks/usePwaInstall';

import './CarpenterPortal.css';

import TutorialOverlay from './carpenter/TutorialOverlay';
import CarpenterDashboard from './carpenter/CarpenterDashboard';
import CarpenterJobList from './carpenter/CarpenterJobList';
import CarpenterWallet from './carpenter/CarpenterWallet';
import CarpenterJobDetail from './carpenter/CarpenterJobDetail';
export default function CarpenterPortal({ carpenterName = 'John Carpenter', directJobId = null, initialTab = 'dashboard', onLogout }) {
  const {
    canInstall,
    showInstallBanner,
    isIos,
    updateAvailable,
    promptInstall,
    dismissInstall,
    applyUpdate,
  } = usePwaInstall();
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [appLang, setAppLang] = useState(() => localStorage.getItem('fsa_carpenter_lang') || 'en');
  const t = (key) => getTranslation(appLang, key);

  const handleLanguageChange = (e) => {
    const lang = e.target.value;
    setAppLang(lang);
    localStorage.setItem('fsa_carpenter_lang', lang);
  };

  const { data: carpentersData = { items: [] } } = useQuery(fsaQueries.carpenters.all(1, 200));
  const { data: jobsData = { items: [] }, refetch: refetchJobs } = useQuery(
    fsaQueries.orders.search(1, 100, { carpenter: carpenterName, showArchived: true })
  );
  
  const [, setLocalUpdateCounter] = useState(0);
  const [showSyncDrawer, setShowSyncDrawer] = useState(false);
  const [toast, setToast] = useState(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const showToast = (message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);
  const syncStatus = getSyncStatus();
  const syncQueueItems = getSyncQueueItems();
  useEffect(() => {
    if (jobsData && jobsData.items) {
      stateManager.hydrateOrders(jobsData.items);
    }
  }, [jobsData]);

  useEffect(() => {
    const triggerRender = () => setLocalUpdateCounter(c => c + 1);
    window.addEventListener('fsa_storage_update', triggerRender);
    return () => window.removeEventListener('fsa_storage_update', triggerRender);
  }, []);

  const serverJobs = (jobsData.items || []).map(normalizeOrder).filter(Boolean);
  const localJobs = stateManager.getOrders().map(normalizeOrder).filter(Boolean);
  const jobsById = new Map();
  serverJobs.forEach(job => jobsById.set(job.orderId, job));
  localJobs.forEach(job => {
    jobsById.set(job.orderId, { ...(jobsById.get(job.orderId) || {}), ...job });
  });
  const allJobs = Array.from(jobsById.values()).map(normalizeOrder).filter(Boolean);
  
  // Pass all jobs through — carpenterJobs filter below does the robust multi-field matching
  const jobs = allJobs;
  const matchesJobId = (candidate, lookupId) => {
    if (!candidate || !lookupId) return false;
    const normalizedLookup = String(lookupId);
    return [
      candidate.id,
      candidate.orderId,
      candidate.order_id,
      candidate.recordId,
      candidate.pbRecordId
    ].filter(Boolean).some(value => String(value) === normalizedLookup);
  };
  const findJobById = (lookupId) => {
    if (!lookupId) return null;
    return jobs.find(j => matchesJobId(j, lookupId))
      || normalizeOrder(stateManager.getJobById?.(lookupId))
      || null;
  };
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [directJob, setDirectJob] = useState(null);
  const [activeTab, setActiveTab] = useState(initialTab); // 'dashboard' | 'jobs' | 'wallet'
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('carpenter_app_theme');
    return saved || 'dark';
  });
  const [availability, setAvailability] = useState('Online'); // 'Online' | 'Break' | 'Offline'
  const [uploadingPhoto, setUploadingPhoto] = useState({ before: false, after: false });
  
  // Form states
  const [damagePartName, setDamagePartName] = useState('');
  const [damageNotes, setDamageNotes] = useState('');
  const [collectionMode, setCollectionMode] = useState('UPI');
  const [upiTransactionRef, setUpiTransactionRef] = useState('');
  const [damagePhotos, setDamagePhotos] = useState([]);
  const [compressingDamage, setCompressingDamage] = useState(false);
  const [showDamageForm, setShowDamageForm] = useState(false);
  
  // Extra charge request states
  const [showExtraChargeForm, setShowExtraChargeForm] = useState(false);
  const [chargeType, setChargeType] = useState('Hardware Purchased');
  const [chargeAmount, setChargeAmount] = useState('');
  const [chargeNotes, setChargeNotes] = useState('');
  const [chargeReceipt, setChargeReceipt] = useState('');

  // Reject / Skip Order State
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [customRejectReason, setCustomRejectReason] = useState('');
  
  // Direct Job link security check
  const [pinVerified, setPinVerified] = useState(false);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState('');
  
  // OTP & Completing states
  const [enteredOtp, setEnteredOtp] = useState('');
  const [otpError, setOtpError] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown(prev => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);
  
  // Comments state
  const [newCommentText, setNewCommentText] = useState('');
  const commentsEndRef = useRef(null);
  const mainContentRef = useRef(null);

  // In-app mock SMS notification
  const [smsNotification, setSmsNotification] = useState(null);

  const getCustomerMessagePhones = (rawPhone) => {
    const smsPhone = rawPhone || '';
    // Strip everything except digits
    let digits = smsPhone.replace(/[^0-9]/g, '');
    // Remove IDD prefix (00 → nothing)
    if (digits.startsWith('00')) digits = digits.slice(2);
    // Remove country code if already present (91XXXXXXXXXX = 12 digits starting with 91)
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    // Remove STD trunk 0 (0XXXXXXXXXX = 11 digits)
    if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
    // Now digits should be 10 bare digits — add Indian country code
    const waPhone = digits.length === 10 ? `91${digits}` : digits;
    return { smsPhone, waPhone };
  };

  const showCustomerMessageNotification = ({ title, customerName, message, rawPhone, deliveryStatus = 'Preparing message...', allowManualSend = true }) => {
    const { smsPhone, waPhone } = getCustomerMessagePhones(rawPhone);
    setSmsNotification({
      title,
      customerName,
      text: message,
      deliveryStatus,
      waPhone,
      smsPhone,
      encodedMsg: encodeURIComponent(message),
      allowManualSend
    });
  };

  // Onboarding Tutorial states
  const [showTutorial, setShowTutorial] = useState(() => {
    return !localStorage.getItem('fsa_carpenter_tutorial_completed');
  });
  const [tutorialStep, setTutorialStep] = useState(0);

  // Keyboard visibility state (to hide bottom nav bar on mobile focus)
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);



  // GPS Tracking States
  const gpsWatchRef = useRef(null);
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsError, setGpsError] = useState(null);


  // PII Redaction & Masking Helpers
  const isCompletedMoreThan24Hours = (j) => {
    if (!j) return false;
    if (j.status !== 'Completed' && j.jobStatus !== 'Completed') return false;
    const compLog = j.auditLogs?.find(l => l.action === 'Job Completed' || l.action === 'Payout Cleared' || l.action === 'Secure Cloud Upload Completed');
    if (!compLog) return false;
    const completedTime = new Date(compLog.timestamp);
    const now = new Date();
    const diffHours = (now - completedTime) / (1000 * 60 * 60);
    // For visual testing, treat completed jobs with logs > 24 hours ago as redacted (such as seeded order FLP-9022 completed 3 days ago)
    return diffHours >= 24;
  };

  const getMaskedValue = (value, type, j) => {
    if (!value) return '';
    if (isCompletedMoreThan24Hours(j)) {
      return '[Redacted for PII Privacy]';
    }
    if (type === 'phone') {
      if (j?.status === 'Completed' || j?.jobStatus === 'Completed') {
        return 'Hidden after completion';
      }
      return value;
    }
    return value;
  };



  const handleStartTransit = async (jobId) => {
    const resolvedLookupId = (typeof jobId === 'string' || typeof jobId === 'number') ? jobId : selectedJobId;
    const currentJob = findJobById(resolvedLookupId) || job || (directJob && matchesJobId(directJob, resolvedLookupId) ? directJob : null);
    if (!currentJob) return;

    const targetId = currentJob.orderId || currentJob.id || jobId;
    const actorId = currentJob.assignedCarpenterId || currentJob.assigned_carpenter || carpenterName;
    const commandJob = {
      ...currentJob,
      assignedCarpenterId: actorId,
      assigned_carpenter: actorId,
    };
    try {
      if (currentJob.status === 'Assigned' || currentJob.jobStatus === 'Assigned') {
        const acceptance = buildInstallationCommand(commandJob, 'Accepted', { id: actorId, role: 'Carpenter' });
        await persistServerCommand({ ...acceptance, idempotencyKey: `accept_${targetId}` }, commandJob);
        commandJob.status = 'Accepted';
        commandJob.jobStatus = 'Accepted';
      }
      const transit = buildInstallationCommand(commandJob, 'In Progress', { id: actorId, role: 'Carpenter' });
      await persistServerCommand({ ...transit, idempotencyKey: `transit_${targetId}` }, commandJob);
    } catch (err) {
      console.warn('[Transit] Server command skipped/queued:', err?.message || err);
    }

    const updatedJob = stateManager.updateJob(targetId, {
      status: 'In Progress',
      jobStatus: 'In Progress',
      skipWebhook: true,
      auditLogs: [
        ...(currentJob.auditLogs || []),
        {
          timestamp: new Date().toISOString(),
          action: 'Status Changed to In Progress',
          user: carpenterName,
          comments: 'Started transit to assembly site.'
        }
      ]
    });
    if (directJobId && updatedJob) {
      setDirectJob(normalizeOrder(updatedJob));
    }
    setLocalUpdateCounter(c => c + 1);
    refetchJobs();
    
    const trackLink = `${window.location.origin}${window.location.pathname}?track=${jobId}`;
    const msg = `Hi ${currentJob.customerName}, your VikiField technician ${carpenterName} is on the way. ETA: 25 mins. Live tracking: ${trackLink}`;
    const rawPhone = currentJob.customerPhone || currentJob.customer_phone || currentJob.customer_number || '';
    
    showCustomerMessageNotification({
      title: "I'm on my way message",
      customerName: currentJob.customerName,
      message: msg,
      rawPhone
    });

    triggerN8nWebhook('transit_started', {
      orderId: currentJob.orderId || currentJob.id,
      customerName: currentJob.customerName,
      customerPhone: rawPhone,
      carpenterName,
      etaMinutes: 25,
      trackingUrl: trackLink
    }).then((webhookResult) => {
      const deliveryStatus = webhookResult?.sent
        ? 'Automatic webhook sent.'
        : (webhookResult?.queued ? 'Webhook failed and was queued. Use WhatsApp/SMS fallback below.' : 'Webhook is not configured. Use WhatsApp/SMS fallback below.');
      console.info(`[Transit] ${currentJob.orderId || currentJob.id}: ${deliveryStatus}`);
      setSmsNotification(prev => prev ? { ...prev, deliveryStatus } : prev);
    });

    // Start GPS watch
    if (navigator.geolocation) {
      setGpsError(null);
      const watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const coords = {
            lat: pos.coords.latitude.toFixed(6),
            lng: pos.coords.longitude.toFixed(6),
            accuracy: Math.round(pos.coords.accuracy),
            timestamp: new Date().toISOString()
          };
          stateManager.updateJob(jobId, { gpsCoords: coords });
          setGpsActive(true);
        },
        () => {
          setGpsError('Location access denied. Sharing disabled.');
          setGpsActive(false);
        },
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 }
      );
      gpsWatchRef.current = { watchId, jobId };
      setGpsActive(true);
    } else {
      setGpsError('Geolocation not supported on this device.');
    }
    
    refetchJobs();
  };

  const persistServerCommand = async (command, commandJob) => {
    if (!pb.authStore.isValid) return;
    try {
      await persistInstallationCommand(pb, command);
    } catch (error) {
      queueSyncOperation('installation_command', { ...command, order: commandJob, error: error.message });
    }
  };


  // Sync theme class list on document root
  useEffect(() => {
    if (theme === 'light') {
      document.documentElement.classList.add('light-theme');
    } else {
      document.documentElement.classList.remove('light-theme');
    }
  }, [theme]);

  // Load jobs initially and listen to storage updates for real-time sync
  useEffect(() => {
    const handleUpdate = () => {
      refetchJobs();
    };

    handleUpdate();
    
    if (directJobId) {
      setSelectedJobId(directJobId);
      setDirectJob(null);
      setActiveTab('jobs');
      
      // If we are on a direct link, ensure we fetch the job in case it's not in localStorage
      if (stateManager.fetchJobFromServer) {
        stateManager.fetchJobFromServer(directJobId).then(fetchedJob => {
          if (fetchedJob) {
            setDirectJob(normalizeOrder(fetchedJob));
            refetchJobs();
          }
        });
      }
    }

    window.addEventListener('fsa_storage_update', handleUpdate);
    return () => {
      window.removeEventListener('fsa_storage_update', handleUpdate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [directJobId]);

  // Find currently selected job and keep forwarded links live after PIN unlock.
  // `directJob` is only the server-fetched fallback; local job state must win
  // after checklist/photo/comment updates so the detail screen stays interactive.
  const selectedJob = findJobById(selectedJobId);
  const directLinkJob = directJobId
    ? (selectedJob || findJobById(directJobId))
    : null;
  let job = directJobId
    ? (directJob && directLinkJob ? { ...directJob, ...directLinkJob } : (directLinkJob || directJob))
    : selectedJob;
  if (job) {
    // The OTP update can briefly combine local and server records; normalize the
    // final render value so the detail screen never receives a partial order.
    job = normalizeOrder({ ...job, id: job.id || job.orderId });
  }
  const commentsLength = job?.comments?.length || 0;

  // Sync scroll on new comments
  useEffect(() => {
    if (commentsEndRef.current) {
      commentsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [selectedJobId, commentsLength]);

  // Reset main scroll position when activeTab or selectedJobId changes
  useEffect(() => {
    if (mainContentRef.current) {
      mainContentRef.current.scrollTop = 0;
    }
  }, [activeTab, selectedJobId]);

  // Listen for focus/blur globally to toggle keyboard visible state
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleFocus = (e) => {
      const tagName = e.target.tagName;
      const isInput = tagName === 'INPUT' || tagName === 'TEXTAREA';
      const isTextOrNumber = e.target.type === 'text' || e.target.type === 'textarea' || e.target.type === 'number' || e.target.type === 'password' || e.target.type === 'tel';
      if (isInput && isTextOrNumber) {
        setIsKeyboardVisible(true);
      }
    };

    const handleBlur = (e) => {
      const tagName = e.target.tagName;
      if (tagName === 'INPUT' || tagName === 'TEXTAREA') {
        setIsKeyboardVisible(false);
      }
    };

    window.addEventListener('focus', handleFocus, true);
    window.addEventListener('blur', handleBlur, true);

    return () => {
      window.removeEventListener('focus', handleFocus, true);
      window.removeEventListener('blur', handleBlur, true);
    };
  }, []);

  // HTML5 History API integration for PWA back-button navigation
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history) return;
    
    // Initialize history state on first render
    if (!window.history.state) {
      window.history.replaceState({ type: 'tab', name: 'dashboard' }, '');
    }
  }, []);

  // Sync state changes with history
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history) return;
    const currentState = window.history.state;
    
    if (selectedJobId) {
      if (!currentState || currentState.type !== 'job' || currentState.id !== selectedJobId) {
        window.history.pushState({ type: 'job', id: selectedJobId }, '');
      }
    } else {
      if (!currentState || (currentState.type === 'tab' && currentState.name !== activeTab)) {
        window.history.pushState({ type: 'tab', name: activeTab }, '');
      } else if (currentState && currentState.type === 'job') {
        window.history.pushState({ type: 'tab', name: activeTab }, '');
      }
    }
  }, [selectedJobId, activeTab]);

  // Listen for back/forward navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    
    const handlePopState = (event) => {
      const state = event.state;
      if (state) {
        if (state.type === 'job') {
          setSelectedJobId(state.id);
          setActiveTab('jobs');
        } else if (state.type === 'tab') {
          setSelectedJobId(null);
          setActiveTab(state.name);
        }
      } else {
        setSelectedJobId(null);
        setActiveTab('dashboard');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Cleanup GPS watch on component unmount to prevent battery drain
  useEffect(() => {
    return () => {
      if (gpsWatchRef.current && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchRef.current.watchId);
        gpsWatchRef.current = null;
      }
    };
  }, []);

  // Theme toggle helper
  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    localStorage.setItem('carpenter_app_theme', nextTheme);
    if (nextTheme === 'light') {
      document.documentElement.classList.add('light-theme');
    } else {
      document.documentElement.classList.remove('light-theme');
    }
  };

  // Toggle Checklist item
  const handleChecklistToggle = (jobId, itemId) => {
    stateManager.toggleChecklistItem(jobId, itemId);
    // Refresh jobs
    refetchJobs();
  };

  // Photo uploads (Before/After) — stamps GPS + timestamp watermark
  const handlePhotoChange = async (jobId, type, e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploadingPhoto(prev => ({ ...prev, [type]: true }));
    try {
      const stampedPhotos = [];
      for (const file of files) {
        stampedPhotos.push(await captureAndStampPhoto(file, jobId));
      }

      const currentJob = stateManager.getJobById(jobId);
      const currentPhotos = (currentJob && currentJob.photos && currentJob.photos[type]) || [];
      const photosArray = Array.isArray(currentPhotos) ? currentPhotos : (currentPhotos ? [currentPhotos] : []);
      const updatedPhotos = { ...currentJob.photos, [type]: [...photosArray, ...stampedPhotos] };
      stateManager.updateJob(jobId, { photos: updatedPhotos });
      refetchJobs();
    } catch (err) {
      console.error('Failed to stamp and save photo:', err);
    } finally {
      setUploadingPhoto(prev => ({ ...prev, [type]: false }));
    }
  };


  // Trigger Mock photo
  const handleMockPhoto = (jobId, type) => {
    const mockImage = type === 'before'
      ? 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"><rect width="100%" height="100%" fill="%23232e42"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="%239ca3af" font-size="14">Unopened Furniture Boxes (Mock)</text></svg>'
      : 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"><rect width="100%" height="100%" fill="%231e3a8a"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="%23ffffff" font-size="14">Assembled Walnut Cabinet (Mock)</text></svg>';
    
    const currentJob = stateManager.getJobById(jobId);
    const currentPhotos = (currentJob && currentJob.photos && currentJob.photos[type]) || [];
    const photosArray = Array.isArray(currentPhotos) ? currentPhotos : (currentPhotos ? [currentPhotos] : []);
    const updatedPhotos = { ...currentJob.photos, [type]: [...photosArray, mockImage] };
    stateManager.updateJob(jobId, { photos: updatedPhotos });
    refetchJobs();
  };

  // Clear photo
  const handleClearPhoto = (jobId, type, index) => {
    const currentJob = stateManager.getJobById(jobId);
    let currentPhotos = (currentJob && currentJob.photos && currentJob.photos[type]) || [];
    let photosArray = Array.isArray(currentPhotos) ? [...currentPhotos] : (currentPhotos ? [currentPhotos] : []);
    
    if (index !== undefined) {
      photosArray.splice(index, 1);
    } else {
      photosArray = [];
    }
    
    const updatedPhotos = { ...currentJob.photos, [type]: photosArray.length > 0 ? photosArray : null };
    stateManager.updateJob(jobId, { photos: updatedPhotos });
    refetchJobs();
  };

  const handleDamageSubmit = (e) => {
    e.preventDefault();
    if (!damagePartName || !damageNotes) {
      showToast("Please specify the damaged part name and details.", "error");
      return;
    }
    
    const photosPayload = damagePhotos.length > 0 ? JSON.stringify(damagePhotos) : '';
    stateManager.submitDamageReport(job.id, damagePartName, damageNotes, photosPayload);
    
    // Clean inputs
    setDamagePartName('');
    setDamageNotes('');
    setDamagePhotos([]);
    setShowDamageForm(false);
    
    // Refresh jobs
    refetchJobs();
  };

  // Submit Extra Charge Request
  const handleExtraChargeSubmit = (e) => {
    e.preventDefault();
    const validation = validateExpenseClaim({
      type: chargeType,
      amount: chargeAmount,
      notes: chargeNotes,
      receipt: chargeReceipt,
      paidBy: 'Company',
    });
    if (!validation.valid) {
      showToast(validation.error, "error");
      return;
    }
    const amountVal = validation.amount;
    const timestamp = new Date().toISOString();
    const newCharge = {
      id: `ec_${Date.now()}`,
      type: chargeType,
      amount: amountVal,
      notes: chargeNotes.trim(),
      receipt: chargeReceipt || null,
      status: 'Pending Approval',
      requestedBy: carpenterName,
      timestamp
    };

    const currentCharges = job.extraCharges || [];
    stateManager.updateJob(job.id, {
      extraCharges: [...currentCharges, newCharge],
      auditLogs: [
        ...(job.auditLogs || []),
        {
          timestamp,
          action: 'Extra Charge Requested',
          user: carpenterName,
          comments: `Requested extra charge of ₹${amountVal} for ${chargeType}. Notes: ${chargeNotes.trim()}`
        }
      ]
    });

    // Add comment
    stateManager.addComment(
      job.id,
      `System: Field tech requested extra charge of ₹${amountVal} for ${chargeType}. Notes: ${chargeNotes.trim()}`,
      'System'
    );

    // Clean inputs
    setChargeType('Hardware Purchased');
    setChargeAmount('');
    setChargeNotes('');
    setChargeReceipt('');
    setShowExtraChargeForm(false);

    refetchJobs();
    showToast("Reimbursement request submitted successfully!", "success");
  };


  const handleMockDamagePhoto = () => {
    const mockPhoto = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"><rect width="100%" height="100%" fill="%237f1d1d"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="%23f87171" font-size="13">Damaged Shelf Rail Joint (Mock ${damagePhotos.length + 1})</text></svg>`;
    setDamagePhotos(prev => [...prev, mockPhoto]);
  };

  // Handle Mock Receipt Photo
  const handleMockReceiptPhoto = () => {
    setChargeReceipt('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"><rect width="100%" height="100%" fill="%230f172a"/><text x="50%" y="45%" dominant-baseline="middle" text-anchor="middle" fill="%233b82f6" font-weight="bold" font-size="13">TIMBERFLOW EXPENSE RECEIPT</text><text x="50%" y="65%" dominant-baseline="middle" text-anchor="middle" fill="%2364748b" font-size="10">Approved Hardware Store (₹540.00)</text></svg>');
  };

  // Trigger Send OTP
  const handleSendOtp = async (jobId) => {
    if (sendingOtp) return;
    const currentJob = stateManager.getJobById(jobId) || findJobById(jobId) || (directJob && matchesJobId(directJob, jobId) ? directJob : null);
    if (!currentJob) return;
    setSendingOtp(true);
    setOtpError('');
    setEnteredOtp('');
    try {
      const otpResult = await sendOrderOtp(jobId);
      const updatedJob = otpResult?.order || stateManager.getJobById(jobId) || { ...currentJob, otpSent: true };
      if (directJobId && matchesJobId(updatedJob, directJobId)) {
        setDirectJob(normalizeOrder(updatedJob));
      }
      setLocalUpdateCounter(c => c + 1);
      refetchJobs();
      setResendCooldown(60);
      const rawPhone = updatedJob.customerPhone || updatedJob.customer_phone || updatedJob.customer_number || '';

      showCustomerMessageNotification({
        title: 'Secure OTP requested',
        customerName: updatedJob.customerName,
        message: 'The verification OTP was sent directly to the customer. Ask the customer to read the code aloud and enter it below.',
        rawPhone,
        allowManualSend: false
      });

      // Send real-time webhook to n8n for production WhatsApp/SMS OTP dispatch
      triggerN8nWebhook('otp_requested', {
        orderId: updatedJob.orderId || updatedJob.id,
        customerName: updatedJob.customerName,
        customerPhone: rawPhone,
        otp: updatedJob.otp
      }).then((webhookResult) => {
        const deliveryStatus = webhookResult?.sent
          ? 'Automatic webhook sent.'
          : (webhookResult?.queued ? 'Webhook failed and was queued for admin retry.' : 'Webhook is not configured. Ask dispatcher/admin to send the OTP.');
        console.info(`[OTP] ${updatedJob.orderId || updatedJob.id}: ${deliveryStatus}`);
        setSmsNotification(prev => prev ? { ...prev, deliveryStatus } : prev);
      });
    } finally {
      setSendingOtp(false);
    }
  };

  // Verify OTP
  const handleVerifyOtp = async (jobId) => {
    if (verifyingOtp) return;
    const currentJob = stateManager.getJobById(jobId) || (directJob && matchesJobId(directJob, jobId) ? directJob : null);
    if (!currentJob) {
      setOtpError('This job could not be loaded. Please reload the job and try again.');
      return;
    }
    setVerifyingOtp(true);
    try {
      const result = await verifyOrderOtp(jobId, enteredOtp);
      if (result.verified) {
        const updatedJob = result.order || { ...currentJob, otpVerified: true };
        if (directJobId && matchesJobId(updatedJob, directJobId)) {
          setDirectJob(normalizeOrder(updatedJob));
        }
        setOtpError('');
        setSmsNotification(null); // Clear notification once verified
        setLocalUpdateCounter(c => c + 1);
        refetchJobs();
      } else {
        setOtpError(result.error || "Incorrect verification code. Please check details.");
      }
    } finally {
      setVerifyingOtp(false);
    }
  };

  // Verify direct link PIN
  const handleVerifyDirectPin = async (e) => {
    e.preventDefault();
    const serverJob = await fetchDirectJobWithPin(directJobId, enteredPin);
    if (serverJob?.unauthorized) {
      setPinError("Invalid verification PIN. Please verify with your subcontractor manager.");
      return;
    }
    if (serverJob) {
      setDirectJob(serverJob);
      setSelectedJobId(serverJob.orderId || serverJob.id || directJobId);
      setPinVerified(true);
      setPinError('');
      return;
    }

    let currentJob = stateManager.getJobById(directJobId);
    if (!currentJob && stateManager.fetchJobFromServer) {
      currentJob = await stateManager.fetchJobFromServer(directJobId);
      if (currentJob) {
        setDirectJob(normalizeOrder(currentJob));
        refetchJobs();
      }
    }
    currentJob = normalizeOrder(currentJob);
    if (currentJob && String(enteredPin).trim() === String(currentJob.techAccessPin || currentJob.tech_access_pin).trim()) {
      setDirectJob(currentJob);
      setSelectedJobId(currentJob.orderId || currentJob.id || directJobId);
      setPinVerified(true);
      setPinError('');
    } else {
      setPinError("Invalid verification PIN. Please verify with your subcontractor manager.");
    }
  };

  const getWhatsAppShareLink = () => {
    if (!job) return '';
    const jobLink = `${window.location.origin}${window.location.pathname}?job=${job.id}`;
    const text = `Hi, here are the assembly job details for Order #${job.id}:
👤 Client: ${job.customerName}
📍 Address: ${job.customerAddress}, Pincode: ${job.pincode}
🔧 Product: ${job.productName}
🔑 Technician access PIN: ${job.techAccessPin || job.tech_access_pin} (required to open link)
👉 Complete checklist, upload photos, and collect client signature here: ${jobLink}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  const handleSendPreClosureFeedback = (jobId, type) => {
    const currentJob = stateManager.getJobById(jobId);
    if (!currentJob) return;
    
    const rawPhone = currentJob.customerPhone || currentJob.customer_phone || currentJob.customer_number || '';
    const { waPhone } = getCustomerMessagePhones(rawPhone);
    
    const prodLink = currentJob.productReviewLink || currentJob.product_review_link || '';
    const sellLink = currentJob.sellerReviewLink || currentJob.seller_review_link || '';
    
    const link = type === 'product' ? prodLink : sellLink;
    
    const text = `Hi ${currentJob.customerName}, thank you for choosing VikiField for your furniture assembly! 😊

Could you please take a moment to share your feedback on the ${type === 'product' ? 'product' : 'seller/service'}?

Review Link: ${link || 'N/A'}

Your review helps us serve you better. Thank you!`;

    const url = `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
    
    // Update state to allow signature
    stateManager.updateJob(jobId, { feedbackRequested: true });
    refetchJobs();
  };

  const handleSendFeedbackWhatsApp = () => {
    if (!job) return;
    const rawFeedbackPhone = job.customerPhone || job.customer_phone || job.customer_number || '';
    const { waPhone: feedbackWaPhone } = getCustomerMessagePhones(rawFeedbackPhone);
    
    const prodLink = job.productReviewLink || job.product_review_link || '';
    const sellLink = job.sellerReviewLink || job.seller_review_link || '';
    
    const text = `Hi ${job.customerName}, thank you for choosing VikiField for your furniture assembly! 😊

Could you please take a moment to share your feedback?

📦 Product Review Link: ${prodLink || 'N/A'}
⭐ Seller/Service Review Link: ${sellLink || 'N/A'}

Your review helps us serve you better. Thank you!`;

    const url = `https://wa.me/${feedbackWaPhone}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  };

  // Sign off and complete job
  const handleSignatureSave = (signatureBase64) => {
    const targetId = job.orderId || job.id;
    const actorId = job.assignedCarpenterId || job.assigned_carpenter || carpenterName;
    const isOtpVerified = job.otpVerified === true || job.otp_verified === true;
    if (!isOtpVerified) {
      showToast('Please verify the customer OTP before completing the job.', 'error');
      return;
    }

    try {
      const completion = buildInstallationCommand(
        { ...job, assignedCarpenterId: actorId, assigned_carpenter: actorId, otpVerified: true },
        'Completed',
        { id: actorId, role: 'Carpenter' },
      );
      persistServerCommand({ ...completion, idempotencyKey: `complete_${targetId}` }, job);
    } catch (err) {
      console.warn('[Completion] Installation command fallback:', err?.message || err);
    }
    const paymentStatusUpdate = (job.paymentType === 'Customer Pay' || job.paymentType === 'Customer') ? 'Collected on-site' : 'Pending Payout';
    recordPayoutLedgerEntry({
      orderId: job.orderId || job.id,
      technicianId: actorId,
      entryType: paymentStatusUpdate === 'Collected on-site' ? 'DirectCustomerCollection' : 'Payout',
      amount: Number(job.payout || 0),
      reason: paymentStatusUpdate === 'Collected on-site'
        ? `Direct customer ${collectionMode} collection (settled on-site)`
        : 'Company Pay job completion payout',
      settlementReference: paymentStatusUpdate === 'Collected on-site'
        ? (upiTransactionRef.trim() || collectionMode)
        : '',
    });
    
    // Stop GPS tracking when job completes
    if (gpsWatchRef.current) {
      navigator.geolocation.clearWatch(gpsWatchRef.current.watchId);
      gpsWatchRef.current = null;
      setGpsActive(false);
    }

    // Generate simulated expiring signed URLs for cloud storage vault
    const expires = Math.floor((Date.now() + 15 * 60 * 1000) / 1000); // 15 mins expiry
    const randomHash = Math.random().toString(36).substring(2, 8);
    const mockSecureSigUrl = `https://storage.timberflow.in/buckets/secure-fsm-vault/sig_${job.id}.png?token=${randomHash}&expires=${expires}`;
    const mockSecurePhotoUrl = `https://storage.timberflow.in/buckets/secure-fsm-vault/after_${job.id}.png?token=${randomHash}&expires=${expires}`;

    const completedFields = {
      status: 'Completed',
      jobStatus: 'Completed',
      assembly_status: 'Completed',
      deliveryStatus: 'Delivered',
      delivery_status: 'Delivered',
      otpVerified: true,
      otp_verified: true,
      signature: signatureBase64,
      paymentStatus: paymentStatusUpdate,
      payment_status: paymentStatusUpdate,
      gpsCoords: null, // Clear GPS on completion for privacy
      secureSignatureUrl: mockSecureSigUrl,
      securePhotoUrl: mockSecurePhotoUrl,
      auditLogs: [
        ...(job.auditLogs || []),
        {
          timestamp: new Date().toISOString(),
          action: 'Secure Cloud Upload Completed',
          user: 'Security Vault',
          comments: `Uploaded signature & proof photo to cloud bucket secure-fsm-vault.`
        }
      ]
    };

    let completedJob;
    try {
      completedJob = stateManager.updateJob(targetId, completedFields);
    } catch (err) {
      console.warn('[Completion] Transition guard fallback:', err?.message || err);
      const currentOrders = stateManager.getOrders();
      const idx = currentOrders.findIndex(o => matchesJobId(o, targetId));
      const nextOrder = normalizeOrder({ ...(idx !== -1 ? currentOrders[idx] : job), ...completedFields });
      if (idx !== -1) {
        currentOrders[idx] = nextOrder;
      } else {
        currentOrders.unshift(nextOrder);
      }
      saveOrders(currentOrders, nextOrder);
      completedJob = nextOrder;
    }

    if (!completedJob && directJob) {
      const nextOrder = normalizeOrder({ ...directJob, ...completedFields });
      const currentOrders = stateManager.getOrders();
      saveOrders([nextOrder, ...currentOrders], nextOrder);
      completedJob = nextOrder;
    }

    // Add completion comment with the expiring links
    stateManager.addComment(
      targetId,
      `System: Verification photos and signature uploaded to secure vault. Private expiring links created: [Signature Details](${mockSecureSigUrl}) | [Photo Proof](${mockSecurePhotoUrl}) (Links valid for 15 minutes).`,
      'System'
    );

    if (directJobId && completedJob) {
      setDirectJob(normalizeOrder(completedJob));
    }
    setLocalUpdateCounter(c => c + 1);
    refetchJobs();
    setEnteredOtp('');
    setOtpError('');
    showToast('Job completed and signed off!', 'success');
  };


  // Send Comment
  const handleSendComment = (e) => {
    e.preventDefault();
    if (!newCommentText.trim()) return;

    // Capture job ID at send time — the user may navigate to a different job
    // within the 1.5s mock-reply window, so we must not rely on the outer closure.
    const capturedJobId = job.id;
    stateManager.addComment(capturedJobId, newCommentText, 'Carpenter');
    const typedText = newCommentText;
    setNewCommentText('');
    refetchJobs();

    // Trigger standard Dispatcher reply mock in 1.5 seconds
    setTimeout(() => {
      const liveJob = stateManager.getJobById(capturedJobId);
      // Only add reply if the job still exists in state
      if (liveJob) {
        let reply = "Copy that. We've logged this update. Let us know if you need customer support assistance.";
        if (typedText.toLowerCase().includes('help') || typedText.toLowerCase().includes('missing')) {
          reply = "Understood. If any parts are missing, please fill out the 'Report Damage/Missing Part' form below so we can ship them immediately.";
        } else if (typedText.toLowerCase().includes('arrive') || typedText.toLowerCase().includes('route')) {
          reply = "Perfect, thank you for checking in. We've notified the customer that you are on the way.";
        }
        stateManager.addComment(capturedJobId, reply, 'Dispatcher');
        refetchJobs();
      }
    }, 1500);
  };

  // Filter jobs for this specific carpenter (RBAC Isolation) - multi-field resilient comparison
  const activeUser = stateManager.getActiveUser ? stateManager.getActiveUser() : null;
  const cleanCarpenterName = (carpenterName || '').trim().toLowerCase();
  
  let carpenterJobs = directJobId 
    ? [job || findJobById(directJobId)].filter(Boolean)
    : jobs.filter(j => {
        // Unassigned or rejected jobs are not assigned to any technician
        if (j.jobStatus === 'Unassigned' || j.status === 'Unassigned') {
          return false;
        }

        // 1. Compare PocketBase relation User ID
        const jobCarpId = j.assignedCarpenterId || j.assigned_carpenter_id || (j.assigned_carpenter && j.assigned_carpenter.length > 10 ? j.assigned_carpenter : '');
        if (activeUser && activeUser.id && jobCarpId && activeUser.id === jobCarpId) {
          return true;
        }

        // 2. Compare display names (case-insensitive)
        const orderCarp = (j.assignedCarpenter || j.assigned_carpenter_name || '').trim().toLowerCase();
        if (orderCarp && cleanCarpenterName && orderCarp === cleanCarpenterName) {
          return true;
        }

        // 3. Fallback: Compare active user's actual username or name against assigned name
        if (activeUser) {
          const uName = (activeUser.name || '').trim().toLowerCase();
          const uUsername = (activeUser.username || '').trim().toLowerCase();
          if (orderCarp && ((uName && orderCarp === uName) || (uUsername && orderCarp === uUsername))) {
            return true;
          }
        }

        // 4. Fallback: Compare phone numbers from local carpenters master list
        const localCarps = carpentersData?.items || [];
        const match = localCarps.find(c => c.name?.toLowerCase() === orderCarp);
        if (match && activeUser) {
          const carpPhone = (match.phone || '').replace(/[^0-9]/g, '').slice(-10);
          const loggedPhone = (activeUser.phone || '').replace(/[^0-9]/g, '').slice(-10);
          if (carpPhone && loggedPhone && carpPhone === loggedPhone) {
            return true;
          }
        }

        return false;
      });

  // Ensure all jobs have an explicit 'id' property mapped from orderId
  carpenterJobs = carpenterJobs.map(j => ({ ...j, id: j.id || j.orderId }));

  // Wallet stats summary calculation for this carpenter only
  const getCarpenterEarnings = () => {
    const completedJobs = carpenterJobs.filter(job => job.status === 'Completed' || job.jobStatus === 'Completed');
    let totalPaid = 0;
    let totalPending = 0;
    let collectedOnSite = 0;
    
    completedJobs.forEach(job => {
      const amt = job.payout || job.payoutAmount || 0;
      if (job.paymentStatus === 'Paid') {
        totalPaid += amt;
      } else if (job.paymentStatus === 'Collected on-site' || job.paymentStatus === 'Collected') {
        collectedOnSite += amt;
      } else {
        totalPending += amt;
      }
    });

    return {
      completedCount: completedJobs.length,
      totalPaid,
      totalPending,
      collectedOnSite,
      totalEarnings: totalPaid + totalPending + collectedOnSite,
      completedJobs
    };
  };

  const walletSummary = getCarpenterEarnings();
  const activeJobs = carpenterJobs.filter(isActiveOrder);

  // Detail validation check for unlocking OTP send
  const jobChecklist = job && Array.isArray(job.checklist) ? job.checklist : [];
  const isChecklistFinished = jobChecklist.length === 0 || jobChecklist.every(item => item.checked);
  const isBeforeUploaded = job ? !!(job.photos?.before) : false;
  const isAfterUploaded = job ? !!(job.photos?.after) : false;
  const isReadyToComplete = isChecklistFinished && isBeforeUploaded && isAfterUploaded;
  const currentJobStatus = job?.jobStatus || job?.status || 'Unknown';
  const nextActionLabel = currentJobStatus === 'Assigned'
    ? 'Accept and start transit'
    : currentJobStatus === 'Accepted'
      ? 'Start transit'
      : currentJobStatus === 'In Progress'
        ? (isReadyToComplete ? 'Review and complete job' : 'Continue job checklist')
        : currentJobStatus === 'Awaiting Verification'
          ? 'Verify customer and complete'
          : `Job status: ${currentJobStatus}`;

  return (
    <div className="carpenter-app-simulator">
      <div className="carpenter-app-container">
        
        {directJobId && !pinVerified ? (
          <div className="pin-verification-screen" style={{ padding: '24px', display: 'flex', flexDirection: 'column', justifyContent: 'center', height: '100%', boxSizing: 'border-box' }}>
            <div style={{ textAlign: 'center', marginBottom: '24px' }}>
              <div style={{ display: 'inline-flex', padding: '16px', background: 'rgba(59, 130, 246, 0.1)', borderRadius: '50%', color: 'var(--color-info)', marginBottom: '16px' }}>
                <Lock size={32} />
              </div>
              <h3 style={{ margin: '0 0 8px 0', fontSize: '1.2rem', color: 'var(--text-primary)' }}>Technician Verification</h3>
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                Please enter the 4-digit assembly PIN for Order #{directJobId} to unlock this job checklist.
              </p>
            </div>

            <form onSubmit={handleVerifyDirectPin} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <input
                  type="password"
                  pattern="[0-9]*"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  placeholder="••••"
                  value={enteredPin}
                  onChange={(e) => { setEnteredPin(e.target.value.replace(/[^0-9]/g, '')); setPinError(''); }}
                  style={{ width: '100%', background: 'var(--bg-input)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '12px', padding: '16px', fontSize: '1.8rem', textAlign: 'center', letterSpacing: '8px', outline: 'none', boxSizing: 'border-box' }}
                />
                {pinError && (
                  <div style={{ color: 'var(--color-danger)', fontSize: '0.72rem', marginTop: '6px', textAlign: 'center' }}>
                    {pinError}
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: '100%', padding: '14px', borderRadius: '12px', fontSize: '0.85rem', fontWeight: 'bold', cursor: 'pointer' }}
              >
                Verify & Unlock Checklist
              </button>
            </form>
          </div>
        ) : (
          <>
            {/* Header Bar */}
            <header className="app-header">
          <div className="header-brand">
            <div className="welcome-avatar">{(carpenterName || 'C').charAt(0).toUpperCase()}</div>
            <div className="header-brand-text">
              <h1>VikiField</h1>
              <div className="header-status-sub">
                <span className={`header-net-dot ${isOnline ? 'online' : 'offline'}`} />
                <span>{isOnline ? 'Online' : 'Offline'}</span>
                {gpsActive && <span style={{ color: 'var(--success)', fontWeight: 700 }}>• GPS</span>}
                {gpsError && <span style={{ color: 'var(--warning)', fontWeight: 700 }}>• No GPS</span>}
              </div>
            </div>
          </div>
          <div className="header-actions">
            {(syncStatus.pending || syncStatus.failed || syncStatus.conflicts) > 0 && (
              <button
                type="button"
                className="sync-status-pill"
                title="Click to inspect offline sync queue & conflicts"
                onClick={() => setShowSyncDrawer(prev => !prev)}
                style={{ cursor: 'pointer', border: 'none' }}
              >
                Sync: {syncStatus.pending} pending{syncStatus.failed ? `, ${syncStatus.failed} failed` : ''}{syncStatus.conflicts ? `, ${syncStatus.conflicts} conflict` : ''}
              </button>
            )}
            <button
              type="button"
              onClick={() => { setShowTutorial(true); setTutorialStep(0); }}
              className="btn-icon"
              aria-label="Open technician field guide"
              title="Technician Field Guide"
            >
              <HelpCircle size={18} />
            </button>
            <button
              type="button"
              onClick={() => setShowSettingsSheet(true)}
              className="btn-icon"
              aria-label="Open settings and account menu"
              title="Settings & Account"
            >
              <Settings size={18} />
            </button>
          </div>
        </header>

        {updateAvailable && (
          <div className="pwa-banner update">
            <div className="pwa-banner-text">
              <strong>App update ready</strong>
              <span>Tap reload to get the latest fixes.</span>
            </div>
            <div className="pwa-banner-actions">
              <button type="button" className="pwa-pill-btn" onClick={applyUpdate}>
                <RefreshCw size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                Reload
              </button>
            </div>
          </div>
        )}

        {showInstallBanner && !directJobId && (
          <div className="pwa-banner">
            <div className="pwa-banner-text">
              <strong>Install VikiField App</strong>
              <span>
                {isIos
                  ? 'Tap Share in Safari, then "Add to Home Screen".'
                  : 'Add to home screen for faster offline field access.'}
              </span>
            </div>
            <div className="pwa-banner-actions">
              {canInstall && (
                <button type="button" className="pwa-pill-btn" onClick={promptInstall}>
                  <Download size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                  Install
                </button>
              )}
              <button
                type="button"
                className="pwa-dismiss-btn"
                onClick={dismissInstall}
                aria-label="Dismiss install prompt"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        )}

        {!isOnline && (
          <div style={{
            background: 'rgba(245, 158, 11, 0.18)',
            borderBottom: '1px solid rgba(245, 158, 11, 0.35)',
            color: '#fde68a',
            padding: '6px 12px',
            fontSize: '0.72rem',
            textAlign: 'center',
            fontWeight: 600,
          }}>
            Offline Mode — changes saved locally{syncStatus.pending > 0 ? ` (${syncStatus.pending} queued)` : ''}
          </div>
        )}

        {toast && (
          <div style={{
            margin: '8px 12px 0',
            padding: '10px 12px',
            borderRadius: '8px',
            fontSize: '0.75rem',
            fontWeight: 600,
            background: toast.type === 'error' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)',
            border: `1px solid ${toast.type === 'error' ? 'rgba(239, 68, 68, 0.45)' : 'rgba(16, 185, 129, 0.45)'}`,
            color: toast.type === 'error' ? '#fecaca' : '#a7f3d0',
          }}>
            {toast.message}
          </div>
        )}

        {showSyncDrawer && syncQueueItems.length > 0 && (
          <div style={{
            margin: '8px 12px',
            padding: '12px',
            borderRadius: '10px',
            background: 'rgba(15, 23, 42, 0.95)',
            border: '1px solid rgba(251, 191, 36, 0.35)',
            fontSize: '0.75rem',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <strong>Offline Sync Queue ({syncQueueItems.length})</strong>
              <button type="button" onClick={() => setShowSyncDrawer(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {syncQueueItems.map(item => (
                <div key={item.idempotencyKey} style={{ padding: '8px', borderRadius: '6px', background: 'rgba(30, 41, 59, 0.8)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <span><strong>{item.type}</strong> ({item.data?.orderId || item.idempotencyKey})</span>
                    <span style={{ color: item.status === 'conflict' ? '#f87171' : '#fbbf24' }}>{item.status}</span>
                  </div>
                  {item.lastError && <div style={{ color: '#fca5a5', fontSize: '0.68rem', marginTop: '4px' }}>{item.lastError}</div>}
                  <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: '4px 10px', fontSize: '0.68rem' }}
                      onClick={() => { retrySyncCommand(item.idempotencyKey); setLocalUpdateCounter(c => c + 1); }}
                    >
                      Retry / Force Sync
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '4px 10px', fontSize: '0.68rem' }}
                      onClick={() => { discardSyncCommand(item.idempotencyKey); setLocalUpdateCounter(c => c + 1); }}
                    >
                      Discard
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}


        {/* SMS Notification Banner simulation */}
        {smsNotification && (
          <div className="mock-notification-banner">
            <div className="mock-notification-content">
              <strong>{smsNotification.title || 'Customer Message'}</strong>
              {smsNotification.deliveryStatus && (
                <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {smsNotification.deliveryStatus}
                </span>
              )}
              <p>{smsNotification.text}</p>
              {smsNotification.allowManualSend && (
              <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                <a 
                  href={`https://wa.me/${smsNotification.waPhone}?text=${smsNotification.encodedMsg}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="share-wa-btn"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '6px 12px',
                    fontSize: '11px',
                    backgroundColor: '#25D366',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    textDecoration: 'none',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  <MessageCircle size={12} />
                  Send WhatsApp
                </a>
                <a 
                  href={`sms:${smsNotification.smsPhone}?body=${smsNotification.encodedMsg}`}
                  className="share-sms-btn"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '6px 12px',
                    fontSize: '11px',
                    backgroundColor: '#3b82f6',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    textDecoration: 'none',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  <Send size={12} />
                  Send SMS
                </a>
              </div>
              )}
            </div>
            <button 
              type="button" 
              className="btn-close-notif" 
              onClick={() => setSmsNotification(null)}
            >
              Close
            </button>
          </div>
        )}

        {/* MAIN SCROLL VIEW */}
        <main ref={mainContentRef} className="app-main-content">
          {selectedJobId && job && (
            <div className="technician-action-banner">
              <div>
                <strong>Ready for your next action</strong>
                <span>{nextActionLabel}</span>
              </div>
              <span className="technician-sync-dot" aria-label="Offline sync enabled" />
            </div>
          )}

          {/* DASHBOARD TAB OVERVIEW */}
          {activeTab === 'dashboard' && (
            <CarpenterDashboard 
              availability={availability}
              setAvailability={setAvailability}
              jobs={jobs}
              carpenterName={carpenterName}
              setActiveTab={setActiveTab}
              setSelectedJobId={setSelectedJobId}
            />
          )}

          {/* JOB LIST / DASHBOARD VIEW */}
          {activeTab === 'jobs' && !selectedJobId && (
            <CarpenterJobList
              carpenterName={carpenterName}
              activeJobs={activeJobs}
              walletSummary={walletSummary}
              setSelectedJobId={setSelectedJobId}
              refetchJobs={refetchJobs}
            />
          )}

          {/* WALLET VIEW */}
          {activeTab === 'wallet' && !selectedJobId && (
            <CarpenterWallet
              walletSummary={walletSummary}
            />
          )}

          {/* JOB DETAIL SCREEN */}
          {selectedJobId && job && (
            <CarpenterJobDetail
              job={job}
              directJobId={directJobId}
              carpenterUpiId={
                (carpentersData?.items || []).find(
                  c => c.id === job.assignedCarpenterId || c.name === carpenterName
                )?.upiId || ''
              }
              collectionMode={collectionMode}
              setCollectionMode={setCollectionMode}
              upiTransactionRef={upiTransactionRef}
              setUpiTransactionRef={setUpiTransactionRef}
              setEnteredOtp={setEnteredOtp}
              setOtpError={setOtpError}
              getMaskedValue={getMaskedValue}
              t={t}
              isCompletedMoreThan24Hours={isCompletedMoreThan24Hours}
              setShowRejectForm={setShowRejectForm}
              handleStartTransit={handleStartTransit}
              getWhatsAppShareLink={getWhatsAppShareLink}
              carpenterName={carpenterName}
              stateManager={stateManager}
              refetchJobs={refetchJobs}
              handleChecklistToggle={handleChecklistToggle}
              uploadingPhoto={uploadingPhoto}
              handleClearPhoto={handleClearPhoto}
              handlePhotoChange={handlePhotoChange}
              handleMockPhoto={handleMockPhoto}
              showDamageForm={showDamageForm}
              setShowDamageForm={setShowDamageForm}
              damagePartName={damagePartName}
              setDamagePartName={setDamagePartName}
              damageNotes={damageNotes}
              setDamageNotes={setDamageNotes}
              damagePhotos={damagePhotos}
              compressingDamage={compressingDamage}
              setCompressingDamage={setCompressingDamage}
              setDamagePhotos={setDamagePhotos}
              selectedJobId={selectedJobId}
              handleMockDamagePhoto={handleMockDamagePhoto}
              handleDamageSubmit={handleDamageSubmit}
              showExtraChargeForm={showExtraChargeForm}
              setShowExtraChargeForm={setShowExtraChargeForm}
              chargeType={chargeType}
              setChargeType={setChargeType}
              chargeAmount={chargeAmount}
              setChargeAmount={setChargeAmount}
              chargeNotes={chargeNotes}
              setChargeNotes={setChargeNotes}
              chargeReceipt={chargeReceipt}
              setChargeReceipt={setChargeReceipt}
              handleMockReceiptPhoto={handleMockReceiptPhoto}
              handleExtraChargeSubmit={handleExtraChargeSubmit}
              isReadyToComplete={isReadyToComplete}
              handleSendOtp={handleSendOtp}
              enteredOtp={enteredOtp}
              handleVerifyOtp={handleVerifyOtp}
              otpError={otpError}
              resendCooldown={resendCooldown}
              sendingOtp={sendingOtp}
              verifyingOtp={verifyingOtp}
              handleSendPreClosureFeedback={handleSendPreClosureFeedback}
              handleSignatureSave={handleSignatureSave}
              handleSendFeedbackWhatsApp={handleSendFeedbackWhatsApp}
              newCommentText={newCommentText}
              setNewCommentText={setNewCommentText}
              handleSendComment={handleSendComment}
              commentsEndRef={commentsEndRef}
            />
          )}

          {selectedJobId && !job && (
            <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <AlertTriangle size={28} style={{ color: 'var(--color-warning)', marginBottom: '12px' }} />
              <h3 style={{ margin: '0 0 8px 0', color: 'var(--text-primary)', fontSize: '1rem' }}>Job not loaded</h3>
              <p style={{ margin: '0 0 16px 0', fontSize: '0.78rem', lineHeight: 1.5 }}>
                We could not load this forwarded job yet. Check the link and try again.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  stateManager.fetchJobFromServer?.(selectedJobId).then(fetchedJob => {
                    if (fetchedJob) refetchJobs();
                  });
                }}
                style={{ padding: '10px 14px', borderRadius: '10px', fontWeight: 700 }}
              >
                Retry Loading Job
              </button>
            </div>
          )}

          {/* Reject / Skip Order Modal */}
          {showRejectForm && (
            <div className="modal-overlay" onClick={() => setShowRejectForm(false)}>
              <div className="modal-content" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                  <h3 style={{ color: 'var(--danger-color)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <AlertTriangle size={20} /> Reject Order
                  </h3>
                  <button className="btn-close" onClick={() => setShowRejectForm(false)}>✕</button>
                </div>
                <div style={{ padding: '0 16px 16px' }}>
                  <div className="form-group">
                    <label>Reason for Rejection *</label>
                    <select value={rejectReason} onChange={e => setRejectReason(e.target.value)}>
                      <option value="">-- Select Reason --</option>
                      <option value="Out of service area">Out of service area</option>
                      <option value="Schedule conflict / No time">Schedule conflict / No time</option>
                      <option value="Vehicle breakdown">Vehicle breakdown</option>
                      <option value="Customer requested reschedule">Customer requested reschedule</option>
                      <option value="Incomplete tools / materials">Incomplete tools / materials</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  {rejectReason === 'Other' && (
                    <div className="form-group" style={{ marginTop: '10px' }}>
                      <label>Specify Reason *</label>
                      <textarea
                        value={customRejectReason}
                        onChange={e => setCustomRejectReason(e.target.value)}
                        placeholder="Please specify the reason..."
                        rows={3}
                      />
                    </div>
                  )}

                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '12px 0 16px' }}>
                    Rejecting this order will unassign it from you and notify the dispatcher immediately. This action cannot be undone.
                  </p>

                  <div className="modal-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setShowRejectForm(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ backgroundColor: 'var(--danger-color)', borderColor: 'var(--danger-color)' }}
                      onClick={() => {
                        const finalReason = rejectReason === 'Other'
                          ? customRejectReason.trim()
                          : rejectReason;
                        if (!finalReason) {
                          alert('Please select a reason, or type one in the "Other" field.');
                          return;
                        }
                        const targetJob = job || findJobById(selectedJobId);
                        const targetId = targetJob?.id || targetJob?.orderId || selectedJobId;
                        stateManager.rejectJob(targetId, carpenterName, finalReason, targetJob);
                        setShowRejectForm(false);
                        setRejectReason('');
                        setCustomRejectReason('');
                        setSelectedJobId(null);
                        setActiveTab('jobs');
                        refetchJobs();
                      }}
                    >
                      Confirm Reject
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

        </main>

        {/* BOTTOM TAB NAV BAR */}
        {!directJobId && !isKeyboardVisible && (
          <nav className="app-bottom-nav">
            <button 
              type="button" 
              className={`nav-tab-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('dashboard');
                setSelectedJobId(null);
              }}
            >
              <LayoutDashboard size={18} />
              <span>Dashboard</span>
            </button>

            <button 
              type="button" 
              className={`nav-tab-btn ${activeTab === 'jobs' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('jobs');
                setSelectedJobId(null); // Go back to list when tab toggles
              }}
            >
              <span className="nav-tab-icon-wrap">
                <CheckSquare size={18} />
                {activeJobs.length > 0 && (
                  <span className="nav-badge-count">{activeJobs.length}</span>
                )}
              </span>
              <span>Jobs</span>
            </button>
            
            <button 
              type="button" 
              className={`nav-tab-btn ${activeTab === 'wallet' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('wallet');
                setSelectedJobId(null); // Go back to list when tab toggles
              }}
            >
              <CreditCard size={18} />
              <span>Wallet</span>
            </button>
          </nav>
        )}

        <TutorialOverlay 
          showTutorial={showTutorial && !directJobId}
          setShowTutorial={setShowTutorial}
          tutorialStep={tutorialStep}
          setTutorialStep={setTutorialStep}
        />

        {showSettingsSheet && (
          <div className="settings-sheet-overlay" onClick={() => setShowSettingsSheet(false)}>
            <div className="settings-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="settings-sheet-handle" />
              <div className="settings-sheet-header">
                <h3>{carpenterName}</h3>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => setShowSettingsSheet(false)}
                  aria-label="Close settings"
                >
                  <X size={18} />
                </button>
              </div>

              <div>
                <div className="settings-section-label">Language</div>
                <div className="settings-lang-pills">
                  {[
                    { code: 'en', label: 'English' },
                    { code: 'hi', label: 'हिंदी' },
                    { code: 'ta', label: 'தமிழ்' },
                    { code: 'kn', label: 'ಕನ್ನಡ' },
                    { code: 'te', label: 'తెలుగు' },
                    { code: 'mr', label: 'मराठी' },
                  ].map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      className={`settings-lang-pill ${appLang === item.code ? 'active' : ''}`}
                      onClick={() => handleLanguageChange({ target: { value: item.code } })}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-action-list">
                <button
                  type="button"
                  className="settings-action-row"
                  onClick={toggleTheme}
                >
                  <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                  {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
                </button>

                <button
                  type="button"
                  className="settings-action-row"
                  onClick={() => {
                    setShowSettingsSheet(false);
                    setShowTutorial(true);
                    setTutorialStep(0);
                  }}
                >
                  <span>App Guide &amp; Tutorial</span>
                  <HelpCircle size={18} />
                </button>

                {canInstall && (
                  <button
                    type="button"
                    className="settings-action-row"
                    onClick={async () => {
                      await promptInstall();
                      setShowSettingsSheet(false);
                    }}
                  >
                    <span>Install App to Home Screen</span>
                    <Download size={18} />
                  </button>
                )}

                {onLogout && (
                  <button
                    type="button"
                    className="settings-action-row danger"
                    onClick={() => {
                      setShowSettingsSheet(false);
                      onLogout();
                    }}
                  >
                    <span>{t('logout')}</span>
                    <LogOut size={18} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

      </>
    )}
  </div>
</div>
);
}

