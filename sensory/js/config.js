/*
 * SENSORY ROOM SETTINGS - this is the only file you need to edit.
 *
 * Everything you see and hear is drawn and played by the computer, so no
 * pictures or sound files are needed. You can add your own pictures later:
 * see "pictures" under Bubbles and Look and Bloom below.
 *
 * Link straight to one activity with ?activity=fish, fireworks, snow, bongo, trails, bubbles, lamp, bloom or sing.
 * Add &calm=1 for calm mode, &dwell=1.5 to turn on eye gaze dwell, or &scan=1
 * to turn on switch scanning on the menu from the start.
 * Example: .../sensory/?activity=bloom&dwell=1.5
 */
window.SENSORY_CONFIG = {
  title: "Sensory Room",

  // The activities, in the order they appear on the menu. Change the names
  // and hints freely; keep the "id" words as they are.
  // "group" is the heading the card sits under on the menu. Cards with the same
  // group are shown together, and groups appear in the order they are first used.
  // Rename a group by changing its words on every card in it.
  activities: [
    /* Peek and Find is hidden for now (its page still works at peek-and-find/).
       To show it on the menu again, delete this line and the "end hidden" line below.
    {
      id: "peek",
      name: "Peek and Find",
      hint: "Tap the squares to find the surprise. Teachers can add their own pictures.",
      href: "peek-and-find/" // opens its own page
    },
    end hidden */
    // Peek and Find Colours moved to the home page Math section (peek-colours/).
    // ---------- Hold to make it go ----------
    {
      id: "snow",
      group: "Hold to make it go",
      name: "Snow Globe",
      hint: "You are inside a snow globe. Hold down for more and more snow!",
      label: "Snow globe. You are inside the snow globe. Tap or press a switch to shake the globe. Hold it down and the snow gets heavier and heavier; let go and it calms down. Every few shakes the sky changes or an animal comes to visit. Drag to stir the snow."
    },
    {
      id: "walk",
      group: "Hold to make it go",
      name: "A Walk in the Snow",
      hint: "Hold the screen, mouse or space bar to walk. Crunch, crunch, crunch.",
      href: "../snow-walk/?from=sensory" // opens its own page; its main button comes back here
    },
    {
      id: "snowball",
      group: "Hold to make it go",
      name: "Snowball Throw",
      hint: "Hold the screen, mouse or space bar to pack a snowball and throw it.",
      href: "../snowball/?from=sensory" // opens its own page; its main button comes back here
    },
    // ---------- Every press does something ----------
    {
      id: "fish",
      group: "Every press does something",
      name: "Fish Tank",
      hint: "Touch the water and a new fish swims in.",
      label: "Fish tank. Each touch or switch press brings a new fish that swims around for a while and then swims away. The other fish wiggle and swim over to look.",
      // Optional: your own pictures to swim as fish (side view, facing right,
      // with a see-through background). Pictures added with "Add your own picture" are used too.
      pictures: [],
      // Shows the "Add your own picture" button in this activity, with this sentence in its panel.
      ownPictures: "Your pictures swim into the tank as fish. A side view facing right works best."
    },
    {
      id: "fireworks",
      group: "Every press does something",
      name: "Fireworks",
      hint: "Touch the sky to send up fireworks.",
      label: "Fireworks. Touch the sky to send a firework there. A switch press sends one up. The fireworks glow softly and never flash."
    },
    {
      id: "lamp",
      group: "Every press does something",
      name: "Colour Lamp",
      hint: "Touch to make glowing blobs rise and mix.",
      label: "Colour lamp. Touch to make a glowing blob that rises and mixes with the others. A switch press slowly changes the colour of the lamp."
    },
    {
      id: "bongo",
      group: "Every press does something",
      name: "Bongo Drums",
      hint: "Play the bongos! Pick the game in Settings.",
      label: "Bongo drums. Tap a drum or press a switch to play it."
      // The game (Bongo Jam, Play-along band, Drumroll, Dancing animals or
      // Echo game) is picked in Settings, or with a link: ?activity=bongo&bongo=echo
    },
    // ---------- Move and explore ----------
    {
      id: "trails",
      group: "Move and explore",
      name: "Light Painting",
      hint: "Move to paint with glowing light.",
      label: "Light painting. Touch and move to paint with glowing light. A switch press sends a ribbon of light across the screen."
    },
    {
      id: "bubbles",
      group: "Move and explore",
      name: "Bubble Float",
      hint: "Hold the bubble machine, then pop the bubbles.",
      label: "Bubble float. Tap to blow bubbles. Tap or look at a bubble to pop it. Touch and hold, or rest the pointer on, the bubble machine and it blows bubbles, faster and faster. A switch press runs the machine for a moment.",
      // Optional: your own pictures to float inside the bubbles (square PNGs
      // with see-through backgrounds look best). Example:
      // pictures: ["images/star.png", "images/fish.png"]
      pictures: [],
      ownPictures: "Your pictures float inside the bubbles. Square pictures with a see-through background look best."
    },
    {
      id: "bloom",
      group: "Move and explore",
      name: "Look and Bloom",
      hint: "Flowers open where you tap or look.",
      label: "Look and bloom. Tap, or look and wait, to grow a glowing flower. A switch press grows a flower somewhere new.",
      // Optional: your own flower pictures, used instead of the drawn flowers.
      pictures: [],
      ownPictures: "Your pictures grow as flowers where you tap or look."
    },
    {
      id: "drawtune",
      group: "Move and explore",
      name: "Drawn To Sound",
      hint: "Draw lines that play as music. Also on the home page.",
      href: "../draw-tune/?from=sensory" // opens its own page; its main button comes back here
    },
    {
      id: "aurora",
      group: "Move and explore",
      name: "Northern Lights",
      hint: "Paint the night sky with the northern lights.",
      href: "../northern-lights/?from=sensory" // opens its own page; its main button comes back here
    },
    {
      id: "sing",
      group: "Move and explore",
      name: "Sing and See",
      hint: "Sing, hum, clap or play. The picture listens and answers.",
      label: "Sing and see. The picture listens through the microphone and answers any voice, hum, clap or instrument with light and colour.",
      // Being tested: not on the menu yet, open it with ?activity=sing (it is on the testing page).
      // Delete this line to show it on the menu.
      testing: true,
      // "Your own picture" and "Creatures" can use pictures added with "Add your own picture".
      ownPictures: "In Your own picture, your photo comes into focus and glows with the sound (a clap shows the next one). In Creatures, your pictures swim to the sound."
      // The picture (Ripples, Garden or Sun) and how easily it hears are picked in Settings,
      // or with a link: ?activity=sing&sing=garden&sens=3 (sens 1 to 4)
    }
  ],

  // Colour Lamp: each press moves to the next colour. "name" is read aloud.
  lampColours: [
    { name: "Ocean blue",   bg: "#03122b", colours: ["#1f8bff", "#16c6e8", "#4b5cff", "#2ee6c8"] },
    { name: "Purple",       bg: "#14072b", colours: ["#9b4dff", "#e05cff", "#6a3dff", "#ff7ad9"] },
    { name: "Sunset pink",  bg: "#2a0716", colours: ["#ff5f8f", "#ff9a5c", "#ff4fb0", "#ffc36b"] },
    { name: "Gold",         bg: "#241503", colours: ["#ffb020", "#ffd65c", "#ff8a1f", "#fff08a"] },
    { name: "Green",        bg: "#03200f", colours: ["#2ee67a", "#a8f060", "#14c9a0", "#62ff9e"] },
    { name: "Rainbow",      bg: "#0b0b24", colours: ["#ff5f8f", "#ffd65c", "#2ee67a", "#1f8bff"] }
  ],

  // Fish Tank creatures (SG's pictures). Fish should face right. kind "jelly"
  // pulses up and down instead of swimming. size makes one bigger or smaller.
  // weight sets how often it visits (1 is normal). rare: true means it never
  // lives in the tank and only one visits at a time.
  // Write [] to use the drawn fish. Pictures added with "Add your own picture" win.
  // SG's Canva bubble (see-through background), used for every bubble in
  // Bubble Float and Fish Tank. Leave empty to go back to the drawn bubbles.
  bubblePicture: "images/bubble.webp",
  // SG's bubble machine in the bottom corner of Bubble Float. It blows bubbles while it is
  // touched, hovered or switch-pressed, faster and bigger the longer. Leave empty to hide it.
  bubbleMachine: "images/bubble-machine.webp",
  // SG's recording of the machine running; it loops while the machine blows.
  // SG's pool picture behind Bubble Float (it shimmers). Leave empty for the drawn water.
  bubbleBackground: "images/bubble-background.webp",
  bubbleMachineSound: "sounds/bubble-machine.m4a",
  // SG's recording of a bubble popping (Bubble Float). Leave empty for the chime.
  bubblePopSound: "sounds/bubble-pop.m4a",

  fishPictures: [
    { src: "images/fish/clownfish.webp" },
    { src: "images/fish/bannerfish.webp" },
    { src: "images/fish/discus-orange.webp" },
    { src: "images/fish/discus-spotted.webp" },
    { src: "images/fish/shark.webp", size: 1.7, weight: 1.25, rare: true },
    { src: "images/fish/jellyfish.webp", kind: "jelly", size: 1.2 }
  ],

  // Fish Tank background picture. Write "" to use the drawn tank instead.
  // Used in every mode (calm mode dims it a little).
  fishBackground: "images/fish-background.jpg",

  // Snow Globe pictures (SG's own). Leave "" to use the drawn ones.
  // Best: 1000x1000 PNG with a see-through background, standing on the bottom edge.
  // Animals visit one at a time, in this order; "say" is read aloud.
  // kind: "reindeer", "fox", "owl" or "bunny" picks the drawn one when src is "".
  snowPictures: {
    cabin: "",   // e.g. "images/snow/cabin.png"
    snowman: "", // e.g. "images/snow/snowman.png"
    animals: [
      { kind: "reindeer", name: "reindeer", say: "A reindeer came to visit.", src: "" },
      { kind: "fox",      name: "fox",      say: "A fox came to visit.",      src: "" },
      { kind: "owl",      name: "owl",      say: "An owl came to visit.",     src: "" },
      { kind: "bunny",    name: "bunny",    say: "A bunny came to visit.",    src: "" }
    ]
  },

  // Fireworks sounds in regular mode are built in (calm mode uses soft sounds).
  // To use your own recordings instead, put them in the "sounds" folder and
  // write their names here, for example bang: "sounds/bang.mp3".
  fireworksSounds: { launch: "", bang: "", crackle: "" },

  // Starting choices for the Settings panel. Each device remembers changes.
  defaults: {
    sound: true,
    volume: 70,      // 0 to 100
    calm: false,     // turned on automatically if the device is set to reduce motion
    size: 1,         // 1 normal, 1.5 big, 2 extra big
    dwell: 0,        // eye gaze dwell in seconds, 0 = off
    switchGap: 0.3,  // seconds to ignore repeat switch presses
    scan: false,     // switch scanning on the menu; starts off on each visit, the Switch scanning button turns it on
    scanSeconds: 2,  // how long each activity stays lit
    holdSeconds: 3,  // hold a switch this long inside an activity to go back to the menu (0 = off)
    teacherLock: false, // true hides the Home button so students stay in the Sensory Room (hold 3 s in Settings to turn off)
    snowSound: "wind", // Snow Globe sound: "wind", "music" (wind and music box) or "bells" (wind and sleigh bells)
    bongoMode: "jam",  // Bongo Drums game: "jam", "band", "roll" (drumroll), "animals" or "echo"
    singStyle: "ripples", // Sing and See picture: "ripples", "garden", "sun", "paint", "fireworks", "creatures", "photo" or "galaxy"
    singSens: 2,     // Sing and See, how easily it hears: 1 a little, 2 normal, 3 a lot, 4 the most
    singMeter: false, // Sing and See: show a loudness bar (handy for setting it up)
    bongoSwitch: "turns", // a switch press plays the drums in turn ("turns"), both together ("both"), or "two": Space is the big drum, Enter the small one
    useMine: true,   // use pictures added with "Add your own picture" when there are any
    keepPictures: false // false: added pictures are forgotten when the page closes (safer on shared devices)
  }
};
