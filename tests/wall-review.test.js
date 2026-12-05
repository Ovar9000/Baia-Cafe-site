// reviewWallRows: which wall rows came from BAIA's own posts, and who to
// credit for reshared ones. Facebook is faked; nothing goes over the network.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reviewWallRows } from '../scripts/sync-guest-photos.js';

const PAGE = '640323492494372';
const POSTS = {
  [`${PAGE}_111`]: { id: `${PAGE}_111` }, // BAIA's own album
  [`${PAGE}_222`]: {
    id: `${PAGE}_222`,
    parent_id: '999_1',
    attachments: { data: [{ title: "Photos from Sugar At Manny's post" }] },
  },
  [`${PAGE}_333`]: { error: { message: 'Unsupported get request' } }, // deleted
};

function fakeFetch() {
  const seen = [];
  const fetchJson = async (url) => {
    const id = decodeURIComponent(url.split('/').pop().split('?')[0]);
    seen.push(id);
    return POSTS[id] ?? null;
  };
  return { fetchJson, seen };
}

describe('reviewWallRows', () => {
  it('flags every photo of an own post and credits reshares to the guest', async () => {
    const { fetchJson, seen } = fakeFetch();
    const rows = [`${PAGE}_111_p1`, `${PAGE}_111_p2`, `${PAGE}_222_p1`, `${PAGE}_222`];
    const { own, names } = await reviewWallRows(rows, { token: 't', pageNumericId: PAGE, fetchJson });
    assert.deepEqual(own, [`${PAGE}_111_p1`, `${PAGE}_111_p2`]);
    assert.equal(names.get(`${PAGE}_222_p1`), 'Sugar At Manny');
    assert.equal(names.get(`${PAGE}_222`), 'Sugar At Manny');
    assert.deepEqual(seen, [`${PAGE}_111`, `${PAGE}_222`], 'one lookup per post');
  });

  it('keeps posts it cannot look up, and never looks up tagged posts', async () => {
    const { fetchJson, seen } = fakeFetch();
    const rows = [`${PAGE}_333_p1`, `${PAGE}_444`, '100200300_555_p1'];
    const { own, names } = await reviewWallRows(rows, { token: 't', pageNumericId: PAGE, fetchJson });
    assert.deepEqual(own, []);
    assert.equal(names.size, 0);
    assert.ok(!seen.includes('100200300_555'));
  });

  it('does nothing without a token or page id', async () => {
    const { fetchJson, seen } = fakeFetch();
    const res = await reviewWallRows([`${PAGE}_111_p1`], { token: null, pageNumericId: PAGE, fetchJson });
    assert.deepEqual(res.own, []);
    assert.equal(seen.length, 0);
  });
});
