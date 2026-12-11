// src/App.jsx
import { lazy, Suspense, useState, useEffect } from 'react';
const AdminPortal = lazy(() => import('./components/AdminPortal'));
const CarpenterPortal = lazy(() => import('./components/CarpenterPortal'));
const CustomerPortal = lazy(() => import('./components/CustomerPortal'));
import { setActiveUser, setUserRole, authenticateUser, pb, fsaQueries } from './utils/stateManager';
import { getSessionUser } from './auth/session';
import { useQuery } from '@tanstack/react-query';

import { LogOut, Shield, Eye, EyeOff, Wifi, WifiOff, Lock, Smartphone, Monitor } from 'lucide-react';


export default function App() {
  const [user, setUser] = useState(null);
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [backendAvailable, setBackendAvailable] = useState(null);
  
  const { data: carpentersData = { items: [] } } = useQuery(fsaQueries.carpenters.all());
  const carpenters = carpentersData.items || [];
  
  const [showMobileFrame, setShowMobileFrame] = useState(() => {
    const stored = localStorage.getItem('fsa_show_mobile_frame');
    if (stored !== null) return stored === 'true';
    return true; // Default to true everywhere! Mobile CSS strips the mock frame, Desktop CSS shows the mock frame.
  });

  const [trackOrderId] = useState(() => new URLSearchParams(window.location.search).get('track'));
  const [directJobId] = useState(() => new URLSearchParams(window.location.search).get('job'));
  const [initialCarpenterTab] = useState(() => {
    const view = new URLSearchParams(window.location.search).get('view');
    return ['dashboard', 'jobs', 'wallet'].includes(view) ? view : 'dashboard';
  });

  // Load session from pb on mount
  useEffect(() => {

    const checkBackend = async () => {
      if (!navigator.onLine) {
        setBackendAvailable(false);
        return;
      }
      try {
        await pb.health.check({ timeout: 3000 });
        setBackendAvailable(true);
      } catch {
        setBackendAvailable(false);
      }
    };

    const checkAuth = () => {
      const sessionUser = getSessionUser(pb.authStore);
      if (sessionUser) {
        const u = {
          ...sessionUser,
          role: sessionUser.role || 'Super Admin',
          name: sessionUser.name || sessionUser.username || 'Admin',
        };
        setUser(u);
        setUserRole(u.role);
      }
    };
    checkAuth();
    checkBackend();

    // Monitor online status
    const handleOnline = () => { checkBackend(); };
    const handleOffline = () => { setBackendAvailable(false); };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!loginPhone.trim() || !loginPassword.trim()) {
      setLoginError('Please enter your phone number and password.');
      return;
    }
    setLoginLoading(true);
    setLoginError('');

    try {
      const result = await authenticateUser(loginPhone.trim(), loginPassword.trim());
      if (result.success) {
        const loggedInUser = result.user;
        setUser(loggedInUser);
        setActiveUser(loggedInUser);
        setUserRole(loggedInUser.role);
        // Request browser notification permission for admins
        if (loggedInUser.role !== 'Carpenter' && typeof Notification !== 'undefined' && Notification.permission === 'default') {
          Notification.requestPermission();
        }
      } else {
        setLoginError(result.error || 'Login failed. Check your credentials.');
      }
    } catch {
      setLoginError('An unexpected error occurred. Please try again.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleQuickLogin = (phone, password) => {
    setLoginPhone(phone);
    setLoginPassword(password);
  };

  const handleLogout = () => {
    pb.authStore.clear();
    localStorage.removeItem('fsa_logged_in_user');
    setUser(null);
    setLoginPhone('');
    setLoginPassword('');
    setLoginError('');
  };

  if (trackOrderId) {
    return <Suspense fallback={<div className="app-loading-state">Loading tracking portal...</div>}><CustomerPortal orderId={trackOrderId} /></Suspense>;
  }

  if (directJobId) {
    return <Suspense fallback={<div className="app-loading-state">Loading job...</div>}><div className="forwarded-job-shell"><CarpenterPortal directJobId={directJobId} carpenterName="Field Technician" isSimulator={false} /></div></Suspense>;
  }

  if (!user) {
    return (
      <div className="login-screen-wrapper">
        <div className="login-glass-card">
          <div className="login-header">
            <div className="login-header-icon" style={{ background: 'transparent', boxShadow: 'none', padding: 0 }}>
              <img src="/favicon.svg" alt="VikiField logo" style={{ width: 56, height: 56, borderRadius: 14 }} />
            </div>
            <h2>VikiField</h2>
            <p>Field Assembly &amp; Payout System</p>
            <div className={`login-online-badge ${backendAvailable ? 'online' : 'offline'}`}>
              {backendAvailable === null ? <><Wifi size={11} /> Connecting...</> : backendAvailable ? <><Wifi size={11} /> Server Mode</> : <><WifiOff size={11} /> Demo Mode</>}
            </div>
          </div>

          <form onSubmit={handleLogin} className="login-form">
            <div className="form-group-login">
              <label>Phone Number or Email</label>
              <input
                type="text"
                value={loginPhone}
                onChange={(e) => { setLoginPhone(e.target.value); setLoginError(''); }}
                placeholder="e.g. +91-95555-01234 or admin@timberflow.in"
                className="login-input"
                autoComplete="username"
              />
            </div>

            <div className="form-group-login">
              <label>Password</label>
              <div className="login-password-wrapper">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => { setLoginPassword(e.target.value); setLoginError(''); }}
                  placeholder="Enter your password"
                  className="login-input password-input"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="btn-toggle-password"
                  onClick={() => setShowPassword(!showPassword)}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="login-error-msg">
                <Shield size={13} />
                <span>{loginError}</span>
              </div>
            )}

            <button type="submit" className="btn-login-submit" disabled={loginLoading}>
              {loginLoading ? (
                <span className="login-spinner">Authenticating...</span>
              ) : (
                <><Lock size={14} /> Access Workspace</>
              )}
            </button>
          </form>

          {/* Demo Quick-Login Panel (only visible on localhost) */}
          {(window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && (
            <div className="login-profiles-helpers">
              <span className="helpers-title">
                <Shield size={10} /> Demo Accounts (password: <code>admin123</code> / <code>carpenter123</code>):
              </span>
              <div className="quick-profiles-grid">
                <button
                  type="button"
                  onClick={() => handleQuickLogin('+91-80000-00001', 'admin123')}
                  className="quick-profile-btn admin-btn"
                >
                  <span className="qp-role">Super Admin</span>
                  <span className="qp-email">+91-80000-00001</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickLogin('+91-80000-00002', 'admin123')}
                  className="quick-profile-btn"
                >
                  <span className="qp-role">Dispatcher</span>
                  <span className="qp-email">+91-80000-00002</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickLogin('+91-80000-00003', 'admin123')}
                  className="quick-profile-btn"
                >
                  <span className="qp-role">Inventory Mgr</span>
                  <span className="qp-email">+91-80000-00003</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickLogin('+91-80000-00004', 'admin123')}
                  className="quick-profile-btn"
                >
                  <span className="qp-role">CS Support</span>
                  <span className="qp-email">+91-80000-00004</span>
                </button>
                {/* Dynamic carpenter accounts loaded from data store */}
                {carpenters.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleQuickLogin(c.phone, 'carpenter123')}
                    className="quick-profile-btn carpenter-btn"
                  >
                    <span className="qp-role">Carpenter</span>
                    <span className="qp-email">{c.name} • {c.phone}</span>
                  </button>
                ))}
              </div>
              <p className="demo-mode-note">
                Demo mode: credentials are validated locally when PocketBase is offline.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  const isCarpenter = user.role === 'Carpenter';

  return (
    <Suspense fallback={<div className="app-loading-state">Loading workspace...</div>}>
      <>
      {/* Universal Top Switcher bar */}
      <div className="app-top-switcher-bar">
        <div className="switcher-info">
          <span>Active Session: <strong>{user.name}</strong></span>
          <span className="switcher-role-badge">{user.role}</span>
          <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: '11px' }}>({user.phone || user.email})</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center' }}>
          {isCarpenter && (
            <button
              type="button"
              onClick={() => {
                const nextVal = !showMobileFrame;
                setShowMobileFrame(nextVal);
                localStorage.setItem('fsa_show_mobile_frame', String(nextVal));
              }}
              className="btn-logout-switcher"
              style={{ marginRight: '12px', background: 'rgba(255, 255, 255, 0.1)', borderColor: 'rgba(255, 255, 255, 0.2)' }}
            >
              {showMobileFrame ? <Monitor size={13} /> : <Smartphone size={13} />}
              <span>{showMobileFrame ? 'Use Desktop View' : 'Use Mobile Frame'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="btn-logout-switcher"
          >
            <LogOut size={13} />
            <span>Logout &amp; Swap Role</span>
          </button>
        </div>
      </div>

      {isCarpenter ? (
        showMobileFrame ? (
          /* Render Carpenter Mobile App inside phone mock frame simulator */
          <div className="mobile-simulator-layout">
            <div className="mobile-phone-frame">
              <div className="mobile-screen-content">
                <CarpenterPortal carpenterName={user.name} initialTab={initialCarpenterTab} isSimulator={true} onLogout={handleLogout} />
              </div>
            </div>
          </div>
        ) : (
          /* Render Carpenter Mobile App full screen for desktop users */
          <div style={{ minHeight: 'calc(100vh - 50px)', background: 'var(--slate-950)' }}>
            <CarpenterPortal carpenterName={user.name} initialTab={initialCarpenterTab} isSimulator={false} onLogout={handleLogout} />
          </div>
        )
      ) : (
        /* Render Backend Desktop Dashboard */
        <AdminPortal />
      )}
      </>
    </Suspense>
  );
}
