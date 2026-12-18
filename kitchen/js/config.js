/*
 * KITCHEN MATH (was Pizza and Cake Kitchen) - things you can change. This is the only file you need to edit.
 *
 * Students choose a pizza or a cake, then add sauce, cheese, frosting, sprinkles
 * and toppings. In "Follow a recipe" mode a recipe card says what to add
 * ("3 mushrooms") for counting and following directions.
 *
 * PICTURES (PNGs with a see-through background). To use your own pictures, save
 * them over the placeholder files with the SAME names, or change the paths below.
 *   base      - 1000 x 1000. The plain pizza crust, cake or gingerbread person, in the middle of the picture.
 *   spreads   - 1000 x 1000, drawn exactly where they sit on the base (same size and
 *               position as the base picture), so they line up when placed on top.
 *               Sauce, cheese, frosting, sprinkles, icing.
 *   toppings  - 400 x 400, one item per file, in the middle of the picture.
 *               Students can add as many as they like.
 *
 * For each base:
 *   area   - where toppings can go, in percent of the base picture: x and y are
 *            the middle, rx and ry how far out from the middle (a circle or oval).
 *            For a shape that is not round (the gingerbread person), give a list of
 *            ovals: [{ x, y, rx, ry }, ...]. Toppings can go inside any of them.
 *   overhang - (on a base) how far, in percent of the picture, a topping placed
 *            by hand may sit past the area, so it can hang over the edge.
 *   size   - (on a topping) how wide it is on the base, in percent of the base
 *            picture. Optional; "toppingSize" is used when it is missing.
 *   area   - (on a topping, optional) where it goes when it goes on by itself
 *            ("tap it and it goes on" mode), so eyes land on the head. Students
 *            can still put it anywhere.
 *   keepIn - (on a topping with an area) true: it can only go in its own area
 *            (candles only on the top of the cake, not the side).
 *   rect   - (on an area shape) true makes it a rectangle (the side of the cake).
 *   autoArea - (on a base) where toppings go when they go on by themselves.
 *   spin   - (on a topping) false keeps it upright (candles). Otherwise each one
 *            is turned a little, so they look scattered.
 *   stand  - (on a topping) true: the spot is the bottom of the picture, so it
 *            stands up on the cake (candles). Otherwise the spot is its middle.
 *   writing - (on a base, optional) adds "Write a name": students trace a name in
 *            icing. { x, y, w, h, squash, bend, color } in percent of the base picture;
 *            bend curves the ends up a little to follow an oval top.
 *   depth  - (on a base) true for a picture seen from the side a little (the cake):
 *            toppings further back are drawn behind the ones in front.
 *   group  - (on a spread) spreads in the same group replace each other
 *            (tomato sauce or pesto). Groups are drawn in the order they are listed.
 *   plural - the name for more than one ("tomatoes").
 */
