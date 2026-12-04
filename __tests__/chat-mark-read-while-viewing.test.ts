import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// SRS-211.7 (#1522): a private message arriving while the recipient is already looking at that
// conversation is marked read without them navigating anywhere. The marking itself is SRS-212.5's shared
// path (#465) and SRS-211.6 (#1521) covers what the server does with it; nothing new is built for this
// card. What belongs here is the browser's half -- the decision of WHEN to call it.
//
// That decision matters because the realtime subscription is not per-conversation: this page is handed
// every message the student can see, in any conversation, so the list's order and previews stay right
// (#457). Without a guard, opening one conversation would quietly mark messages read in all of them.
//
// vitest runs here with environment 'node' and there is no React testing library, so these read the
// component the way the other Chat tests do. Several assert ORDER rather than mere presence: a guard that
// exists but runs after the call it is meant to guard is not a guard.
const root = process.cwd();
const page = readFileSync(root + '/app/messages/[conversationId]/page.tsx', 'utf8');

// The body of a function declaration, by matching braces, so a test can say what happens INSIDE it.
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
const addMessage = body('function addMessage(');
const markRead = body('async function markRead(');

// Returns true when `first` appears before `second` inside `text`, with both present.
function precedes(text: string, first: string, second: string): boolean {
  const a = text.indexOf(first);
  const b = text.indexOf(second);
  return a >= 0 && b >= 0 && a < b;
}

describe('SRS-211.7 a message arriving in the open conversation', () => {
  it('marks it read without the student navigating anywhere', () => {
    expect(addMessage).toContain('void markRead()');
  });

  it('does not mark anything read for a message the student sent themselves', () => {
    expect(addMessage).toContain('if (message.sender_id !== meRef.current) void markRead();');
  });
});

describe('SRS-211.7 a message arriving anywhere else', () => {
  it('leaves this page before it can reach markRead', () => {
    // The ORDER is the requirement. The early return has to come first, or every conversation's messages
    // would be marked read by whichever one happens to be open.
    expect(precedes(addMessage, 'if (message.conversation_id !== conversationId) return;', 'markRead'),
      'the conversation check must come before the mark-read call').toBe(true);
  });

  it('still refreshes the Messages list, which is why the guard is needed at all', () => {
    // This runs for every conversation -- proof the handler really is given other conversations' messages,
    // so the guard above is load-bearing rather than defensive decoration.
    expect(precedes(addMessage, 'CHAT_ACTIVITY_EVENT', 'if (message.conversation_id !== conversationId) return;')).toBe(true);
  });
});

describe('SRS-211.7 an unrelated page being open is not viewing', () => {
  it('refuses to mark read unless this conversation is on screen and the tab is in front', () => {
    expect(markRead).toContain("if (!shownRef.current || document.visibilityState !== 'visible') return;");
  });

  it('puts that refusal before the request, not after it', () => {
    expect(precedes(markRead, 'shownRef.current', 'fetch('),
      'a background tab must not reach the network').toBe(true);
  });

  it('retries when the student comes back to the tab', () => {
    // Messages that arrived while the tab was hidden are marked on return, not lost.
    expect(page).toContain("const onVisible = () => { if (document.visibilityState === 'visible') void markRead(); };");
    expect(page).toContain("document.addEventListener('visibilitychange', onVisible)");
  });
});

describe('SRS-211.7 it reuses the one mark-read path', () => {
  it('calls the existing endpoint and defines no second one', () => {
    expect(markRead).toContain('/api/conversations/${encodeURIComponent(conversationId)}/read');
    // One request site in the whole page: opening and live arrival share it.
    expect(page.split('/read`').length - 1, 'exactly one mark-read request site').toBe(1);
  });

  it('does not stampede the endpoint when several messages land at once', () => {
    // A burst collapses into one more pass instead of one request per message.
    expect(markRead).toContain('if (marking.current) { markAgain.current = true; return; }');
    expect(markRead).toContain('} while (markAgain.current);');
  });

  it('leaves the student marked read next time if the request fails', () => {
    // A failure is swallowed deliberately; the next message, visit or tab return tries again.
    expect(markRead).toContain('catch {');
    expect(markRead).toContain('marking.current = false;');
  });
});
