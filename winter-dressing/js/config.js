/*
 * WINTER DRESSING - things you can change. This is the only file you need to edit.
 *
 * Clothes sit on the left. A child sits on the right. Students put the clothes
 * on the child in the right order. If they choose something too early, the game
 * kindly says what goes on first.
 *
 * PICTURES (PNGs with a see-through background):
 *   child    - the child before getting dressed.
 *   picture  - the clothing picture. It shows on the card on the left, and the
 *              same picture is put on the child.
 *   pair     - true shows two of the picture on the card, the second one
 *              mirrored (one mitten picture makes a pair of mittens).
 *   spots    - where the picture goes on the child, in percent of the child
 *              picture: x and y are the middle of the item, w is its width.
 *              Add "flip: true" to mirror it, and "upsideDown: true" to turn it over
 *              (the mittens hang from the wrists). Mittens have two spots, one per hand.
 *   wear     - (optional) a picture the same size as the child picture with the
 *              item drawn exactly where it sits. If you add one, it is used
 *              instead of spots.
 *   layer    - which pictures cover which. Bigger numbers are on top.
 *
 * ORDER: the order of "clothes" below is the starting order. Teachers can change
 * it, and leave items out, in Teacher setup.
 */
window.GAME_CONFIG = {
  title: "Winter Dressing",

  child: { src: "images/child.png", name: "the child" },

  // Behind the child. Write "" for a plain background.
  background: "images/snow-background.jpg",

  clothes: [
    { id: "snow-pants", name: "snow pants", plural: true,
      picture: "images/snow-pants.png",
      spots: [{ x: 51, y: 58, w: 62 }], layer: 1 },
    { id: "boots", name: "boots", plural: true,
      picture: "images/boots.png",
      spots: [{ x: 50, y: 89, w: 80 }], layer: 2 },
    { id: "jacket", name: "jacket",
      picture: "images/jacket.png",
      spots: [{ x: 50, y: 40, w: 116 }], layer: 3 },
    { id: "hat", name: "hat",
      picture: "images/hat.png",
      spots: [{ x: 50, y: -2, w: 54 }], layer: 5 },
    { id: "scarf", name: "scarf",
      picture: "images/scarf.png",
      spots: [{ x: 52, y: 30, w: 44 }], layer: 4 },
    { id: "mittens", name: "mittens", plural: true, pair: true,
      picture: "images/mitten.png",
      spots: [{ x: 9, y: 58, w: 22, upsideDown: true }, { x: 91, y: 58, w: 22, flip: true, upsideDown: true }], layer: 6 }
  ],

  // What the computer voice says. {item} is the clothing name, {first} is what
  // has to go on before it. {is} becomes "is" or "are" to match {item}.
  phrases: {
    start: "Let's get dressed to play in the snow! What goes on first?",
    startTold: "Let's get dressed to play in the snow! First, put on the {item}.",
    next: "What goes on next?",
    nextTold: "Next, put on the {item}.",
    good: ["Great job!", "Nice!", "You got it!", "Good thinking!", "That's right!"],
    on: "The {item} {is} on.",
    notYet: "Not yet. The {first} {go} on first.",
    finish: "You're all dressed! Now you're ready to play in the snow!"
  },
  voiceRate: 0.9,

  // Starting choices for Teacher setup (a setup link or a saved setup wins).
  startSetup: {
    order: ["snow-pants", "boots", "jacket", "hat", "scarf", "mittens"],
    mix: true,             // clothes on the left: true mixed up, false in order
    schedule: "pictures",  // the steps along the top: "pictures", "numbers" or "hidden"
    tell: false,           // say what goes on next (false asks "What goes on next?")
    hint: true,            // after a mistake, the right clothes glow
    place: "child"         // "child": drag the clothes onto the child, or tap them, then tap the child
                           // "auto": tap the clothes and they go on by themselves
  },

  // Starting choices for Settings. Each device remembers its own changes.
  defaults: {
    voice: true,
    volume: 90,
    sounds: true,
    animation: true,
    highContrast: false,
    scanning: false,
    scanSeconds: 2
  }
};
