# Pizza and Cake Kitchen

Make a pizza or decorate a cake. An original decorating game: choose a base, then add
sauce, cheese, frosting, sprinkles and toppings. There is no wrong answer in free play.

- Tap a topping, then tap where it goes on the pizza or cake (it stays chosen, so more
  taps add more), or drag it on. Sauce, cheese, frosting and sprinkles go on with one tap.
- Undo takes off the last thing. All done describes what is on it ("3 mushrooms and 2 olives").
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