window.GAME_CONFIG = {
  title: "Kitchen Math",

  // Change this (for example to today's date) after saving new pictures, so
  // iPads and Chromebooks show the new pictures instead of old saved copies.
  imageVersion: "20261211q",

  bases: [
    {
      id: "pizza",
      name: "pizza",
      picture: "images/pizza/pizza-base.png",
      area: { x: 50, y: 50, rx: 36, ry: 36 },
      overhang: 5,
      toppingSize: 14,
      // "Bake" at the end: the pizza slides into this oven (Teacher setup can turn it off).
      // opening: where the pizza goes in the oven picture, in percent: x and y are
      // the middle of the opening, w is how wide the pizza is in there.
      // fire: where the fire is in the oven picture (it flickers and sparks rise).
      // Take it out for no fire animation.
      oven: { picture: "images/pizza/oven.png", opening: { x: 50, y: 73, w: 44 }, fire: { x: 50, y: 64, w: 40 } },
      groups: ["sauce", "cheese"],
      spreads: [
        { id: "tomato-sauce", name: "tomato sauce", group: "sauce", picture: "images/pizza/tomato-sauce.png" },
        { id: "pesto-sauce", name: "pesto sauce", group: "sauce", picture: "images/pizza/pesto-sauce.png" },
        { id: "cheese", name: "cheese", group: "cheese", picture: "images/pizza/cheese.png" }
      ],
      toppings: [
        { id: "pepperoni", name: "pepperoni", plural: "pepperoni slices", picture: "images/pizza/pepperoni.png" },
        { id: "mushroom", name: "mushroom", plural: "mushrooms", picture: "images/pizza/mushroom.png" },
        { id: "green-pepper", name: "green pepper", plural: "green peppers", picture: "images/pizza/green-pepper.png" },
        { id: "olive", name: "olive", plural: "olives", picture: "images/pizza/olive.png", size: 10 },
        { id: "pineapple", name: "pineapple", plural: "pineapple pieces", picture: "images/pizza/pineapple.png", size: 11 },
        { id: "tomato", name: "tomato", plural: "tomatoes", picture: "images/pizza/tomato.png" },
        { id: "basil", name: "basil leaf", plural: "basil leaves", picture: "images/pizza/basil.png", size: 11 },
        { id: "anchovy", name: "anchovy", plural: "anchovies", picture: "images/pizza/anchovy.png", size: 16 }
      ]
    },
    {
      id: "cake",
      name: "cake",
      picture: "images/cake/cake-base.png",
      // The cake is seen from a little above, so the top is an oval.
      // Toppings can go on the top (an oval) and the side (a rectangle and the
      // rounded bottom edge). Candles stay on the top (keepIn).
      area: [
        { x: 50.8, y: 19, rx: 34.5, ry: 7.5 },
        { x: 50.8, y: 41, rx: 35, ry: 14, rect: true },
        { x: 50.8, y: 54.5, rx: 35, ry: 6 }
      ],
      // When a topping goes on by itself (one-tap mode, switch), it goes on the top.
      autoArea: { x: 50.8, y: 19, rx: 34.5, ry: 7.5 },
      depth: true,
      overhang: 3.5,
      toppingSize: 11,
      spreadCardsOnBase: true,
      // "Write a name": the box on the cake top where a name is written in icing,
      // in percent of the picture (x, y middle; w widest; h letter height before
      // squash; squash flattens letters to match the top seen from the side).
      writing: { x: 50.8, y: 19.5, w: 56, h: 14, squash: 0.55, bend: 1.5, color: "chocolate" },
      groups: ["frosting", "sprinkles"],
      spreads: [
        { id: "chocolate-frosting", name: "chocolate frosting", group: "frosting", picture: "images/cake/chocolate-frosting.png" },
        { id: "vanilla-frosting", name: "vanilla frosting", group: "frosting", picture: "images/cake/vanilla-frosting.png" },
        { id: "strawberry-frosting", name: "pink frosting", group: "frosting", picture: "images/cake/strawberry-frosting.png" },
        { id: "rainbow-sprinkles", name: "rainbow sprinkles", group: "sprinkles", picture: "images/cake/rainbow-sprinkles.png" },
        { id: "chocolate-sprinkles", name: "chocolate sprinkles", group: "sprinkles", picture: "images/cake/chocolate-sprinkles.png" }
      ],
      toppings: [
        { id: "strawberry", name: "strawberry", plural: "strawberries", picture: "images/cake/strawberry.png" },
        { id: "cherry", name: "cherry", plural: "cherries", picture: "images/cake/cherry.png", size: 11 },
        { id: "blueberry", name: "blueberry", plural: "blueberries", picture: "images/cake/blueberry.png", size: 8 },
        { id: "candle", name: "candle", plural: "candles", picture: "images/cake/candle.png", size: 15, spin: false, stand: true, area: { x: 50.8, y: 19, rx: 34.5, ry: 7.5 }, keepIn: true },
        { id: "star-candy", name: "star", plural: "stars", picture: "images/cake/star-candy.png", size: 10 },
        { id: "heart-candy", name: "heart", plural: "hearts", picture: "images/cake/heart-candy.png", size: 10 },
        { id: "chocolate-chip", name: "chocolate chip", plural: "chocolate chips", picture: "images/cake/chocolate-chip.png", size: 8 }
      ]
    },
    {
      id: "gingerbread",
      name: "gingerbread person",
      plural: "gingerbread people",
      picture: "images/gingerbread/gingerbread-base.png",
      // The cookie is not round, so "area" is a list of ovals: head, body, arms, legs.
      // Decorations can go anywhere inside any of them.
      area: [
        { x: 50, y: 21.5, rx: 11.5, ry: 11.5 },
        { x: 50, y: 56, rx: 15, ry: 20 },
        { x: 26, y: 47.5, rx: 11, ry: 6 },
        { x: 74, y: 47.5, rx: 11, ry: 6 },
        { x: 38.5, y: 81, rx: 6.5, ry: 9 },
        { x: 61.5, y: 81, rx: 6.5, ry: 9 }
      ],
      overhang: 3,
      toppingSize: 8,
      // "Write a name" goes across the arms and tummy.
      writing: { x: 50, y: 47.5, w: 66, h: 8, color: "white" },
      // The icing cards show the icing on a cookie, so the thin lines are easy to see.
      spreadCardsOnBase: true,
      // Comes alive (on by default, link &alive=0 turns it off): when the cookie is done it wakes up,
      // runs off the screen and peeks back in. The picture is cut into parts that
      // move (x,y points in percent of the picture). body and head: points of a
      // smooth rounded outline (drawn as a curve). Arms and legs: their shape, which
      // reaches in under the body (its inner end a curve around the joint, so it stays
      // hidden when it turns), and the joint they turn around (inside the body).
      // Change these if the cookie picture changes shape.
      alive: {
        body: { clip: [[44, 33.5], [38, 35.5], [35, 39], [33.5, 46], [32.5, 52], [30.5, 57], [29.5, 63], [31, 68], [35, 71.5], [41, 75.5], [46, 78.5], [50, 81], [54, 78.5], [59, 75.5], [65, 71.5], [69, 68], [70.5, 63], [69.5, 57], [67.5, 52], [66.5, 46], [65, 39], [62, 35.5], [56, 33.5]] },
        head: { clip: [[50, 6], [61.5, 9.5], [65.5, 21], [62.5, 30.5], [57, 36], [50, 38], [43, 36], [37.5, 30.5], [34.5, 21], [38.5, 9.5]], joint: [50, 35] },
        armL: { clip: [[-5, 30], [30, 33], [36, 35.5], [46, 37], [46, 50], [40, 51.6], [32, 54], [20, 64], [-5, 64]], joint: [40.5, 45] },
        armR: { clip: [[105, 64], [80, 64], [68, 54], [60, 51.6], [54, 50], [54, 37], [64, 35.5], [70, 33], [105, 30]], joint: [59.5, 45] },
        legL: { clip: [[14, 86], [28, 71], [33.5, 69.5], [35.7, 70.3], [37.4, 67.4], [40.3, 65.7], [43.7, 65.7], [46.6, 67.4], [48.3, 70.3], [48.3, 73.7], [50, 80], [50, 105], [14, 105]], joint: [42, 72] },
        legR: { clip: [[86, 105], [50, 105], [50, 80], [51.7, 73.7], [51.7, 70.3], [53.4, 67.4], [56.3, 65.7], [59.7, 65.7], [62.6, 67.4], [64.3, 70.3], [66.5, 69.5], [72, 71], [86, 86]], joint: [58, 72] }
      },
      groups: ["icing", "sprinkles"],
      spreads: [
        { id: "white-icing", name: "white icing", group: "icing", picture: "images/gingerbread/white-icing.png" },
        { id: "pink-icing", name: "pink icing", group: "icing", picture: "images/gingerbread/pink-icing.png" },
        { id: "blue-icing", name: "blue icing", group: "icing", picture: "images/gingerbread/blue-icing.png" },
        { id: "gb-rainbow-sprinkles", name: "rainbow sprinkles", group: "sprinkles", picture: "images/gingerbread/rainbow-sprinkles.png" },
        { id: "sugar-sparkles", name: "sugar sparkles", group: "sprinkles", picture: "images/gingerbread/sugar-sparkles.png" }
      ],
      toppings: [
        { id: "eye", name: "eye", plural: "eyes", picture: "images/gingerbread/eye.png", size: 7, spin: false, area: { x: 50, y: 18, rx: 6, ry: 2 } },
        { id: "smile", name: "smile", plural: "smiles", picture: "images/gingerbread/smile.png", size: 12, spin: false, area: { x: 50, y: 26, rx: 1.5, ry: 1 } },
        { id: "button", name: "button", plural: "buttons", picture: "images/gingerbread/button.png", size: 7, area: { x: 50, y: 56, rx: 2, ry: 14 } },
        { id: "red-gumdrop", name: "red gumdrop", plural: "red gumdrops", picture: "images/gingerbread/red-gumdrop.png", spin: false },
        { id: "green-gumdrop", name: "green gumdrop", plural: "green gumdrops", picture: "images/gingerbread/green-gumdrop.png", spin: false },
        { id: "peppermint", name: "peppermint", plural: "peppermints", picture: "images/gingerbread/peppermint.png" },
        { id: "bow-tie", name: "bow tie", plural: "bow ties", picture: "images/gingerbread/bow-tie.png", size: 12, spin: false, area: { x: 50, y: 38, rx: 1, ry: 1 } },
        { id: "heart", name: "heart", plural: "hearts", picture: "images/cake/heart-candy.png", size: 8 },
        { id: "gb-chocolate-chip", name: "chocolate chip", plural: "chocolate chips", picture: "images/gingerbread/chocolate-chip.png", size: 6 }
      ]
    }
  ],

  // Pizza Problems (Teacher setup > Open Pizza Problems): the starting problems
  // for the board. Teachers can change them on the page without editing this.
  //   make:    Make it. [topping, how many] for up to 3 toppings (1 to 20 each).
  //            "Put 3 pepperoni and 2 mushrooms on your pizza. How many toppings in all?"
  //   missing: Missing part. [toppings needed, topping you have, how many, the other topping].
  //            "Your pizza needs 7 toppings. You have 4 olives. How many green peppers?"
  //   groups:  Equal groups. [topping, how many on each slice (1-5), slices (2-8)].
  //            "Your pizza has 4 slices. Put 2 pepperoni on each slice. How many in all?"
  //   compare: More or fewer. [topping, how many, "more" / "fewer" / "same", other topping].
  //            "Put 5 mushrooms on your pizza. Now put more green peppers than mushrooms."
  problems: {
    make: [
      [["pepperoni", 3], ["mushroom", 2]],
      [["olive", 4], ["green-pepper", 1]],
      [["pineapple", 2], ["tomato", 5]],
      [["basil", 6], ["pepperoni", 3]],
      [["mushroom", 5], ["olive", 5]]
    ],
    missing: [
      [7, "olive", 4, "green-pepper"],
      [5, "pepperoni", 2, "mushroom"],
      [10, "tomato", 6, "basil"],
      [8, "pineapple", 3, "olive"],
      [9, "mushroom", 5, "pepperoni"]
    ],
    groups: [
      ["pepperoni", 2, 4],
      ["olive", 3, 2],
      ["mushroom", 1, 6],
      ["basil", 2, 3],
      ["tomato", 3, 3]
    ],
    compare: [
      ["mushroom", 5, "more", "green-pepper"],
      ["pepperoni", 6, "fewer", "olive"],
      ["basil", 4, "same", "tomato"],
      ["pineapple", 3, "more", "anchovy"],
      ["olive", 8, "fewer", "mushroom"]
    ]
  },

  // The most toppings on one pizza or cake.
  maxToppings: 60,

  // What the computer voice says. {base} is pizza, cake or gingerbread person, {item} a topping or spread,
  // {count} a number, {things} the topping name to match the number ("3 mushrooms").
  phrases: {
    choose: "What do you want to make?",
    startFree: "Let's make a {base}! Choose what to put on it.",
    startRecipe: "Let's make a {base}! Follow the recipe card.",
    pickTopping: "{item}. Now tap the {base} to put it on.",
    added: "{count} {things}.",
    spread: "{item}!",
    good: ["Yum!", "Looks tasty!", "Great job!", "Nice!"],
    notOnRecipe: "The recipe doesn't have {item}. Let's look at the recipe card.",
    enough: "That's {count} {things}. That's all the recipe needs!",
    lineDone: "That's {count} {things}. Just right!",
    finishFree: "What a great {base}!",
    finishRecipe: "You followed the recipe! Order up!"
  },
  voiceRate: 0.9,

  // Starting choices for Teacher setup (a setup link or a saved setup wins).
  startSetup: {
    base: "choose",       // "choose" lets students pick, or "pizza" / "cake" / "gingerbread"
    mode: "free",         // "free": make anything. "recipe": follow a recipe card
    maxCount: 5,          // recipe numbers go up to this (3, 5 or 10)
    kinds: 2,             // how many different toppings on a recipe (1 to 3)
    bake: true,           // bake the pizza in the oven at the end (bases with an oven)
    spreads: true,        // recipes also ask for sauce and cheese, or frosting
    place: "tap"          // "tap": tap a topping, then tap where it goes (or drag it)
                          // "auto": tap a topping and it goes on by itself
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
