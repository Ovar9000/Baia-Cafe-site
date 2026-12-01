import { createClient } from '@supabase/supabase-js';
import { setCorsHeaders, isRateLimited, rejectUnlessAdmin, getSupabaseConfig, getRequiredEnv } from './_security.js';

/*
 * Admin board: Pasko Speedrun winners from the "BAIA: Brew of Burias" game.
 *   { action: 'list' }                         every winner, first place first
 *   { action: 'redeem', id, note }             staff hand over the drink (once only)
 *   { action: 'undo', id }                     undo a redeem made by mistake
 * Admin session or password required, like the other admin endpoints.
 */
const COLUMNS =
  'id, place, status, released_reason, first_name, last_name, name, email, claim_code, prize, claim_by, run_seconds, halfway_seconds, halfway_at, finished_at, claimed_at, redeemed_at, redeemed_note';

export default async function handler(req, res) {
  setCorsHeaders(req, res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const rl = isRateLimited(req, 'admin-game-winners', 30, 60_000);
  if (rl.limited) {
    res.setHeader('Retry-After', String(rl.retryAfter));
    return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
  }

  try {
    getRequiredEnv('ADMIN_PASSWORD');
  } catch {
    return res.status(500).json({ error: 'Server authentication configuration error. ADMIN_PASSWORD is not set.' });
  }

  try {
    if (await rejectUnlessAdmin(req, res)) return;

    let db;
    try {
      const { url, serviceKey } = getSupabaseConfig();
      db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    } catch {
      return res.status(500).json({ error: 'Server database configuration error. Please contact administrator.' });
    }

    const body = req.body || {};
    const action = body.action || 'list';

    if (action === 'redeem' || action === 'undo') {
      const id = typeof body.id === 'string' ? body.id : '';
      if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Missing winner id.' });
      const { data: row, error: getErr } = await db.from('game_winners').select(COLUMNS).eq('id', id).maybeSingle();
      if (getErr) return res.status(500).json({ error: 'Failed to read the winner.' });
      if (!row) return res.status(404).json({ error: 'Winner not found.' });

      if (action === 'redeem') {
        if (row.status !== 'winner') return res.status(409).json({ error: 'This place was released; it is not a winner.' });
        if (row.redeemed_at) return res.status(409).json({ error: 'This prize was already given.' });
        if (Date.now() > Date.parse(row.claim_by)) return res.status(409).json({ error: 'The claim deadline has passed.' });
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : '';
        // Only updates a row nobody redeemed yet, so two staff tapping at once give one drink.
        const { data, error } = await db
          .from('game_winners')
          .update({ redeemed_at: new Date().toISOString(), redeemed_note: note || null, updated_at: new Date().toISOString() })
          .eq('id', id)
          .is('redeemed_at', null)
          .select(COLUMNS);
        if (error) return res.status(500).json({ error: 'Failed to save.' });
        if (!data?.length) return res.status(409).json({ error: 'This prize was already given.' });
        return res.status(200).json({ success: true, winner: data[0] });
      }

      const { data, error } = await db
        .from('game_winners')
        .update({ redeemed_at: null, redeemed_note: null, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select(COLUMNS);
      if (error) return res.status(500).json({ error: 'Failed to save.' });
      return res.status(200).json({ success: true, winner: data?.[0] ?? null });
    }

    const { data, error } = await db
      .from('game_winners')
      .select(COLUMNS)
      .order('status', { ascending: false }) // 'winner' before 'released'
      .order('place', { ascending: true, nullsFirst: false })
      .order('finished_at', { ascending: true })
      .limit(200);
    if (error) {
      console.error('admin-game-winners: list failed', error);
      return res.status(500).json({ error: 'Failed to load game winners. Has supabase/2026-12-01-game-winners.sql been run?' });
    }
    return res.status(200).json({ success: true, winners: data || [] });
  } catch (err) {
    console.error('admin-game-winners error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
