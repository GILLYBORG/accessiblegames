# Real Shadow Bird (test)

A test for a redesign of Shadow Puppets: one puppet (the two-handed bird), with the real outline of the child's hands
instead of a drawn hand. On the testing page only. Shadow Puppets itself (`../`) is not changed.

- `js/cutout.js` finds the outline. The hand finder (`../../draw-tune/js/hands.js`) gives the rough place; the colours of
  the hands and of what is around them are learnt from the picture itself, on every picture, so it suits any skin tone.
  It carries on for up to 4 seconds when hooked hands hide each other from the hand finder.
- Two more clues for busy rooms: what each part of the picture looked like while no hand was there, and `js/skin.js`, an on-device skin
  finder (MediaPipe selfie multiclass model, Apache 2.0, `vendor/`, 16 MB) in its own thread. It tells hands from a face behind them.
  If it cannot load, the outline works without it.
- **Drawn hands** (button) is the other way: a hand with real proportions drawn around the 21 tracked points. Needs no clear background,
  but guesses at fingers it cannot see.
- Settings, **Look at the empty wall**: compares with a picture of the empty wall instead. Better in a busy or dim room, but the camera must stay still.
- `js/real.js`: the wall, noticing a bird held still, and the waking up (breath, ruffle, look around, stretch, fly; no eye, SG found it creepy).
  The shadow that flies is the held shadow itself, moved in thin strips so the fingers flap.
- **Check the outline** shows the camera picture with the shadow part in pink.
- **Bring it to life**, a tap on the wall, a switch, Space or Enter wakes whatever shadow is there, bird or not.
- The camera picture is never recorded, saved or sent. The kept shadow and the empty wall are only in memory.

Test hook: `window.__real` (`state()`, `byHand(true)`, `step(seconds)`, `press()`).
