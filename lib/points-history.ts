export type PointsHistoryEntry = {
  id: string; recordedAt: string; category: 'snipe' | 'level_completion' | 'daily_participation' | 'streak_milestone' | 'purchase';
  change: number; balance: number; source: string;
};
export type PointsHistoryPage = { balance: number; entries: PointsHistoryEntry[]; nextCursor: string | null };
const categories = new Set(['snipe', 'level_completion', 'daily_participation', 'streak_milestone', 'purchase']);
export const historyCategories: Record<PointsHistoryEntry['category'], string> = {
  snipe: 'Snipe reward', level_completion: 'Game completion', daily_participation: 'Daily participation',
  streak_milestone: 'Streak milestone', purchase: 'Purchase',
};
export function historyCursor(value: string | null): boolean {
  return value === null || (/^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n);
}
export function readHistoryPage(value: unknown): PointsHistoryPage | null {
  const p = value as PointsHistoryPage;
  if (!p || !Number.isSafeInteger(p.balance) || p.balance < 0 || !Array.isArray(p.entries) || p.entries.length > 50
      || !(p.nextCursor === null || typeof p.nextCursor === 'string' && historyCursor(p.nextCursor))) return null;
  let previous: bigint | null = null;
  for (const e of p.entries) {
    if (!e || typeof e.id !== 'string' || !historyCursor(e.id) || previous !== null && BigInt(e.id) >= previous
        || typeof e.recordedAt !== 'string' || !Number.isFinite(Date.parse(e.recordedAt)) || !categories.has(e.category)
        || !Number.isSafeInteger(e.change) || !Number.isSafeInteger(e.balance) || e.balance < 0
        || typeof e.source !== 'string' || !e.source.trim()) return null;
    previous = BigInt(e.id);
  }
  if (p.nextCursor !== null && p.nextCursor !== p.entries.at(-1)?.id) return null;
  // Whitelist the public contract even if a bridge accidentally returns extra fields.
  return { balance: p.balance, nextCursor: p.nextCursor, entries: p.entries.map(e => ({
    id: e.id, recordedAt: e.recordedAt, category: e.category, change: e.change, balance: e.balance, source: e.source,
  })) };
}
