import crypto from 'crypto';

/*
 * Signed winner copies from the "BAIA: Brew of Burias" game server (Convex, convex/speedrun.ts
 * in the baiachristmas repo). Body: { t, payload, sig } where
 *   t       sender's clock, ms since epoch
 *   payload the winner as a JSON string
 *   sig     hex HMAC-SHA256 of `${t}.${payload}` with GAME_WINNER_SECRET
 * The signature covers the exact payload string, so the body can be parsed by anything on the way.
 * Requests older or newer than 5 minutes are refused, so a captured one can't be replayed later.
 *
 * A payload of exactly {"ping":true} is a connection test (the game's admin:testBoard): it proves
 * the URL and the shared secret match, and the endpoint checks the table, but nothing is written.
 */
export const MAX_SKEW_MS = 5 * 60 * 1000;

export function signGameWinner(secret, t, payload) {
  return crypto.createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
}

/** Returns the parsed winner, or { error } saying why the request was refused. */
export function verifyGameWinner(body, secret, now = Date.now()) {
  if (!secret) return { error: 'not_configured' };
  if (!body || typeof body !== 'object') return { error: 'bad_request' };
  const { t, payload, sig } = body;
  if (!Number.isFinite(t) || typeof payload !== 'string' || typeof sig !== 'string' || !/^[a-f0-9]{64}$/.test(sig)) {
    return { error: 'bad_request' };
  }
  if (Math.abs(now - t) > MAX_SKEW_MS) return { error: 'stale' };
  const expected = signGameWinner(secret, t, payload);
  if (!crypto.timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expected, 'utf8'))) return { error: 'bad_signature' };
  let w;
  try {
    w = JSON.parse(payload);
  } catch {
    return { error: 'bad_request' };
  }
  if (w && typeof w === 'object' && w.ping === true && Object.keys(w).length === 1) return { ping: true };
  return validateWinner(w);
}

const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const iso = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/** Checks the winner's fields and maps them to game_winners columns. */
export function validateWinner(w) {
  if (!w || typeof w !== 'object') return { error: 'bad_winner' };
  const placeOk = w.place === null || (Number.isInteger(w.place) && w.place >= 1 && w.place <= 5);
  const ok =
    str(w.convexId, 64) &&
    placeOk &&
    (w.status === 'winner' || w.status === 'released') &&
    str(w.firstName, 40) &&
    str(w.lastName, 40) &&
    str(w.name, 90) &&
    str(w.email, 254) &&
    /^PASKO-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(w.code ?? '') &&
    str(w.prize, 200) &&
    iso(w.claimBy) &&
    iso(w.finishedAt) &&
    iso(w.claimedAt) &&
    Number.isInteger(w.runSeconds) &&
    Array.isArray(w.levelTimes) &&
    w.levelTimes.every((n) => Number.isInteger(n)) &&
    (w.halfwaySeconds == null || Number.isInteger(w.halfwaySeconds)) &&
    (w.halfwayAt == null || iso(w.halfwayAt));
  if (!ok) return { error: 'bad_winner' };
  return {
    row: {
      convex_id: w.convexId,
      place: w.place,
      status: w.status,
      released_reason: w.status === 'released' ? String(w.releasedReason ?? 'released').slice(0, 200) : null,
      first_name: w.firstName,
      last_name: w.lastName,
      name: w.name,
      email: w.email,
      claim_code: w.code,
      prize: w.prize,
      claim_by: w.claimBy,
      run_seconds: w.runSeconds,
      level_times: w.levelTimes,
      halfway_seconds: w.halfwaySeconds ?? null,
      halfway_at: w.halfwayAt ?? null,
      finished_at: w.finishedAt,
      claimed_at: w.claimedAt,
    },
  };
}
