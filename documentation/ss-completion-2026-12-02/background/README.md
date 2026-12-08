# Local photo background removal

SRS-609.14–609.16 is enabled by the **Remove photo background** option. Processing uses a cancellable local worker; only an explicitly saved crop is sent to SocialU. The model and WebAssembly files are served by the app. Recovery actions preserve the crop and existing saved face.

Five real desktop UI checks pass in `results.json`. They exercise the production React UI and real segmentation model, using intercepted account APIs. `processed-portrait.png`, `background-preview.png`, and `background-failure.png` record the result. This is not hosted account persistence evidence.

The public QA image comes from Google's MediaPipe test data: https://storage.googleapis.com/mediapipe-assets/portrait.jpg. It is a test fixture, never a user's saved photo. The source test names it at https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/python/test/vision/face_landmarker_test.py. Model/runtime provenance and licenses are in `public/avatar-background/NOTICE.md` and `LICENSE.txt`.

Local API and PostgreSQL tests cover transparent PNG normalization, correct MIME type, spoofed-type rejection, owner isolation, authenticated/anonymous write denial, JPEG compatibility, and a clear setup-required error. Hosted transparent-photo saving requires the prepared migration `supabase/migrations/20261203010000_avatar_photo_transparency.sql`; Sonja selected local work only, so it has not been applied.

To rebuild assets: `npm run build:avatar-background`. For UI tests set `SOCIALU_PLAYWRIGHT_MODULE`, `SOCIALU_BROWSER_EXECUTABLE`, `SOCIALU_TEST_URL`, `SOCIALU_EVIDENCE_DIR`, and place the public portrait at `tmp/ss-portrait.jpg`, then run `node scripts/tests/avatar-background.browser.cjs`.
