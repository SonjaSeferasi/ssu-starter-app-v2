-- SRS-216.5 (#1660, task #1678): a conversation's background, kept for the student rather than for the
-- browser it was chosen in.
--
-- The first branch (#1680) put the choice in localStorage, which survives a reload and not another computer.
-- This is where it stops being a property of a device.
--
-- Three states, and the absence of a row is one of them:
--
--   no row at all      follow my screen -- the student's own "Customize Your Screen" background
--   'none'             the plain conversation panel
--   a theme id         that illustrated theme, the same nine the screen offers
--
-- A row with conversation_id IS NULL is the student's "apply to all". A row with one names a conversation,
-- and beats the other -- which is the clause's own wording: applying to all must not disturb a background
-- already set for a particular conversation.
--
-- Nothing here is readable by anyone but its owner. There is no cross-student read path in either function,
-- so one student's choice can never reach another's screen -- the property SRS-216.5 states and the reason
-- this is a preference rather than a property of the conversation.

CREATE TABLE socialu.chat_backgrounds (
    student_id BIGINT NOT NULL REFERENCES socialu.students(student_id) ON DELETE CASCADE,
    -- NULL means every conversation that has no choice of its own.
    conversation_id BIGINT REFERENCES socialu.conversations(conversation_id) ON DELETE CASCADE,
    background TEXT NOT NULL CHECK (background IN (
        'none', 'emerald_gradient', 'campus_illustration', 'minimal_wave', 'sky_clouds', 'leaves',
        'sunset_gradient', 'abstract_bubbles', 'night_mode', 'watercolor')),
    chosen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A primary key cannot carry the NULL that means "all", so the two cases get a partial unique index each --
-- the same shape group_current_owner already uses in this schema.
CREATE UNIQUE INDEX chat_background_for_all ON socialu.chat_backgrounds(student_id)
    WHERE conversation_id IS NULL;
CREATE UNIQUE INDEX chat_background_for_one ON socialu.chat_backgrounds(student_id, conversation_id)
    WHERE conversation_id IS NOT NULL;

-- The same two locks every other table in this area carries, for the reasons written out in
-- 20261208140000_rls_chat_created_tables.sql: no browser ever reads or writes this table, the only way in
-- is the two SECURITY DEFINER functions below, and RLS with no policy is the second lock -- the one that
-- still holds if the socialu schema is ever exposed or a grant is ever added by mistake. With no policy,
-- the answer to anon and authenticated is nothing at all. No FORCE, so the owner keeps its exemption and
-- the functions work as written.
REVOKE ALL ON TABLE socialu.chat_backgrounds FROM PUBLIC, anon, authenticated;
ALTER TABLE socialu.chat_backgrounds ENABLE ROW LEVEL SECURITY;

-- Everything this student has chosen, in one read: { "all": "leaves", "byConversation": { "17": "none" } }.
CREATE FUNCTION public.socialu_get_chat_backgrounds(p_auth_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me BIGINT; every TEXT; per JSONB;
BEGIN
  me := public.socialu_require_student(p_auth_id);
  SELECT background INTO every FROM socialu.chat_backgrounds
   WHERE student_id = me AND conversation_id IS NULL;
  SELECT coalesce(jsonb_object_agg(conversation_id::text, background), '{}'::jsonb) INTO per
    FROM socialu.chat_backgrounds WHERE student_id = me AND conversation_id IS NOT NULL;
  RETURN jsonb_build_object('all', every, 'byConversation', per);
END;
$$;
REVOKE ALL ON FUNCTION public.socialu_get_chat_backgrounds(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_get_chat_backgrounds(UUID) TO service_role;

-- Choose one, for a conversation or for all of them. A NULL background removes the row, which is how a
-- student goes back to following their screen.
CREATE FUNCTION public.socialu_set_chat_background(p_auth_id UUID, p_conversation_id BIGINT, p_background TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me BIGINT;
BEGIN
  me := public.socialu_require_student(p_auth_id);

  -- A background for a conversation this student cannot open would be a row about somebody else's
  -- conversation. SRS-213's access rules decide what a student may see; this follows them rather than
  -- inventing a second answer.
  IF p_conversation_id IS NOT NULL
     AND NOT socialu.is_current_participant(p_conversation_id, me) THEN
    RAISE EXCEPTION 'This conversation is not available.' USING ERRCODE = 'SCB01';
  END IF;

  IF p_background IS NULL THEN
    DELETE FROM socialu.chat_backgrounds
     WHERE student_id = me
       AND conversation_id IS NOT DISTINCT FROM p_conversation_id;
  ELSIF p_conversation_id IS NULL THEN
    INSERT INTO socialu.chat_backgrounds (student_id, conversation_id, background)
    VALUES (me, NULL, p_background)
    ON CONFLICT (student_id) WHERE conversation_id IS NULL
    DO UPDATE SET background = excluded.background, chosen_at = now();
  ELSE
    INSERT INTO socialu.chat_backgrounds (student_id, conversation_id, background)
    VALUES (me, p_conversation_id, p_background)
    ON CONFLICT (student_id, conversation_id) WHERE conversation_id IS NOT NULL
    DO UPDATE SET background = excluded.background, chosen_at = now();
  END IF;

  RETURN public.socialu_get_chat_backgrounds(p_auth_id);
END;
$$;
REVOKE ALL ON FUNCTION public.socialu_set_chat_background(UUID, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_set_chat_background(UUID, BIGINT, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
