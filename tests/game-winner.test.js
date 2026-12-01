/**
 * Signed winner copies from the "BAIA: Brew of Burias" game (api/game-winner.js).
 *
 * The fixed vector below is also asserted by the game's own tests (convex-tests/speedrun.test.ts
 * in the baiachristmas repo), so the sender and this receiver can't drift apart.
 *
 * Run:  node --test tests/game-winner.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { MAX_SKEW_MS, signGameWinner, validateWinner, verifyGameWinner } from '../api/_game-winner-signature.js';

const SECRET = 'test-secret';
const NOW = 1_800_000_000_000;

const WINNER = {
  convexId: 'k57abc123def456',
  place: 2,
  status: 'winner',
  releasedReason: null,
  firstName: 'Maria',
  lastName: 'Santos',
  name: 'Maria Santos',
  email: 'maria@example.com',
  code: 'PASKO-7K3M-Q9TD',
  runSeconds: 1500,
  levelTimes: [400, 400, 400],
  halfwaySeconds: 810,
  halfwayAt: '2026-12-01T09:48:00.000Z',
  finishedAt: '2026-12-01T10:00:00.000Z',
  claimedAt: '2026-12-01T10:01:00.000Z',
  prize: 'one drink: the BAIA Signature Coffee or any drink priced the same or lower',
  claimBy: '2027-01-31T23:59:59+08:00'
};

function signed(winner = WINNER, t = NOW, secret = SECRET) {
  const payload = JSON.stringify(winner);
  return { t, payload, sig: signGameWinner(secret, t, payload) };
}

describe('game winner signature', () => {
  it('matches the game server: HMAC-SHA256 of "t.payload", hex (shared fixed vector)', () => {
    assert.equal(
      signGameWinner('shared-secret', 1700000000000, '{"code":"PASKO-AAAA-BBBB"}'),
      'd3692dd634a60585f6266bf066046758f0f274119d1ce7724a1dae6454afd513'
    );
  });

  it('accepts a correctly signed winner and maps it to game_winners columns', () => {
    const res = verifyGameWinner(signed(), SECRET, NOW);
    assert.equal(res.error, undefined);
    assert.deepEqual(res.row, {
      convex_id: 'k57abc123def456',
      place: 2,
      status: 'winner',
      released_reason: null,
      first_name: 'Maria',
      last_name: 'Santos',
      name: 'Maria Santos',
      email: 'maria@example.com',
      claim_code: 'PASKO-7K3M-Q9TD',
      prize: WINNER.prize,
      claim_by: WINNER.claimBy,
      run_seconds: 1500,
      level_times: [400, 400, 400],
      halfway_seconds: 810,
      halfway_at: WINNER.halfwayAt,
      finished_at: WINNER.finishedAt,
      claimed_at: WINNER.claimedAt
    });
  });

  it('never sends redeemed fields, so a re-send cannot undo a drink staff already gave', () => {
    const { row } = verifyGameWinner(signed(), SECRET, NOW);
    assert.equal('redeemed_at' in row, false);
    assert.equal('redeemed_note' in row, false);
  });

  it('refuses a wrong secret, an edited payload, or an edited time', () => {
    assert.equal(verifyGameWinner(signed(WINNER, NOW, 'other-secret'), SECRET, NOW).error, 'bad_signature');
    const body = signed();
    assert.equal(verifyGameWinner({ ...body, payload: body.payload.replace('Maria', 'Mario') }, SECRET, NOW).error, 'bad_signature');
    assert.equal(verifyGameWinner({ ...body, t: NOW + 1 }, SECRET, NOW).error, 'bad_signature');
  });

  it('refuses requests older or newer than 5 minutes (no replays later)', () => {
    assert.equal(verifyGameWinner(signed(WINNER, NOW - MAX_SKEW_MS), SECRET, NOW).error, undefined);
    assert.equal(verifyGameWinner(signed(WINNER, NOW - MAX_SKEW_MS - 1), SECRET, NOW).error, 'stale');
    assert.equal(verifyGameWinner(signed(WINNER, NOW + MAX_SKEW_MS + 1), SECRET, NOW).error, 'stale');
  });

  it('fails closed without a secret, and on malformed bodies', () => {
    assert.equal(verifyGameWinner(signed(), '', NOW).error, 'not_configured');
    assert.equal(verifyGameWinner(null, SECRET, NOW).error, 'bad_request');
    assert.equal(verifyGameWinner({ t: NOW, payload: '{}', sig: 'short' }, SECRET, NOW).error, 'bad_request');
    const notJson = 'not json';
    assert.equal(verifyGameWinner({ t: NOW, payload: notJson, sig: signGameWinner(SECRET, NOW, notJson) }, SECRET, NOW).error, 'bad_request');
  });

  it('refuses a signed winner with bad fields', () => {
    const bad = [
      { place: 6 },
      { place: 0 },
      { status: 'drawn' },
      { email: '' },
      { code: 'FREE-COFFEE' },
      { finishedAt: 'yesterday' },
      { levelTimes: [1.5, 2, 3] },
      { halfwaySeconds: 810.5 },
      { halfwayAt: 'midway' },
      { firstName: 'x'.repeat(41) }
    ];
    for (const change of bad) {
      assert.equal(verifyGameWinner(signed({ ...WINNER, ...change }), SECRET, NOW).error, 'bad_winner', JSON.stringify(change));
    }
  });

  it('accepts a winner sent before halfway splits existed (no split fields)', () => {
    const { halfwaySeconds, halfwayAt, ...older } = WINNER;
    const res = validateWinner(older);
    assert.equal(res.error, undefined);
    assert.equal(res.row.halfway_seconds, null);
    assert.equal(res.row.halfway_at, null);
  });

  it('a signed {"ping":true} is a connection test, not a winner; unsigned or padded pings are refused', () => {
    const ping = '{"ping":true}';
    assert.deepEqual(verifyGameWinner({ t: NOW, payload: ping, sig: signGameWinner(SECRET, NOW, ping) }, SECRET, NOW), { ping: true });
    assert.equal(verifyGameWinner({ t: NOW, payload: ping, sig: signGameWinner('other', NOW, ping) }, SECRET, NOW).error, 'bad_signature');
    const padded = '{"ping":true,"place":1}';
    assert.equal(verifyGameWinner({ t: NOW, payload: padded, sig: signGameWinner(SECRET, NOW, padded) }, SECRET, NOW).error, 'bad_winner');
  });

  it('a released winner keeps its reason and has no place', () => {
    const res = validateWinner({ ...WINNER, place: null, status: 'released', releasedReason: 'fake run' });
    assert.equal(res.row.status, 'released');
    assert.equal(res.row.place, null);
    assert.equal(res.row.released_reason, 'fake run');
  });
});
