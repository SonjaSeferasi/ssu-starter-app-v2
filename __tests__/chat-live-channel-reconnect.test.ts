import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// SRS-212.10 (#1538): the live channel used to authenticate once and stay pinned to that token, so when it
// expired the connection dropped and nothing brought it back -- "Live updates paused" until the student
// reloaded or left Chat. These guard the recovery.
//
// vitest runs here with environment 'node' and there is no React testing library, and this module reaches
// for a Supabase client at import, so these read the source the way the other Chat tests do. Several assert
// how MANY times something appears, because the dangerous mistakes here are omissions: a guard dropped
// after an await, or a retry that never stops.
const root = process.cwd();
const client = readFileSync(root + '/lib/realtime-client.ts', 'utf8');

// The body of a function declaration. The opening brace is found by walking the PARAMETER list to its
// closing paren first: retryLater's signature carries an inline object type, and matching on the first '{'
// after the name locks onto that type literal instead of the body -- which silently returns a few
// characters and makes every assertion below pass vacuously or fail for the wrong reason.
function body(declaration: string): string {
  const start = client.indexOf(declaration);
  if (start < 0) throw new Error(`${declaration} is not in the realtime client`);
  let parens = 0;
  let i = client.indexOf('(', start);
  for (; i < client.length; i += 1) {
    if (client[i] === '(') parens += 1;
    else if (client[i] === ')') { parens -= 1; if (parens === 0) break; }
  }
  let depth = 0;
  for (let j = client.indexOf('{', i); j < client.length; j += 1) {
    if (client[j] === '{') depth += 1;
    else if (client[j] === '}') { depth -= 1; if (depth === 0) return client.slice(start, j + 1); }
  }
  throw new Error(`${declaration} is never closed`);
}
const retryLater = body('function retryLater(');
// A body that did not actually capture the function would make everything below meaningless.
if (retryLater.length < 400) throw new Error('retryLater body looks truncated: ' + retryLater.length + ' chars');

describe('SRS-212.10 the retry uses a token the server will accept', () => {
  it('asks accessToken, which renews, not storedAccessToken, which does not', () => {
    // Retrying with the stored token would offer the server the very token it just rejected.
    expect(retryLater).toContain('await accessToken()');
    expect(retryLater, 'the stored token is the expired one').not.toContain('storedAccessToken');
  });

  it('treats a failed refresh as no token rather than crashing the retry', () => {
    expect(retryLater).toMatch(/catch \{ token = null; \}/);
  });
});

describe('SRS-212.10 it backs off and stops', () => {
  it('doubles the wait up to a cap', () => {
    expect(retryLater).toContain('Math.min(retryIn * 2, RETRY_MAX_MS)');
    expect(client).toMatch(/RETRY_MAX_MS = \d+/);
  });

  it('runs one timer at a time', () => {
    // Two drops in quick succession must not start two reconnect loops.
    expect(retryLater).toContain('if (retryTimer || shared !== state) return;');
  });

  it('stops for good when the session is gone', () => {
    // Retrying forever against a signed-out session would be a lie told once a second.
    expect(retryLater).toContain("each((l) => l.onStatus('signed-out'))");
    const signedOut = retryLater.slice(retryLater.indexOf('if (!token)'));
    expect(signedOut.indexOf('stopRetrying()'), 'it must stop before reporting signed-out').toBeGreaterThan(-1);
    expect(signedOut.indexOf('stopRetrying()')).toBeLessThan(signedOut.indexOf("onStatus('signed-out')"));
  });

  it('resets the backoff once a subscribe succeeds', () => {
    // Otherwise a drop an hour later would wait the full thirty seconds.
    expect(client).toContain("if (status === 'SUBSCRIBED') {");
    const ok = client.slice(client.indexOf("if (status === 'SUBSCRIBED') {"));
    expect(ok.indexOf('stopRetrying()')).toBeLessThan(ok.indexOf("state.status = 'live'"));
    expect(body('function stopRetrying(')).toContain('retryIn = RETRY_FIRST_MS');
  });
});

describe('SRS-212.10 a superseded channel never resurrects itself', () => {
  it('checks it is still the current channel on BOTH sides of the await', () => {
    // The await is a suspension point: the account can sign out, or another channel can replace this one,
    // while the token request is in flight. One check before it is not enough.
    const checks = retryLater.split('shared !== state').length - 1;
    expect(checks, 'guard before the timer, before the await, and after it').toBeGreaterThanOrEqual(3);
  });

  it('gives up when nobody is listening any more', () => {
    expect(retryLater).toContain('!listeners.size');
  });

  it('replaces the dead channel rather than opening a second one', () => {
    const reopen = retryLater.slice(retryLater.indexOf('state.close()'));
    expect(reopen).toContain('shared = null;');
    expect(reopen.indexOf('shared = null;')).toBeLessThan(reopen.indexOf('openChannel('));
  });
});

describe('SRS-212.10 the student is told the truth while it retries', () => {
  it('keeps the warning up instead of claiming the stream is live', () => {
    const dropped = client.slice(client.indexOf('} else {', client.indexOf('channel.subscribe((status)')));
    expect(dropped).toContain("state.status = 'offline';");
    expect(dropped.indexOf("state.status = 'offline';")).toBeLessThan(dropped.indexOf('retryLater('));
  });

  it('says connecting again when it actually reopens', () => {
    expect(retryLater).toContain("each((l) => l.onStatus('connecting'))");
  });

  it('stops retrying when the channel is torn down', () => {
    const teardown = client.slice(client.indexOf('The last listener left'));
    expect(teardown.indexOf('stopRetrying()')).toBeLessThan(teardown.indexOf('shared.close()'));
  });
});
