import { createClient } from '@supabase/supabase-js';
import { getSupabaseConfig, isRateLimited } from './_security.js';
import { verifyGameWinner } from './_game-winner-signature.js';

/*
 * Receives Pasko Speedrun winners from the game server (server to server, no browser), signed
 * with GAME_WINNER_SECRET (see _game-winner-signature.js), and keeps game_winners in step.
 * Re-sends update the same row (by convex_id) and never touch what staff recorded (redeemed_at).
 */
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const rl = isRateLimited(req, 'game-winner', 60, 60_000);
  if (rl.limited) {
    res.setHeader('Retry-After', String(rl.retryAfter));
    return res.status(429).json({ error: 'Too many requests' });
  }

  const secret = process.env.GAME_WINNER_SECRET;
  if (!secret) {
    console.error('game-winner: GAME_WINNER_SECRET is not set');
    return res.status(500).json({ error: 'not_configured' });
  }

  const checked = verifyGameWinner(req.body, secret);
  if (checked.error) {
    const status = checked.error === 'bad_signature' || checked.error === 'stale' ? 401 : 400;
    return res.status(status).json({ error: checked.error });
  }

  let db;
  try {
    const { url, serviceKey } = getSupabaseConfig();
    db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  } catch {
    console.error('game-winner: Supabase service role is not configured');
    return res.status(500).json({ error: 'not_configured' });
  }

  // Connection test: signature good; check the table and its newest columns are there, write nothing.
  if (checked.ping) {
    const { error: readError } = await db
      .from('game_winners')
      .select('convex_id, halfway_seconds, halfway_at, redeemed_at')
      .limit(1);
    if (readError) {
      console.error('game-winner: ping could not read game_winners', readError);
      return res.status(500).json({ error: 'db_error', detail: 'game_winners table or its columns are missing' });
    }
    return res.status(200).json({ ok: true, ping: true, table: 'game_winners ready' });
  }

  const { error } = await db
    .from('game_winners')
    .upsert({ ...checked.row, updated_at: new Date().toISOString() }, { onConflict: 'convex_id' });
  if (error) {
    console.error('game-winner: upsert failed', error);
    return res.status(500).json({ error: 'db_error' });
  }
  return res.status(200).json({ ok: true });
}
