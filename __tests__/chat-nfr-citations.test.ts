import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PHOTO_MAX_BYTES, PHOTO_TOO_LARGE } from '../lib/chat-photo';
import { GIF_MAX_BYTES, GIF_TOO_LARGE } from '../lib/chat-gif';

// LP's twelve non-functional requirements, SRS-NFR-26 to SRS-NFR-37, each cited at the code that satisfies
// it.
//
// Why this test exists: on 2026-12-11 an audit found eight of the twelve cited nowhere in the repository at
// all, and one of those eight -- SRS-NFR-29, the five-second upload timeout -- turned out never to have been
// implemented. Nobody noticed because nothing pointed at it. A requirement whose number appears nowhere is
// a requirement nobody can check, so this test keeps the pointers in place.
//
// It asserts that the citation exists and sits in the right file. It cannot assert that the requirement is
// MET -- that is what the audit and the suites for each clause are for.

const ROOT = process.cwd().replace(/\\/g, '/');
const SOURCE_DIRS = ['app', 'lib', 'components', 'supabase'];
const EXTENSIONS = ['.ts', '.tsx', '.sql', '.css'];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.next') continue;
    const full = `${dir}/${entry}`;
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (EXTENSIONS.some((ext) => entry.endsWith(ext))) out.push(full);
  }
  return out;
}

const files = SOURCE_DIRS.flatMap((dir) => walk(`${ROOT}/${dir}`));
const source = new Map(files.map((path) => [path.slice(ROOT.length + 1), readFileSync(path, 'utf8')]));

/** Files citing SRS-NFR-<n>, with no partial matches: NFR-3 must not be found inside NFR-37. */
function citedIn(n: number): string[] {
  const pattern = new RegExp(`SRS-NFR-${n}(?![0-9])`);
  return [...source.entries()].filter(([, text]) => pattern.test(text)).map(([path]) => path).sort();
}

const LP_NFRS = [26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37];

// The file each requirement must be cited in. Where two halves of a requirement live apart, both are named.
const HOME: Record<number, string[]> = {
  26: ['app/api/conversations/[id]/messages/route.ts'],
  27: ['app/messages/[conversationId]/page.tsx', 'lib/realtime-client.ts'],
  28: ['lib/chat-upload-timeout.ts', 'lib/chat-photo.ts', 'lib/chat-gif.ts'],
  29: ['lib/chat-upload-timeout.ts'],
  30: ['lib/chat-upload-timeout.ts'],
  31: ['lib/realtime-client.ts', 'app/messages/page.tsx'],
  32: ['app/api/conversations/[id]/leave/route.ts', 'app/api/group-invitations/[id]/accept/route.ts'],
  33: ['app/api/conversations/[id]/members/route.ts'],
  34: ['supabase/migrations/20260929164656_create_socialu.sql'],
  35: ['supabase/migrations/20260929164656_create_socialu.sql'],
  36: ['supabase/migrations/20260929164656_create_socialu.sql'],
  37: ['app/messages/[conversationId]/page.tsx'],
};

describe('every one of LP\'s twelve NFRs is cited in the code', () => {
  it.each(LP_NFRS)('SRS-NFR-%i is cited somewhere', (n) => {
    expect(citedIn(n).length).toBeGreaterThan(0);
  });

  it.each(LP_NFRS)('SRS-NFR-%i is cited where it is satisfied', (n) => {
    for (const home of HOME[n]) expect(citedIn(n)).toContain(home);
  });

  it('covers twelve and not a number that is somebody else\'s', () => {
    // NFR-25 belongs to LN and NFR-38 to MS. If either shows up in this list, the list has drifted.
    expect(LP_NFRS).toHaveLength(12);
    expect(LP_NFRS).not.toContain(25);
    expect(LP_NFRS).not.toContain(38);
  });
});

