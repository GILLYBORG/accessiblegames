# Winter Dressing 3D (test)

The Winter Dressing social story with a toy-style 3D child, made in code with Three.js
(no model files, no Blender). On the testing page only; the picture version in `../` is unchanged.

- One tap (or one switch press) per step: tap the clothes and they go on, each with its own movement
  (snow pants slide up, AFOs come in from behind, boots and hat drop on with a bounce, the jacket wraps).
- Too early: "Not yet. The X go(es) on first." Never "wrong". The right clothes can glow (Teacher setup).
- Visual schedule strip, Teacher setup (order, leave out, mixed, say what is next, share link, lock),
  switch scanning and the face or sound switch, Full screen.
- Child panel: skin, hair style and colour, standing / walker / wheelchair, and AFOs
  (none, already on, or a step just before the boots; boots are one size up over AFOs).
- Turn around shows the back. At the end the scene fades softly to a snowy yard: the child waves,
  walks in with the walker, or wheels in; snow falls.
- Calm motion (Settings, and on by itself with the device's reduced motion setting): short plain movements,
  no bounce, wiggle, wheeling or moving snow. Nothing flashes.

Files: `js/child3d.js` (the 3D child, clothes, scenes, card pictures), `js/game.js` (the story, from the
2D game), `js/config.js` (names, words, starting order and look). Three.js 0.170 is loaded from
`../../kitchen/3d-test/vendor/`.

Share link: `?order=snow-pants,boots,...&mix=1&schedule=pictures&tell=0&hint=1&skin=s3&hair=curly&hairc=dark&body=chair&afo=step&lock=1`.
