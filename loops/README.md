# Loop Grid

Tap squares to build a beat that keeps going round. Each row is a sound, each column is a step; the whole grid is one bar. A light moves along the columns while it plays.

- **Sounds:** Boom, Clap, Tss, Ding, Bass, Star (Settings: 3, 4 or 6 rows). Every sound is made by code in `js/sounds.js` (no sound files, nothing to license). The notes all come from one chord, so any pattern sounds nice. Each row has its own shape, so colour is never the only clue.
- **Steps:** 4, 8 or 16 (Settings). Changing it stretches or squeezes the loop to fit.
- **Buttons:** Play/Stop, Surprise me (a random loop that sounds good), Clear (then "Bring it back" for 10 seconds), Save.
- **Keyboard:** Tab to the grid, arrow keys to move, Space or Enter to turn a square on or off. Tap a row's name to hear its sound.
- **Switch scanning** (Settings, or `?scan=1`): rows light one at a time (the buttons are the last row), a press goes into the row, then the squares light one at a time. A press turns the lit square on or off and carries on along the row; after two passes with no press it goes back to the rows.
- **Face or sound switch:** works like the other games (shared/face-switch.js), including Move and pick.

## Saving

- **As a link:** Save > Copy link (Share link on an iPad). The link holds the loop, for example `loops/?loop=boom.88-clap.22-tss.ff&steps=8&speed=90`. Each part is a sound and its steps in hex (1 = on).
- **As a sound file:** Save > Download sound file makes `my-loop.wav` (the loop 1, 2, 4 or 8 times round) in the browser, with an OfflineAudioContext. On an iPad it goes to Files > Downloads; "Share sound file" appears where the device can share files.
- The current loop is also remembered on this device (localStorage `loop-grid-pattern`), so a refresh keeps it. Settings are in `loop-grid-settings`. Nothing is recorded or uploaded.

Links for one visit: `?loop=...&steps=4|8|16&speed=70..130&rows=3|4|6&scan=1`.
