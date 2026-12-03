# Local portrait background removal

MediaPipe Tasks Vision 1.2.3 and the Google MediaPipe SelfieSegmenter model are used under Apache-2.0 (see LICENSE.txt).
Model source: https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite
SHA-256: 191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b
Model documentation: https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter
The local worker processes only the selected crop. Model/runtime assets are served by SocialU; photographs are not sent to a model service.
Rebuild worker/runtime files with npm run build:avatar-background. The model hash is pinned separately.
