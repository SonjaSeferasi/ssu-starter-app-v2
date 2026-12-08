# Sprint 6 evidence for #1379

The table is `socialu.avatar_photo_faces`. Its owner column is `student_id`. The operation rules are recorded on [issue #1379](https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1379). The branch is `rls-avatar-photo-faces-table`.

| Evidence | What it verifies |
| --- | --- |
| [Before-fix image](avatar-photo-rls-before-fix.png) and [Vitest log](avatar-photo-rls-before.log) | Recorded output from a disposable PostgreSQL fixture. Two checks failed, two passed, and one was skipped. |
| [Live policy screenshot](avatar-photo-rls-live-verification.jpeg) | Production Supabase showed RLS enabled with `avatar_face_read_selected_owned` and `avatar_face_insert_owned`. |
| [After-fix Vitest log](avatar-photo-rls-after.log) | Four database permission checks passed and one public-key sign-in smoke test was skipped. |
| [Live after-fix screenshot](avatar-photo-rls-after-fix-live.jpeg) | Five checks passed in the production SQL Editor, including the restricted role and browser-grant checks. |
| [Live Game Room result](https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1379) | On November 30, 2026, the app confirmed the photo was saved and the same image appeared on the avatar after refresh. |

The before-fix image is a rendering of recorded fixture output. The Supabase screenshots document production configuration checks. The evidence does not include the assignment's before-and-after anon-key authorization run. The checked-in application uses the `socialu` schema, so the assignment's `public` schema requirement also needs clarification.
