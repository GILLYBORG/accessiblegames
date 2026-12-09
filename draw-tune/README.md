# Drawn To Sound

Draw a line and hear it as music. A light sweeps from left to right and plays every line it
crosses: higher on the page is a higher note. Lines snap to the notes of a pleasant scale, so any
scribble sounds nice. Each line keeps the instrument it was drawn with (Bells, Piano, Harp,
Marimba, Flute, Space), so several instruments can play together. All sounds are made by code.

Ways to play
- Finger or mouse (several fingers at once on a touch screen).
- Surprise line: draws a scribble by itself and plays it.
- Switch, Space or Enter: draws a surprise line (or, in Settings, starts and stops the music, or
  turns on switch scanning of the buttons and instruments). Face or sound switch works too.
- Draw in the air: a hand in front of the camera. Point one finger to draw (or pinch, or always,
  in Settings). Uses MediaPipe Hand Landmarker on this device only (`vendor/`, library shared with
  `../blink/vendor/mediapipe/`). The camera picture is never recorded, saved or sent, and the
  camera turns off when the page is hidden.

Lines are kept only while the page is open. Settings are saved on the device.

Links (this visit only): `?scale=happy|calm|doremi|dreamy`, `&speed=slow|medium|fast`,
`&inst=bells|piano|harp|marimba|flute|space`, `&press=surprise|play|scan`, `&scan=1`.

Files: `js/instruments.js` (sounds and scales), `js/draw-tune.js` (the page), `js/hands.js`
(camera hand finder). Change the `?v=` numbers in `index.html` after editing css or js.
Built with the help of Claude.
