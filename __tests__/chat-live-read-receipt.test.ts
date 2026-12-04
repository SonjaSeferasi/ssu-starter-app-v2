import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// SRS-211.10 (#1531): the sender is told their private message was read while they are still looking at the
// conversation, instead of finding out by reloading. The server half -- who is told, and the silence a group
// keeps -- is covered against real SQL in __tests__/database/live-read-receipt.test.ts. This is the browser
// half: that the event is listened for at all, and that acting on it cannot disturb the conversation.
//
// vitest runs here with environment 'node' and there is no React testing library, so these read the source
// the way the other Chat tests do.
const root = process.cwd();
const client = readFileSync(root + '/lib/realtime-client.ts', 'utf8');
const page = readFileSync(root + '/app/messages/[conversationId]/page.tsx', 'utf8');
const migration = readFileSync(root + '/supabase/migrations/20261204120000_chat_live_read_receipt.sql', 'utf8');

function body(declaration: string): string {
  const start = page.indexOf(declaration);
  if (start < 0) throw new Error(`${declaration} is not in the conversation page`);
  let depth = 0;
  for (let i = page.indexOf('{', start); i < page.length; i += 1) {
    if (page[i] === '{') depth += 1;
    else if (page[i] === '}') { depth -= 1; if (depth === 0) return page.slice(start, i + 1); }
  }
  throw new Error(`${declaration} is never closed`);
}
const messagesRead = body('function messagesRead(');

describe('SRS-211.10 the read arrives as its own event', () => {
  it('is carried by a messages_read broadcast, not bolted onto message_created', () => {
    // A message that has just arrived has not been read yet, so message_created still carries nothing.
    expect(client).toContain("event: 'messages_read' }");
    expect(client).toContain('l.onRead?.(payload as ChatReadEvent)');
  });

  it('names the conversation and the message ids, and nothing else', () => {
    expect(client).toContain('export type ChatReadEvent = { conversation_id: string; message_ids: string[] };');
  });

  it('says whether, never when', () => {
    // SRS-211.8 keeps read_at unexposed; a live event must not become the way it leaks out.
    const type = client.slice(client.indexOf('export type ChatReadEvent'));
    expect(type.slice(0, type.indexOf('\n'))).not.toContain('read_at');
  });

  it('no longer claims a read is never delivered live', () => {
    // The old comment said the sender is told "by the next load". Leaving it would document the bug as
    // the design and send the next reader looking in the wrong place.
    expect(client).not.toContain('a live event never carries it');
  });
});

describe('SRS-211.10 the conversation page listens for it', () => {
  it('passes a handler to the shared subscription', () => {
    expect(page).toContain('subscribeToChat(addMessage, liveStatus, renamed, invited, reacted, photoDeleted, messagesRead)');
  });

  it('ignores a read in any other conversation', () => {
    expect(messagesRead).toContain("if (event.conversation_id !== conversationId) return;");
  });

  it('puts that check before it touches the messages on screen', () => {
    const guard = messagesRead.indexOf('conversation_id !== conversationId');
    const write = messagesRead.indexOf('setMessages');
    expect(guard, 'the guard must come first').toBeGreaterThan(-1);
    expect(write).toBeGreaterThan(guard);
  });
});

describe('SRS-211.10 acting on it cannot disturb the conversation', () => {
  it('flips a flag rather than merging anything in', () => {
    // A read is not new content. Merging would risk reordering or resurrecting a deleted message.
    expect(messagesRead).toContain('read: true');
    expect(messagesRead, 'a read must not go through the message merge').not.toContain('mergeMessages');
  });

  it('leaves every other message exactly as it was', () => {
    expect(messagesRead).toMatch(/current\.map\(/);
    expect(messagesRead).toContain('...message');
  });

  it('is silent about a message this page does not hold', () => {
    // map over what is on screen: an id we do not have is simply not found, never appended.
    expect(messagesRead).not.toContain('concat');
    expect(messagesRead).not.toContain('push(');
  });
});

describe('SRS-211.10 the broadcast reaches a browser at all', () => {
  it('goes through the session fan-out, not realtime.send', () => {
    // 20261117010000_realtime_session_revocation.sql rewrote every student-topic producer that existed at
    // the time to call socialu.send_to_active_sessions, which turns 'student:<uid>' into the
    // 'session:<uid>:<session_id>' topics the browser subscribes to and drops revoked sessions. Anything
    // written since has to call the wrapper itself. A direct realtime.send compiles, runs, reports success
    // and reaches nobody -- the RLS policy on realtime.messages admits only the per-session topic.
    expect(migration).toContain('PERFORM socialu.send_to_active_sessions(');
    expect(migration, 'a direct realtime.send here would silently reach nobody')
      .not.toMatch(/PERFORM realtime\.send\(/);
  });

  it('still names a student topic, which is what the fan-out expects', () => {
    // send_to_active_sessions rejects anything that is not 'student:%' and private.
    expect(migration).toContain("'student:' || author.auth_user_id::text, true);");
  });
});
