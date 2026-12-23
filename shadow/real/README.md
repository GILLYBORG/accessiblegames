# Real Shadow Bird (test)

A test for a redesign of Shadow Puppets: one puppet (the two-handed bird), with the real outline of the child's hands
instead of a drawn hand. On the testing page only. Shadow Puppets itself (`../`) is not changed.

- `js/cutout.js` finds the outline. The hand finder (`../../draw-tune/js/hands.js`) gives the rough place; the colours of
  the hands and of what is around them are learnt from the picture itself, on every picture, so it suits any skin tone.
  It carries on for up to 4 seconds when hooked hands hide each other from the hand finder.
- Settings, **Look at the empty wall**: compares with a picture of the empty wall instead. Better in a busy or dim room, but the camera must stay still.
- `js/real.js`: the wall, noticing a bird held still, and the waking up (breath, eye, look around, stretch, fly).
  The shadow that flies is the held shadow itself, moved in thin strips so the fingers flap.
- **Check the outline** shows the camera picture with the shadow part in pink.
- **Bring it to life**, a tap on the wall, a switch, Space or Enter wakes whatever shadow is there, bird or not.
- The camera picture is never recorded, saved or sent. The kept shadow and the empty wall are only in memory.

Test hook: `window.__real` (`state()`, `byHand(true)`, `step(seconds)`, `press()`).