describe('the citations that were wrong rather than missing', () => {
  it('names SRS-NFR-26 where the limit is enforced, not only on the unused table', () => {
    const table = 'supabase/migrations/20260929164656_create_socialu.sql';
    const elsewhere = citedIn(26).filter((path) => path !== table && path !== 'supabase/schema.sql');
    expect(elsewhere).toContain('app/api/conversations/[id]/messages/route.ts');
    // The 500 is really there, in the route that takes the message.
    expect(source.get('app/api/conversations/[id]/messages/route.ts')).toContain('text.length > 500');
  });

  it('states one size for a conversation photo or GIF, in the SRS and in the code', () => {
    // SRS-NFR-28 said "10 MB or less" until 11 December 2026 while every other statement of the limit
    // said 15 MB, so the app accepted files its own timing requirement said nothing about. It was amended
    // to 15 rather than the rest of Chat being lowered to 10. These assertions tie the figures together:
    // change the requirement or either constant alone and this fails.
    const srs = readFileSync(`${ROOT}/documentation/SocialU_SRS_Editable.md`, 'utf8');
    const clause = srs.split('#### SRS-NFR-28, LP')[1].split('Traces to:')[0];
    const stated = clause.match(/of (\d+) MB or less/);
    expect(stated?.[1], 'SRS-NFR-28 no longer states a size in MB').toBe('15');
    const bytes = Number(stated![1]) * 1_000_000;
    expect(PHOTO_MAX_BYTES).toBe(bytes);
    expect(GIF_MAX_BYTES).toBe(bytes);
    expect(PHOTO_TOO_LARGE).toContain(`${stated![1]} MB`);
    expect(GIF_TOO_LARGE).toContain(`${stated![1]} MB`);
    // The database is the gate that actually refuses, so it has to hold the same number.
    const seed = source.get('supabase/migrations/20260929164656_create_socialu.sql') ?? '';
    const policies = [...seed.matchAll(/\('chat_(?:photo|gif)','[^']+',(\d+)\)/g)].map((m) => Number(m[1]));
    expect(policies).toHaveLength(4);
    expect([...new Set(policies)]).toEqual([bytes]);
  });

  it('records the amendment in Appendix C rather than changing the figure quietly', () => {
    // An approved requirement that changes without an entry in the revision record is how SRS-201.21 came
    // to drift (#1646). One number is still an amendment.
    const srs = readFileSync(`${ROOT}/documentation/SocialU_SRS_Editable.md`, 'utf8');
    expect(srs).toContain('| LP Chat, 11 December 2026 (NFR-28 size) |');
  });

  it('no longer describes the sizes as disagreeing, because they do not', () => {
    for (const path of ['lib/chat-photo.ts', 'lib/chat-gif.ts', 'lib/chat-upload-timeout.ts']) {
      const text = source.get(path) ?? '';
      expect(text).toMatch(/SRS-NFR-28/);
      expect(text).toMatch(/15 MB/);
      // "10 MB" may still appear as history -- what must not come back is the claim of a live mismatch.
      expect(text).not.toMatch(/wider than NFR-28/);
      expect(text).not.toMatch(/Reconciling the two figures/);
    }
  });

  it('keeps SRS-NFR-29 pointing at an abort rather than a promise', () => {
    const timeout = source.get('lib/chat-upload-timeout.ts') ?? '';
    expect(timeout).toContain('SRS-NFR-29');
    expect(timeout).toContain('UPLOAD_TIMEOUT_MS = 5000');
    expect(timeout).toContain('controller.abort()');
  });

  it('cites SRS-NFR-34 and SRS-NFR-35 in the file that holds their unique indexes', () => {
    const schema = source.get('supabase/migrations/20260929164656_create_socialu.sql') ?? '';
    expect(schema).toContain("CREATE UNIQUE INDEX group_current_owner ON group_memberships(conversation_id) WHERE role = 'owner' AND left_at IS NULL");
    expect(schema).toContain("CREATE UNIQUE INDEX group_current_admin ON group_memberships(conversation_id) WHERE role = 'administrator' AND left_at IS NULL");
  });

  it('cites SRS-NFR-36 in the file that holds the one-conversation-per-pair constraint', () => {
    const schema = source.get('supabase/migrations/20260929164656_create_socialu.sql') ?? '';
    expect(schema).toContain('UNIQUE (private_student_low, private_student_high)');
  });
});

describe('the latency requirements point at a push, not a poll', () => {
  const realtime = () => source.get('lib/realtime-client.ts') ?? '';

  it('SRS-NFR-27 sits on the broadcast that delivers a message', () => {
    const text = realtime();
    const at = text.indexOf('SRS-NFR-27');
    expect(at).toBeGreaterThan(-1);
    expect(text.slice(at, at + 600)).toContain("event: 'message_created'");
  });

  it('SRS-NFR-31 sits on the broadcast that carries a read', () => {
    const text = realtime();
    const at = text.indexOf('SRS-NFR-31');
    expect(at).toBeGreaterThan(-1);
    expect(text.slice(at, at + 600)).toContain("event: 'messages_read'");
  });

  it('there is still no polling interval in Chat for those five seconds to be spent on', () => {
    // The one setInterval in the conversation area belongs to the recorder's elapsed-time display.
    const page = source.get('app/messages/[conversationId]/page.tsx') ?? '';
    const list = source.get('app/messages/page.tsx') ?? '';
    expect(page).not.toContain('setInterval');
    expect(list).not.toContain('setInterval');
  });
});
