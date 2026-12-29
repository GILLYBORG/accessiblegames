# New Shadow Puppets (test)

A test for a redesign of Shadow Puppets: a bird (two hands), a dog, a bunny and a goat (one hand each). The child's own hand
shadow slowly wakes up and goes. On the testing page only. Shadow Puppets itself (`../`) is not changed.

- `js/hand.js` draws a lifelike hand shadow around the 21 points from the hand finder (`../../draw-tune/js/hands.js`).
  SG chose this over cutting the outline out of the camera picture. It needs no clear background. A hand hidden behind
  the other one is kept for up to 4 seconds.
- `js/guides.js` is the shape to make for each puppet, drawn by the same code. It is the pale shadow on the wall until the child's hands are
  seen, and the picture on each button. To change a guide, put in the points of a better pose.
- `js/real.js` is the wall, noticing a puppet held still, and the waking up (about 20 seconds). The bird is the held shadow moved in thin strips;
  the dog, bunny and goat are the held points moved and drawn again.
- No eyes or faces on the shadows, and a white wall (SG's choices).
- **Bring it to life**, a tap on the wall, a switch, Space or Enter wakes whatever shadow is there. With the camera off, the guide's shadow
  wakes. Left and right arrows change puppet. `?puppet=dog` opens on the dog.
- The camera picture is never recorded, saved or sent.

Test hook: `window.__real` (`state()`, `byHand(true)`, `step(seconds)`, `press()`, `choose("dog")`).
