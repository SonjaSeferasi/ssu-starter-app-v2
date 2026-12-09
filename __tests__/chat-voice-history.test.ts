import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// SRS-215.11 (#1558): voice messages come back in the conversation history. What the migration DOES is
// covered against a real database in __tests__/database/voice-in-history.test.ts. What it must not do is
// easier to state here, where the file itself is the subject.

const source = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8').replace(/\r\n/g, '\n');
const migration = source('supabase/migrations/20261209140000_chat_voice_in_history.sql');
const route = source('app/api/conversations/[id]/messages/route.ts');
const statements = migration.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');

describe('the history migration, as written', () => {
  it('patches the deployed function rather than restating it', () => {
    // socialu_conversation_messages has been redefined by eight migrations and patched by two more, each
    // carrying rules from the ones before: the former-member window, read status, reply quotes, sender
    // photos, the deleted-photo flag. A fresh CREATE OR REPLACE here would freeze today's version into
    // this file and quietly undo anything that lands between writing it and applying it.
    expect(statements).toContain('pg_get_functiondef');
    expect(statements, 'restating the body would discard rules this card never saw')
      .not.toMatch(/CREATE OR REPLACE FUNCTION public\.socialu_conversation_messages/);
  });

  it('adds voice to the kinds without disturbing the ones already there', () => {
    expect(statements).toContain("kinds_before CONSTANT TEXT := 'msg.kind IN (''text'', ''emoji'', ''photo'', ''gif_upload'', ''gif_library'')'");
    expect(statements).toContain("kinds_after  CONSTANT TEXT := 'msg.kind IN (''text'', ''emoji'', ''photo'', ''gif_upload'', ''gif_library'', ''voice'')'");
  });

  it('stops loudly when the phrase it patches has changed', () => {
    // The failure that matters is the quiet one: replacing nothing, reporting success, and leaving voice
    // messages invisible with no sign that anything went wrong.
    expect(statements).toContain('IF position(kinds_before IN d) = 0 THEN');
    expect(statements).toMatch(/RAISE EXCEPTION 'SRS-215\.11: socialu_conversation_messages no longer filters kinds/);
  });

  it('is a no-op once applied', () => {
    expect(statements).toContain('IF position(kinds_after IN d) > 0 THEN');
    expect(statements).toContain('RETURN;');
  });

  it('leaves the photos map alone, so no audio link is signed', () => {
    // Playing a recording is SRS-215.13 and withholding one is SRS-215.4. Both want saying properly
    // rather than falling out of a line changed here.
    expect(statements, 'the signed-link work belongs to another card').not.toContain('pm.kind');
    expect(statements).not.toContain('chat_photo_displays');
  });

  it('touches one function and no other', () => {
    const functions = [...statements.matchAll(/socialu_[a-z_]+/g)].map((m) => m[0]);
    expect([...new Set(functions)]).toEqual(['socialu_conversation_messages']);
  });

  it('reloads the schema cache, as every function change here does', () => {
    expect(migration).toContain("NOTIFY pgrst, 'reload schema'");
  });
});

describe('the history route, as written', () => {
  it('passes the kinds through rather than listing them', () => {
    // The GET handler only. POST reads `body.kind === 'emoji'` to decide which send function to call,
    // which is the sending path and has nothing to do with what the history returns.
    const get = route.slice(route.indexOf('export async function GET'), route.indexOf('export async function POST'))
      .split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
    expect(get, 'the GET handler must exist and call the history function')
      .toContain("chatOperation('socialu_conversation_messages'");
    // If the route filtered kinds of its own, this card would need a second change and the two lists
    // would be free to disagree. It does not: it signs photo links and returns what the database gave it.
    expect(get, 'a kind list in the route would be a second place to keep in step')
      .not.toMatch(/kind/);
  });
});
