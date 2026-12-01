import React, { useState, useEffect } from 'react';
import { 
  QrCode, 
  Users, 
  Activity, 
  Lock, 
  AlertCircle,
  Trophy
} from 'lucide-react';
import DailyStandeeView from './DailyStandeeView.jsx';
import RewardsRosterView from './RewardsRosterView.jsx';
import CustomerActivityView from './CustomerActivityView.jsx';
import GameWinnersView from './GameWinnersView.jsx';
import '../styles/loyalty.css';

function getTabFromPath() {
  if (typeof window === 'undefined') return 'qr';
  const path = window.location.pathname.toLowerCase();
  if (path.includes('/activity')) return 'activity';
  if (path.includes('/winners')) return 'winners';
  if (path.includes('/rewards')) return 'rewards';
  return 'qr';
}

export default function AdminPortal({ initialTab }) {
  const [activeTab, setActiveTab] = useState(initialTab || getTabFromPath());
  const [password, setPassword] = useState('');
  const [adminSession, setAdminSession] = useState(() => sessionStorage.getItem('baia_admin_session') || '');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Cached state across all three tabs
  const [tokenData, setTokenData] = useState(null);
  const [loadingToken, setLoadingToken] = useState(false);

  const [rewardsMembers, setRewardsMembers] = useState([]);
  const [rewardsSummary, setRewardsSummary] = useState({ totalMembers: 0, readyCount: 0, nearingCount: 0 });
  const [loadingRewards, setLoadingRewards] = useState(false);

  const [activityData, setActivityData] = useState(null);
  const [loadingActivity, setLoadingActivity] = useState(false);

  // Sync browser back/forward history
  useEffect(() => {
    document.body.classList.add('admin-body');
    return () => {
      document.body.classList.remove('admin-body');
    };
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setActiveTab(getTabFromPath());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Check saved admin SESSION (signed, 8h) on mount — never store raw password
  useEffect(() => {
    const savedSession = sessionStorage.getItem('baia_admin_session');
    if (savedSession) {
      validateSavedSession(savedSession);
    }
  }, []);

  const validateSavedSession = async (sess) => {
    try {
      setAuthLoading(true);
      setAuthError('');
      // Validate session token against token endpoint (password empty)
      const res = await fetch('/api/admin-rewards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Session': sess },
        body: JSON.stringify({ adminSession: sess })
      });
      if (!res.ok) {
        sessionStorage.removeItem('baia_admin_session');
        setIsAuthenticated(false);
        setAuthError('Session expired. Please log in again.');
        return;
      }
      // Session valid — fetch daily token with same session
      const tRes = await fetch('/api/admin-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Session': sess },
        body: JSON.stringify({ adminSession: sess, password: '' })
      });
      // admin-token requires password for issuance; fall back to asking login for QR
      // Mark authenticated for roster/activity, QR tab will prompt re-login if needed
      setIsAuthenticated(true);
      setAdminSession(sess);
      if (tRes.ok) {
        const tData = await tRes.json();
        if (tData?.token) setTokenData(tData);
      }
    } catch (err) {
      setIsAuthenticated(false);
      setAuthError('Connection error validating admin session.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (!password) return;

    try {
      setAuthLoading(true);
      setAuthError('');

      const res = await fetch('/api/admin-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Invalid credentials.');
      }

      setTokenData(data);
      setIsAuthenticated(true);
      // Store only the short-lived signed session — clear raw password from memory/storage
      if (data.adminSession) {
        sessionStorage.setItem('baia_admin_session', data.adminSession);
        setAdminSession(data.adminSession);
      }
      sessionStorage.removeItem('baia_admin_pass');
      setPassword('');
    } catch (err) {
      setAuthError(err.message || 'Authentication failed.');
      setIsAuthenticated(false);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLock = () => {
    sessionStorage.removeItem('baia_admin_session');
    sessionStorage.removeItem('baia_admin_pass');
    setIsAuthenticated(false);
    setAdminSession('');
    setPassword('');
    setTokenData(null);
    setRewardsMembers([]);
    setActivityData(null);
  };

  const switchTab = (tab) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    const targetUrl =
      tab === 'activity' ? '/admin/activity/' : tab === 'rewards' ? '/admin/rewards/' : tab === 'winners' ? '/admin/winners/' : '/admin/';
    window.history.pushState(null, '', targetUrl);
  };

  const authHeaders = (sess) => ({
    'Content-Type': 'application/json',
    ...(sess ? { 'X-Admin-Session': sess } : {})
  });

  const fetchDailyToken = async (pass) => {
    try {
      setLoadingToken(true);
      const sess = adminSession || sessionStorage.getItem('baia_admin_session') || '';
      const res = await fetch('/api/admin-token', {
        method: 'POST',
        headers: authHeaders(sess),
        body: JSON.stringify(sess ? { adminSession: sess } : { password: pass || password })
      });
      const data = await res.json();
      if (res.ok && data.token) {
        setTokenData(data);
        if (data.adminSession) {
          sessionStorage.setItem('baia_admin_session', data.adminSession);
          setAdminSession(data.adminSession);
        }
      } else if (res.status === 401) {
        handleLock();
      }
    } catch (err) {
      console.error('Error fetching token:', err);
    } finally {
      setLoadingToken(false);
    }
  };

  const fetchRewards = async (pass) => {
    try {
      setLoadingRewards(true);
      const sess = adminSession || sessionStorage.getItem('baia_admin_session') || '';
      const res = await fetch('/api/admin-rewards', {
        method: 'POST',
        headers: authHeaders(sess),
        body: JSON.stringify(sess ? { adminSession: sess } : { password: pass || password })
      });
      const data = await res.json();
      if (res.ok) {
        setRewardsMembers(data.members || []);
        setRewardsSummary(data.summary || { totalMembers: 0, readyCount: 0, nearingCount: 0 });
      } else if (res.status === 401) {
        handleLock();
      }
    } catch (err) {
      console.error('Error fetching rewards:', err);
    } finally {
      setLoadingRewards(false);
    }
  };

  const fetchActivity = async (pass) => {
    try {
      setLoadingActivity(true);
      const sess = adminSession || sessionStorage.getItem('baia_admin_session') || '';
      const res = await fetch('/api/admin-activity', {
        method: 'POST',
        headers: authHeaders(sess),
        body: JSON.stringify(sess ? { adminSession: sess } : { password: pass || password })
      });
      const data = await res.json();
      if (res.ok) {
        setActivityData(data);
      } else if (res.status === 401) {
        handleLock();
      }
    } catch (err) {
      console.error('Error fetching activity:', err);
    } finally {
      setLoadingActivity(false);
    }
  };

  return (
    <div 
      className="admin-portal-wrapper" 
      style={{ 
        width: '100%',
        maxWidth: '920px', 
        margin: '0 auto', 
        minHeight: '100vh', 
        background: '#F8FAFC',
        boxSizing: 'border-box',
        overflowX: 'hidden'
      }}
    >
      {/* Top Header */}
      <header className="loyalty-header no-print" style={{ 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'space-between', 
        flexWrap: 'wrap', 
        gap: '12px',
        padding: 'clamp(12px, 2.5vw, 16px) clamp(12px, 3vw, 20px)',
        background: '#FFFFFF',
        borderBottom: '1px solid #E2E8F0',
        width: '100%',
        boxSizing: 'border-box'
      }}>
        <a href="/" className="loyalty-logo-lockup" style={{ minWidth: 0, flexShrink: 1 }}>
          <img src="/images/Logo.webp" alt="BAIA Cafe Logo" className="loyalty-logo-img" />
          <div style={{ minWidth: 0 }}>
            <div className="loyalty-logo-title">BAIA CAFÉ</div>
            <div className="loyalty-logo-sub" style={{ fontSize: '0.64rem' }}>
              {activeTab === 'qr'
                ? 'BARISTA & ADMIN PORTAL'
                : activeTab === 'rewards'
                  ? 'BARISTA INSIGHTS & REWARDS'
                  : activeTab === 'winners'
                    ? 'GAME PRIZE WINNERS'
                    : 'CUSTOMER ACTIVITY DASHBOARD'}
            </div>
          </div>
        </a>

        {/* Top Navigation Tabs */}
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          flexWrap: 'wrap', 
          gap: '6px',
          maxWidth: '100%'
        }}>
          {/* Tab 1: Daily Standee QR */}
          <button
            type="button"
            onClick={() => switchTab('qr')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 12px',
              borderRadius: '9999px',
              fontSize: '0.78rem',
              fontWeight: activeTab === 'qr' ? 700 : 600,
              color: activeTab === 'qr' ? '#FFFFFF' : '#64748B',
              background: activeTab === 'qr' ? '#131314' : '#F1F5F9',
              border: 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            <QrCode size={14} style={{ flexShrink: 0 }} />
            <span>Daily Standee QR</span>
          </button>

          {/* Tab 2: Rewards Roster */}
          <button
            type="button"
            onClick={() => switchTab('rewards')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 12px',
              borderRadius: '9999px',
              fontSize: '0.78rem',
              fontWeight: activeTab === 'rewards' ? 700 : 600,
              color: activeTab === 'rewards' ? '#FFFFFF' : '#64748B',
              background: activeTab === 'rewards' ? '#131314' : '#F1F5F9',
              border: 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            <Users size={14} style={{ flexShrink: 0 }} />
            <span>Rewards Roster</span>
          </button>

          {/* Tab 3: Customer Activity */}
          <button
            type="button"
            onClick={() => switchTab('activity')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 12px',
              borderRadius: '9999px',
              fontSize: '0.78rem',
              fontWeight: activeTab === 'activity' ? 700 : 600,
              color: activeTab === 'activity' ? '#FFFFFF' : '#64748B',
              background: activeTab === 'activity' ? '#131314' : '#F1F5F9',
              border: 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            <Activity size={14} style={{ flexShrink: 0 }} />
            <span>Customer Activity</span>
          </button>

          {/* Tab 4: Game prize winners (BAIA: Brew of Burias) */}
          <button
            type="button"
            onClick={() => switchTab('winners')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 12px',
              borderRadius: '9999px',
              fontSize: '0.78rem',
              fontWeight: activeTab === 'winners' ? 700 : 600,
              color: activeTab === 'winners' ? '#FFFFFF' : '#64748B',
              background: activeTab === 'winners' ? '#131314' : '#F1F5F9',
              border: 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            <Trophy size={14} style={{ flexShrink: 0 }} />
            <span>Game Winners</span>
          </button>

          {isAuthenticated && (
            <button 
              onClick={handleLock}
              style={{
                background: '#F1F5F9',
                border: 'none',
                padding: '6px 10px',
                borderRadius: '9999px',
                fontSize: '0.76rem',
                fontWeight: 600,
                color: '#475569',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0
              }}
            >
              Lock
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main style={{ 
        padding: 'clamp(16px, 3vw, 24px) clamp(12px, 3vw, 20px)', 
        flex: 1,
        width: '100%',
        boxSizing: 'border-box',
        overflowX: 'hidden'
      }}>
        {!isAuthenticated ? (
          <div className="auth-card" style={{ maxWidth: '400px', margin: '40px auto 0 auto', background: '#FFFFFF', padding: '32px', borderRadius: '16px', boxShadow: '0 4px 20px rgba(0,0,0,0.06)' }}>
            <div className="auth-header-icon" style={{ background: '#FEF3C7', color: '#D97706', width: '48px', height: '48px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px auto' }}>
              <Lock size={24} />
            </div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, textAlign: 'center', marginBottom: '8px', color: '#0F172A' }}>Admin Portal Access</h3>
            <p style={{ fontSize: '0.875rem', color: '#64748B', textAlign: 'center', marginBottom: '24px' }}>
              Enter the store admin password to access the standee QR code, customer rewards, activity insights, and game prize winners.
            </p>

            {authError && (
              <div style={{
                background: '#FEF2F2',
                border: '1px solid #FCA5A5',
                color: '#B91C1C',
                borderRadius: '10px',
                padding: '10px 14px',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                marginBottom: '16px'
              }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleLoginSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                aria-label="Admin password"
                placeholder="Enter admin password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoFocus
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: '10px',
                  border: '1.5px solid #CBD5E1',
                  fontSize: '0.95rem',
                  boxSizing: 'border-box'
                }}
              />
              <button
                type="submit"
                disabled={authLoading}
                style={{
                  background: '#131314',
                  color: '#FFFFFF',
                  padding: '12px 16px',
                  borderRadius: '10px',
                  border: 'none',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  cursor: 'pointer'
                }}
              >
                {authLoading ? 'Authenticating...' : 'Unlock Portal'}
              </button>
            </form>
          </div>
        ) : (
          <div key={activeTab} className="admin-tab-pane">
            {activeTab === 'qr' && (
              <DailyStandeeView 
                password={adminSession || password}
                tokenData={tokenData}
                setTokenData={setTokenData}
                loadingToken={loadingToken}
                fetchDailyToken={fetchDailyToken}
              />
            )}

            {activeTab === 'rewards' && (
              <RewardsRosterView 
                password={adminSession || password}
                members={rewardsMembers}
                setMembers={setRewardsMembers}
                summary={rewardsSummary}
                setSummary={setRewardsSummary}
                loading={loadingRewards}
                setLoading={setLoadingRewards}
                fetchInsights={fetchRewards}
              />
            )}

            {activeTab === 'winners' && (
              <GameWinnersView
                password={adminSession || password}
                authHeaders={authHeaders}
                onUnauthorized={handleLock}
              />
            )}

            {activeTab === 'activity' && (
              <CustomerActivityView 
                password={adminSession || password}
                data={activityData}
                setData={setActivityData}
                loading={loadingActivity}
                setLoading={setLoadingActivity}
                fetchActivity={fetchActivity}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
