# Pizza and Cake Kitchen

Make a pizza or decorate a cake. An original decorating game: choose a base, then add
sauce, cheese, frosting, sprinkles and toppings. There is no wrong answer in free play.

- Tap a topping, then tap where it goes on the pizza or cake (it stays chosen, so more
  taps add more), or drag it on. Sauce, cheese, frosting and sprinkles go on with one tap.
- Toppings can be moved after they go on: drag one to a new spot (drag it off the edge to
  take it off), or tap it and then tap a new spot. The Move button gives arrow buttons,
  Next, Take off and Done for keyboard, screen reader and switch users (arrow keys work too).
- Add your own: a photo of a drawing (or any picture) becomes a new topping card. The white
  paper is removed. It stays in memory only and is gone after a refresh (privacy rule).
- Print my pizza / Print my cake on the finish message prints the finished picture with a
  "Made by" line. A name typed on the finish message prints on that line (memory only, never saved).
- Bake: when a pizza is finished it slides into the oven, glows, counts 3-2-1, dings and
  comes out baked (Teacher setup can turn it off; `&bake=0`). Oven picture: `images/pizza/oven.png`,
  1000 x 1000, with the opening where the pizza goes set in `js/config.js` (`oven.opening`).
- Undo takes off the last thing (or puts a moved topping back). All done describes what is on it ("3 mushrooms and 2 olives").
- Follow a recipe (Teacher setup): a recipe card asks for things like "3 mushrooms", with
  dots that fill in as you count. Things not on the recipe, or more than it needs, kindly
  do not go on, and the game says what is still needed.
- Teacher setup: pizza, cake or students choose; free play or recipe; numbers up to 3, 5
  or 10; 1 to 3 different toppings; one-tap toppings; a share link
  (`?base=pizza&mode=recipe&max=5&kinds=2&spreads=1&place=tap&lock=1`).
- Settings: voice, sounds, volume, movement effects, high contrast, switch scanning
  (toppings go on by themselves; one press per topping).
- Full screen hides everything but an Exit full screen button.

Pictures, names and words are in `js/config.js`. The pictures in `images/` are
placeholders: save new PNGs over them with the same names.
- Bases (pizza crust, cake): 1000 x 1000, in the middle.
- Spreads (sauce, cheese, frosting, sprinkles): 1000 x 1000, lined up with the base.
- Toppings: 400 x 400, one item per file, in the middle.
