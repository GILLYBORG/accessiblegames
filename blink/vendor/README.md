# Third-party files

- `mediapipe/` is Google MediaPipe Tasks Vision 0.10.21 (`@mediapipe/tasks-vision` on npm),
  Apache License 2.0: https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE
- `face_landmarker.task` is the MediaPipe Face Landmarker model (float16, version 1),
  Apache License 2.0: https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker
- `face_detector.tflite` is the face finder model taken out of `face_landmarker.task` (same licence).
  It is used only to work out which way up the camera picture is.

They are copied here (not loaded from another site) so the blink detector keeps working
on school networks that block CDNs, and so the camera picture is only ever processed
inside the browser. Nothing is sent anywhere.
