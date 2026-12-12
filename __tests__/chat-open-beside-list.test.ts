import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHAT_ACTIVITY_EVENT, CHAT_READ_EVENT, announceRead } from '../lib/chat-events';

// SRS-216.2 (#1657): a conversation opens beside the list, the open row is marked, and the address still
// names the conversation.
//
// Measured in the running app before this card: opening a conversation fetched /api/conversations once and
// /api/group-invitations twice -- a full reload of the list to clear one unread dot. The list is mounted for
// the whole of Chat since SRS-216.1, so it can be told what was read instead of asked to fetch everything
// again. After: zero of each.

const root = process.cwd();
const read = (path: string) => readFileSync(`${root}/${path}`, 'utf8');
const list = read('app/messages/conversation-list.tsx');
const conversation = read('app/messages/[conversationId]/page.tsx');
const events = read('lib/chat-events.ts');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SRS-216.2 the read is announced, not fetched', () => {
  it('announceRead names the conversation that was read', () => {
    const sent: Event[] = [];
    vi.stubGlobal('window', { dispatchEvent: (event: Event) => { sent.push(event); return true; } });
    announceRead('17');
    expect(sent).toHaveLength(1);
    const event = sent[0] as CustomEvent<{ conversationId: string }>;
    expect(event.type).toBe(CHAT_READ_EVENT);
    expect(event.detail.conversationId).toBe('17');
  });

  it('is its own event, not the one that makes everything refetch', () => {
    expect(CHAT_READ_EVENT).not.toBe(CHAT_ACTIVITY_EVENT);
    expect(CHAT_READ_EVENT).toBe('socialu-chat-read');
  });

  it('the conversation page announces the read rather than chat activity', () => {
    const marking = conversation.slice(conversation.indexOf('/read`'), conversation.indexOf('/read`') + 700);
    expect(marking).toContain('announceRead(conversationId)');
    expect(marking).not.toContain('CHAT_ACTIVITY_EVENT');
  });

  it('a sent or received message still refreshes the list in full', () => {
    // SRS-212.4 and #457: order and previews change for every conversation, so that one stays a refetch.
    expect(conversation).toContain('window.dispatchEvent(new Event(CHAT_ACTIVITY_EVENT))');
  });
});

describe('SRS-216.2 the list clears the dot from what it holds', () => {
  const handler = list.slice(list.indexOf('CHAT_READ_EVENT, read'), list.length);

  it('listens for the read event', () => {
    expect(list).toContain("window.addEventListener(CHAT_READ_EVENT, read)");
    expect(list).toContain('window.removeEventListener(CHAT_READ_EVENT, read)');
  });

  it('clears unread for that conversation only, in state', () => {
    const body = list.slice(list.indexOf('const read = (event: Event)'), list.indexOf('window.addEventListener(CHAT_READ_EVENT'));
    expect(body).toContain('conversation.id === id && conversation.unread');
    expect(body).toContain('unread: false');
    // The point of the card: no request goes out to clear a dot.
    expect(body).not.toContain('fetch(');
    expect(body).not.toContain('setRefresh');
  });

  it('ignores an event that names no conversation', () => {
    const body = list.slice(list.indexOf('const read = (event: Event)'), list.indexOf('window.addEventListener(CHAT_READ_EVENT'));
    expect(body).toContain('if (!id) return;');
  });
});

describe('SRS-216.2 opening is a move inside Chat, and the address still names it', () => {
  it('a row is a link to the conversation, so the move stays client-side', () => {
    expect(list).toMatch(/<Link href=\{`\/messages\/\$\{encodeURIComponent\(conversation\.id\)\}`\}/);
  });

  it('the open row is marked for sight and for a screen reader', () => {
    expect(list).toContain("aria-current={conversation.id === openId ? 'page' : undefined}");
    const css = read('app/messages/messages.module.css');
    expect(css).toContain(".conversationItem[aria-current='page']");
  });

  it('the conversation keeps a route of its own, so a link to it still works', () => {
    expect(() => read('app/messages/[conversationId]/page.tsx')).not.toThrow();
    expect(conversation).toContain('useParams');
  });

  it('the events module explains why the read event exists', () => {
    expect(events).toContain('SRS-216.2');
    expect(events).toContain('SRS-212.4 is unchanged');
  });
});
