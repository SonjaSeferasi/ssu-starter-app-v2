import { expect, it } from 'vitest';
import { readHistoryPage } from '../lib/points-history';
const entry = { id: '9007199254740993', recordedAt: '2026-12-08T12:00:00Z', category: 'snipe', change: 25, balance: 25, source: 'Snipe #1 (photo unavailable)' };
it('whitelists public history fields, including when a bridge returns media or identity data', () => {
  const value = readHistoryPage({ balance: 25, nextCursor: entry.id, owner: 'private', entries: [{ ...entry, photoUrl: 'private-media', auth_id: 'private' }] });
  expect(value).toEqual({ balance: 25, nextCursor: entry.id, entries: [entry] });
});
it('rejects malformed balances, duplicate/reversed pages and invalid continuation boundaries', () => {
  expect(readHistoryPage({ balance: 25, entries: [entry, entry], nextCursor: null })).toBeNull();
  expect(readHistoryPage({ balance: 25, entries: [entry], nextCursor: '1' })).toBeNull();
  expect(readHistoryPage({ balance: Number.MAX_SAFE_INTEGER + 1, entries: [], nextCursor: null })).toBeNull();
  expect(readHistoryPage({ balance: 25, entries: [{ ...entry, recordedAt: 'yesterday' }], nextCursor: null })).toBeNull();
});
