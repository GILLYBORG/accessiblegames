/* Freeze Dance: the tunes. All written for this game and played by code (js/freeze.js),
   so there are no music files to license.

   Each tune loops. chords: one chord per bar. melody, bass and pad: one string per bar
   (melody) or one pattern used in every bar (bass, pad), one token per eighth note:
     a note (melody, like E5 or Bb4), a bass step (R root, 3 third, 5 fifth, 7 seventh, O octave),
     x (pad: play the chord), - (hold the last note), . (rest).
   Drum lines: 16 steps per bar (sixteenth notes), x = hit (tom: h high, l low). */
(function () {
  "use strict";
  window.FD_TUNES = [
    {
      id: "bouncy", name: "Bouncy", color: "#ffe14d", bpm: 124, swing: 0, lead: "square",
      chords: ["C", "G", "Am", "F", "C", "G", "F", "C"],
      melody: [
        "E5 G5 - E5 C5 D5 E5 -",
        "D5 B4 - G4 B4 D5 G5 -",
        "C5 E5 - A5 G5 E5 C5 -",
        "A4 C5 - F5 E5 D5 C5 -",
        "G5 - E5 - C6 - G5 -",
        "F5 - D5 - B4 - D5 -",
        "A5 G5 F5 E5 D5 C5 A4 C5",
        "C5 - - . G4 . C5 ."
      ],
      bass: "R . O . R . O .",
      pad: ". x . x . x . x", padSound: "stab",
      kick:  "x...x...x...x...",
      clap:  "....x.......x...",
      hat:   "..x...x...x...x."
    },
    {
      id: "funky", name: "Funky", color: "#ff7ab8", bpm: 104, swing: 0.14, lead: "brass",
      chords: ["Dm7", "Dm7", "G7", "G7"],
      melody: [
        "D5 . F5 D5 . A4 C5 D5",
        ". . F5 G5 A5 . G5 F5",
        "D5 . B4 D5 . G4 B4 D5",
        "F5 - E5 - D5 . . ."
      ],
      bass: "R . . R . O R 5",
      pad: "x . . . . x . .", padSound: "stab",
      kick:  "x.....x...x.....",
      snare: "....x.......x...",
      hat:   "x.xxx.x.x.xxx.x.",
      open:  "..............x."
    },
    {
      id: "jungle", name: "Jungle drums", color: "#9dff6e", bpm: 116, swing: 0.08, lead: "marimba",
      chords: ["F", "F", "Bb", "C"],
      melody: [
        "A5 C6 A5 G5 F5 . C5 .",
        "D5 F5 G5 A5 G5 . F5 .",
        "D6 C6 A5 F5 D5 . F5 .",
        "G5 A5 G5 E5 C5 - . ."
      ],
      bass: "R . . R . . 5 .",
      kick:  "x.....x...x.....",
      tom:   "..h.l...h.h.l.l.",
      shaker: "xxxxxxxxxxxxxxxx"
    },
    {
      id: "gentle", name: "Gentle", color: "#6ec8ff", bpm: 88, swing: 0.1, lead: "box",
      chords: ["F", "C", "Dm", "Bb"],
      melody: [
        "C5 - F5 - A5 - G5 -",
        "E5 - G5 - C5 - - -",
        "D5 - F5 - A5 - C6 -",
        "Bb5 - A5 - F5 - - -"
      ],
      bass: "R - - - 5 - - -",
      pad: "x - - - - - - -", padSound: "pad",
      kick:  "x.......x.......",
      shaker: "..x...x...x...x."
    }
  ];

  /* Dance moves to copy. stand: needs standing; sit: can be done sitting down too. */
  window.FD_MOVES = [
    { id: "wiggle", name: "Wiggle", sit: true },
    { id: "arms", name: "Arms up", sit: true },
    { id: "wave", name: "Wave", sit: true },
    { id: "clap", name: "Clap", sit: true },
    { id: "nod", name: "Nod your head", sit: true },
    { id: "jump", name: "Jump", sit: false },
    { id: "stomp", name: "Stomp", sit: false },
    { id: "spin", name: "Spin around", sit: false }
  ];
})();
