/*
 * PEEK AND FIND COLOURS - settings. This is the only file you need to edit.
 *
 * A 5 x 2 grid of coloured circles. Every circle hides a "no" sign except one,
 * which hides the polar bear. When the bear is found the game celebrates, then
 * starts again with the bear under a different circle.
 *
 * Teachers can also use their own hidden picture with the Pictures button
 * (it is forgotten when the page is closed, unless you choose to keep it).
 */
window.GAME_CONFIG = {
  // Name shown at the top of the screen and read by screen readers.
  title: "Peek and Find Colours",

  // Size of the grid. There should be at least as many colours as squares.
  rows: 2,
  columns: 5,

  // Width of each card compared with its height (1 = square, 0.75 = taller than wide).
  tileShape: 0.8,

  // The circles, in order (top row left to right, then the bottom row).
  // "name" is what VoiceOver and ChromeVox say aloud.
  colours: [
    { name: "Orange", colour: "#ff6200" },
    { name: "Red", colour: "#ff0000" },
    { name: "Black", colour: "#000000" },
    { name: "Green", colour: "#008000" },
    { name: "Brown", colour: "#994c00" },
    { name: "White", colour: "#ffffff" },
    { name: "Purple", colour: "#9619ff" },
    { name: "Blue", colour: "#0057ff" },
    { name: "Yellow", colour: "#ffe100" },
    { name: "Pink", colour: "#ff00aa" }
  ],

  // true: the colours swap places every new game. false: they stay put.
  shuffleColours: false,

  // What most circles hide.
  revealImage: { src: "images/no.svg", alt: "No" },

  // The picture hidden under one circle. To use your own picture file, put it
  // in the "images" folder and change the name here (for example
  // "images/polar-bear.png"). A square PNG with a see-through background works best.
  specialImage: { src: "images/polar-bear.svg", alt: "polar bear" },

  // What the game says when the hidden picture is found. {name} is replaced
  // by the picture's name, so it still fits when a teacher adds their own picture.
  specialMessage: "You found the {name}!",

  // Seconds to celebrate before the game starts again by itself.
  celebrateSeconds: 4,

  // Sound every press plays first. Write "none" for no tap sound.
  tapSound: "sounds/sniff.wav",
  tapSoundLength: 0.6,

  // Leave "" for the built-in sounds, or put a file in "sounds" and write its name.
  revealSound: "",
  specialSound: "",
  coverSound: "",

  // true: pressing an open card turns it back to the circle.
  flipBack: true,

  // Starting choices for Settings. Each device remembers its own changes.
  defaults: {
    sound: true,
    volume: 80,
    animation: true,
    highContrast: false,
    scanning: false,
    scanSeconds: 2
  }
};
