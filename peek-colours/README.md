# Peek and Find Colours

A simpler 5 x 2 version of Peek and Find. Each white card shows a different coloured
circle. Tapping a card plays a sniff and turns it over: most cards show a red "no" sign,
and one hides the polar bear. Finding the bear plays a cheerful sound and the card
bounces gently for a few seconds, then every card turns back and the bear hides under a
**different** card. Tapping an open "no" card turns it back to its circle.

Live: https://gillyborg.github.io/accessiblegames/peek-colours/
(in the Math section of the home page; the old sensory/peek-colours/ link still works). The original 5 x 5 Peek and Find is unchanged.

## Change things

Everything is in `js/config.js`: colours and their spoken names, the hidden picture,
how long the celebration lasts, sounds, and whether the colours swap places each round.

The polar bear is a placeholder drawn for this game. To use your own picture:

- **Pictures button** (any teacher, no code): choose a picture, optionally remove the
  background, and give it a name to read aloud. It is kept in memory only and is
  forgotten when the page is refreshed or closed, unless "Keep my pictures on this device"
  is turned on.
- **Permanently**: put a PNG in `images/` and change `specialImage` in `js/config.js`.

## Accessibility

- Each card is a button read as "Row 1, column 2, Red circle", then "No" or the picture name.
- Keyboard: arrow keys move, Enter or Space turns a card.
- Switch scanning in Settings (row, then card). Scanning pauses during the celebration.
- High contrast, sound and volume, flip animation (off when the device reduces motion).
- Full screen hides everything except an Exit full screen button.
