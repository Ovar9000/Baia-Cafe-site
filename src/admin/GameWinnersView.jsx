import React, { useEffect, useRef, useState } from 'react';
import { Trophy, Search, RotateCw, CheckCircle2, Undo2, AlertCircle } from 'lucide-react';
import { formatManilaDateTime } from '../lib/loyaltyHelpers';

/*
 * Pasko Speedrun winners from the "BAIA: Brew of Burias" game: the first 5 people to finish win a
 * drink (the Signature Coffee or anything priced the same or lower; drinks only, not
 * transferable). The game sends each winner here as they claim. Staff check the code and an ID,
 * then tap "Give drink".
 */

function runTime(sec) {
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

const pill = (bg, fg) => ({
  display: 'inline-block',
  padding: '2px 10px',
  borderRadius: '9999px',
  background: bg,
  color: fg,
  fontSize: '0.72rem',
  fontWeight: 800,
  whiteSpace: 'nowrap'
});

/** Public announcements use first name and last initial (what winners agreed to in the game). */
function announceAs(w) {
  if (w.first_name && w.last_name) return `${w.first_name} ${w.last_name.trim()[0].toUpperCase()}.`;
  return w.name;
}

export default function GameWinnersView({ password, authHeaders, onUnauthorized }) {
  const [winners, setWinners] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const fetched = useRef(false);

  const call = async (payload) => {
    const res = await fetch('/api/admin-game-winners', {
      method: 'POST',
      headers: authHeaders(password),
      body: JSON.stringify({ adminSession: password, ...payload })
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) onUnauthorized();
    if (!res.ok) throw new Error(data.error || 'Request failed.');
    return data;
  };

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await call({ action: 'list' });
      setWinners(data.winners || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (password && !fetched.current) {
      fetched.current = true;
      load();
    }
  }, [password]);

  const act = async (w, action) => {
    if (action === 'redeem' && !window.confirm(`Give ${w.name} their drink now? Check the code ${w.claim_code} and an ID first.`)) return;
    if (action === 'undo' && !window.confirm(`Undo the drink given to ${w.name}?`)) return;
    try {
      setBusyId(w.id);
      setError('');
      const data = await call({ action, id: w.id });
      if (data.winner) setWinners((list) => list.map((x) => (x.id === w.id ? data.winner : x)));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const q = query.trim().toLowerCase().replace(/[\s-]/g, '');
  const shown = winners.filter(
    (w) =>
      !q ||
      w.name.toLowerCase().replace(/\s/g, '').includes(q) ||
      w.email.toLowerCase().includes(q) ||
      w.claim_code.toLowerCase().replace(/-/g, '').includes(q)
  );
  const active = winners.filter((w) => w.status === 'winner');
  const given = active.filter((w) => w.redeemed_at).length;

  return (
    <div className="admin-tab-pane" style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}>
          <h2 style={{ fontSize: 'clamp(1.15rem, 3.5vw, 1.35rem)', fontWeight: 800, color: '#0F172A', margin: 0 }}>
            Pasko Speedrun Winners
          </h2>
          <p style={{ fontSize: '0.82rem', color: '#64748B', margin: '4px 0 0 0', lineHeight: 1.4 }}>
            First 5 to finish “BAIA: Brew of Burias” win one drink: the Signature Coffee or any drink priced the same or lower.
            Drinks only, not food. Not transferable: check the code and an ID with the same name.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', borderRadius: '9999px',
            background: '#FFFFFF', border: '1.5px solid #CBD5E1', color: '#1E293B', fontSize: '0.8rem', fontWeight: 700,
            cursor: 'pointer', flexShrink: 0
          }}
        >
          <RotateCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '12px' }}>
        <div style={{ background: 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)', border: '1.5px solid #F59E0B', borderRadius: '16px', padding: '16px 18px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <Trophy size={28} color="#B45309" />
          <div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#78350F', lineHeight: 1.1 }}>{active.length} / 5</div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#B45309' }}>Winners named</div>
          </div>
        </div>
        <div style={{ background: '#FFFFFF', border: '1.5px solid #E2E8F0', borderRadius: '16px', padding: '16px 18px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <CheckCircle2 size={28} color="#15803D" />
          <div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0F172A', lineHeight: 1.1 }}>{given}</div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>Drinks given</div>
          </div>
        </div>
      </div>

      {error && (
        <div style={{ background: '#FEF2F2', border: '1px solid #FCA5A5', color: '#B91C1C', borderRadius: '10px', padding: '10px 14px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertCircle size={16} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#FFFFFF', border: '1.5px solid #CBD5E1', borderRadius: '10px', padding: '8px 12px' }}>
        <Search size={16} color="#64748B" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, email or code (PASKO-…)"
          aria-label="Search winners"
          style={{ border: 'none', outline: 'none', flex: 1, fontSize: '0.9rem', minWidth: 0 }}
        />
      </label>

      {!loading && winners.length === 0 && !error && (
        <p style={{ color: '#64748B', fontSize: '0.9rem', textAlign: 'center', margin: '24px 0' }}>
          No winners yet. They appear here the moment a finisher claims their place in the game.
        </p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {shown.map((w) => {
          const released = w.status !== 'winner';
          const expired = !w.redeemed_at && Date.now() > Date.parse(w.claim_by);
          return (
            <div
              key={w.id}
              style={{
                background: '#FFFFFF', border: `1.5px solid ${w.redeemed_at ? '#86EFAC' : '#E2E8F0'}`, borderRadius: '14px',
                padding: '14px 16px', display: 'flex', flexWrap: 'wrap', gap: '10px 16px', alignItems: 'center',
                opacity: released ? 0.55 : 1
              }}
            >
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#B45309', minWidth: '44px' }}>
                {released ? '–' : `#${w.place}`}
              </div>
              <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                <div style={{ fontWeight: 800, color: '#0F172A', textDecoration: released ? 'line-through' : 'none' }}>{w.name}</div>
                <div style={{ fontSize: '0.8rem', color: '#475569', overflowWrap: 'anywhere' }}>{w.email}</div>
                {!released && (w.first_name || w.name) && (
                  <div style={{ fontSize: '0.75rem', color: '#B45309', fontWeight: 700, marginTop: '2px' }}>
                    Announce as: {announceAs(w)}
                  </div>
                )}
                <div style={{ fontSize: '0.75rem', color: '#64748B', marginTop: '2px' }}>
                  Finished {formatManilaDateTime(w.finished_at)}
                  {w.halfway_seconds != null ? ` · halfway ${runTime(w.halfway_seconds)}` : ''} · run {runTime(w.run_seconds)}
                </div>
              </div>
              <div style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontWeight: 800, fontSize: '0.95rem', color: '#1E293B' }}>{w.claim_code}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {released ? (
                  <span style={pill('#F1F5F9', '#475569')}>Released{w.released_reason ? `: ${w.released_reason}` : ''}</span>
                ) : w.redeemed_at ? (
                  <>
                    <span style={pill('#DCFCE7', '#166534')}>Given {formatManilaDateTime(w.redeemed_at)}</span>
                    <button
                      onClick={() => act(w, 'undo')}
                      disabled={busyId === w.id}
                      title="Undo"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', color: '#64748B', cursor: 'pointer', fontSize: '0.75rem' }}
                    >
                      <Undo2 size={14} /> Undo
                    </button>
                  </>
                ) : expired ? (
                  <span style={pill('#FEE2E2', '#991B1B')}>Claim deadline passed</span>
                ) : (
                  <button
                    onClick={() => act(w, 'redeem')}
                    disabled={busyId === w.id}
                    style={{ background: '#131314', color: '#FFFFFF', border: 'none', borderRadius: '9999px', padding: '8px 16px', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
                  >
                    {busyId === w.id ? 'Saving…' : 'Give drink'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
