import React from 'react';
import { pb, getUserRole } from '../utils/stateManager';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    this.setState({ error, errorInfo });

    if (typeof navigator !== 'undefined' && navigator.onLine && pb?.authStore?.isValid) {
      pb.collection('client_errors').create({
        message: String(error?.message || error || 'Unknown UI error').slice(0, 500),
        stack: String(error?.stack || '').slice(0, 2000),
        component_stack: String(errorInfo?.componentStack || '').slice(0, 2000),
        user_role: getUserRole() || 'unknown',
        url: typeof window !== 'undefined' ? window.location.href : '',
        timestamp: new Date().toISOString(),
      }, { $autoCancel: false }).catch(() => {});
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          padding: '24px',
          background: '#1e293b',
          color: '#f8fafc',
          borderRadius: '12px',
          border: '1px solid rgba(239, 68, 68, 0.4)',
          margin: '24px auto',
          maxWidth: '520px',
          fontFamily: 'system-ui, sans-serif',
        }}>
          <h2 style={{ margin: '0 0 8px 0', color: '#f87171' }}>Something went wrong</h2>
          <p style={{ margin: '0 0 16px 0', fontSize: '0.9rem', color: '#cbd5e1' }}>
            An unexpected error occurred. Your local changes are preserved.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: 'none',
              background: '#3b82f6',
              color: '#fff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reload Workspace
          </button>
          {import.meta.env.DEV && this.state.error && (
            <details style={{ whiteSpace: 'pre-wrap', marginTop: '16px', fontSize: '0.75rem', color: '#94a3b8' }}>
              <summary>Developer error details</summary>
              <br />
              {this.state.error.toString()}
              <br />
              {this.state.errorInfo && this.state.errorInfo.componentStack}
            </details>
          )}
        </div>
      );
    }
    return this.props.children;
  }
}
