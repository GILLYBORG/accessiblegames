/*
 * WINTER DRESSING 3D (test) - things you can change.
 *
 * The child and the clothes are made in code in js/child3d.js (no pictures to swap).
 * Here: names, words, the starting order and the starting look.
 *
 * ORDER: the order of "clothes" is the usual order. Teachers can change it, and
 * leave items out, in Teacher setup. AFOs are chosen in the Child panel: none,
 * already on, or a step just before the boots.
 */
window.GAME_CONFIG = {
  title: "Winter Dressing",

  child: { name: "the child" },

  clothes: [
    { id: "snow-pants", name: "snow pants", plural: true },
    { id: "afos", name: "AFOs", plural: true },
    { id: "boots", name: "boots", plural: true },
    { id: "jacket", name: "jacket" },
    { id: "hat", name: "hat" },
    { id: "scarf", name: "scarf" },
    { id: "mittens", name: "mittens", plural: true }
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
    hint: true             // after a mistake, the right clothes glow
  },

  // Starting look (the Child panel; each device remembers its own changes).
  // skin: s1 (lightest) to s6 (darkest). hair: short, curly, long, puffs, bun.
  // hairColor: black, dark, brown, blond, red. body: stand, walker, chair.
  // afo: none, on (already on), step (put on before the boots).
  startLook: { skin: "s3", hair: "curly", hairColor: "dark", body: "stand", afo: "step" },

  // Starting choices for Settings. animation: false is Calm motion.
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
