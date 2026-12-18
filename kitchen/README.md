# Kitchen Math

(Was Pizza and Cake Kitchen.) Make a pizza, decorate a cake or a gingerbread person. An original decorating game: choose a base, then add
sauce, cheese, frosting, sprinkles and toppings. There is no wrong answer in free play.

- Gingerbread person (`?base=gingerbread`): icing (white, pink or blue piped lines), sprinkles
  or sugar sparkles, and decorations: eyes, smile, buttons, gumdrops, peppermints, bow tie,
  hearts and chocolate chips. In one-tap mode (and with a switch) eyes and the smile go on
  the head, buttons down the middle and the bow tie at the neck. No oven.

- Tap a topping, then tap where it goes on the pizza or cake (it stays chosen, so more
  taps add more), or drag it on. Sauce, cheese, frosting and sprinkles go on with one tap.
- Write a name (cake and gingerbread person): type a name or word (letters A to Z and spaces, up to 24; long words shrink to fit or go on two lines) and
  choose an icing colour. A big tracing window shows dotted letters; a piping bag follows the
  finger and pipes the icing, starting at the green dot (arrow shows the way). "Pipe it for me"
  pipes one line (also Space/Enter or a switch press), "Pipe the rest" finishes it, Start over.
  "Put it on" maps it onto the cake top at the cake's angle (config writing: squash, bend) or
  across the gingerbread person. Undo takes it off; it prints. Memory only, never saved.
  Typed words go through a kind filter (js/word-filter.js, words stored backwards): a blocked
  word gets "Let's pick a different word" and is never said back. Teacher setup can set the
  word for students to trace (no typing); share link &word=.
- Cake: decorations go on the top or the sides (candles only on top). One-tap and switch placement put them on the top.
- Toppings can be moved after they go on: drag one to a new spot (drag it off the edge to
  take it off), or tap it and then tap a new spot. The Move button gives arrow buttons,
  Turn left / Turn right, Next, Take off and Done for keyboard, screen reader and switch users
  (arrow keys move, [ and ] turn). Twist two fingers on a topping to turn it.
- Toppings placed by hand may hang over the edge a little (config `overhang`).
- Add your own: a photo of a drawing (or any picture) becomes a new topping card. The white
  paper is removed. It stays in memory only and is gone after a refresh (privacy rule).
- Print my pizza / Print my cake on the finish message prints the finished picture with a
  "Made by" line. A name typed on the finish message prints on that line (memory only, never saved).
- Bake: when a pizza is finished it slides into the oven, glows, counts 3-2-1, dings and
  comes out baked (Teacher setup can turn it off; `&bake=0`). Oven picture: `images/pizza/oven.png`,
  1000 x 1000, with the opening where the pizza goes set in `js/config.js` (`oven.opening`).
- Comes alive (gingerbread person, on by default; `&alive=0` turns it off for a visit): after All done the
  gingerbread person blinks, stretches, hops off the tray, runs off the screen over all the buttons,
  peeks back in from the side and the bottom, then runs home. Tap or press a switch while it is away
  to catch it; Escape stops it. "Run, run!" on the finish message plays it again. The cookie picture
  is cut into moving parts set in `js/config.js` (`alive`). Off when Movement effects are off.
  Printing is unchanged (the cookie standing still).
- Undo takes off the last thing (or puts a moved topping back). All done describes what is on it ("3 mushrooms and 2 olives").
- Follow a recipe (Teacher setup): a recipe card asks for things like "3 mushrooms", with
  dots that fill in as you count. Things not on the recipe, or more than it needs, kindly
  do not go on, and the game says what is still needed.
- Teacher setup: pizza, cake, gingerbread person or students choose; free play or recipe; numbers up to 3, 5
  or 10; 1 to 3 different toppings; one-tap toppings; a share link
  (`?base=pizza&mode=recipe&max=5&kinds=2&spreads=1&place=tap&lock=1`).
- Pizza Problems (Teacher setup > Open Pizza Problems, or `problems/`): slideshows for the
  board while students build each pizza on their iPads. One problem per screen, pictures first:
  the topping pictures and numbers fill the screen, sized to fit, and the teacher talks it through
  (Change problems > "Show the problem in words too" adds the sentence, names and answer line;
  `&words=1`). Show answer, Read aloud, Back/Next (arrow keys and clicker Page Up/Down; A = answer,
  R = read). The last box is a plain pizza with ?; Show answer puts the toppings on it in the same spot, with the number (not for Equal groups,
  where the sliced pizza is already the picture). Four kinds, 5 problems each to start:
  Make it ("Put 3 pepperoni and 2 mushrooms on your pizza. How many toppings in all?"),
  Missing part ("Your pizza needs 7 toppings. You have 4 olives. How many green peppers?"),
  Equal groups (a pizza cut into slices: "4 slices, 2 pepperoni on each slice"),
  More or fewer ("Put 5 mushrooms on. Now put more green peppers than mushrooms.").
  Change problems sets the toppings and numbers (1 to 10 problems per kind), saved on that
  device, with a share link (`problems/?kind=make&make=pepperoni.3_mushroom.2&missing=7.olive.4.green-pepper&groups=pepperoni.2.4&compare=mushroom.5.more.green-pepper&pics=0`).
  Starting problems are `problems` in `js/config.js`.
- Settings: voice, sounds, volume, movement effects, high contrast, switch scanning
  (toppings go on by themselves; one press per topping).
- Full screen hides everything but an Exit full screen button.

Pictures, names and words are in `js/config.js`. The pictures in `images/` are
placeholders: save new PNGs over them with the same names.
- Bases (pizza crust, cake, gingerbread person): 1000 x 1000, in the middle.
- Spreads (sauce, cheese, frosting, sprinkles, icing): 1000 x 1000, lined up with the base.
  For the gingerbread person, draw the icing on a copy of `images/gingerbread/gingerbread-base.png`,
  then hide the cookie layer before saving, so the icing lines up.
- Toppings: 400 x 400, one item per file, in the middle.
