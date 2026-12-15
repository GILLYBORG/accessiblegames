# Shadow Puppets

Make a hand shadow puppet in front of the camera. A guide hand (dotted outline) shows the shape.
When the hand is close enough for a moment, the child's own shadow comes to life: the bunny hops away, the dog
barks and walks off, the bird flies away, the duck quacks and waddles, the deer leaps, the butterfly flutters.

- Puppets: Bunny, Dog, Bird (two hands), Duck, Deer, Butterfly (any hand), Any animal (free play).
- Hand finder: `../draw-tune/js/hands.js` (MediaPipe Hand Landmarker, runs on this device).
  The camera picture is never recorded, saved or sent; the camera turns off when the page is hidden.
- `js/puppets.js`: the hand shapes (built from finger curls and angles), how close a hand is
  to each shape, the hand shadow, and the animals (drawn in code).
- `js/shadow.js`: the wall, camera, matching, coming to life, sounds, switch scanning, full screen.
- No camera, or a switch user: **Bring it to life** (or a tap on the wall, Space, Enter) brings the guide hand's shadow to life.

Link options for one visit: `?puppet=dog` (bunny, dog, bird, duck, deer, butterfly, free), `?level=easy|medium|tricky`, `?scan=1`, `?talk=0`.

Test hook: `window.__shadow` (`feed(handsInWallPixels)`, `state()`, `ghostHands()`, `press()`).
