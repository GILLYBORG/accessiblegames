# Third-party file

- `hand_landmarker.task` is the Google MediaPipe Hand Landmarker model (float16, version 1),
  Apache License 2.0: https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker

The MediaPipe library itself is the copy in `../../blink/vendor/mediapipe/` (Tasks Vision 0.10.21,
Apache License 2.0), shared with Blink Yes.

It is copied here (not loaded from another site) so "Draw in the air" keeps working on school
networks that block CDNs, and so the camera picture is only ever looked at inside the browser.
Nothing is recorded, saved or sent anywhere. It only loads when "Draw in the air" is turned on.
