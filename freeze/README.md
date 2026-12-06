# Freeze Dance

Music plays and everyone dances. When the music stops, the screen turns to ice and shouts **FREEZE!** Works for a whole class on a big screen, or one student with an OT.

- **The music stops by itself** (default): at a surprise moment between the teacher's shortest and longest times. Everyone stays frozen for a set time (a bar empties), or until someone presses.
- **Be the DJ** (`?mode=dj`): each press stops the music (FREEZE) or starts it again. A switch user can be the DJ for the whole class.
- **A press** is a switch that types Space or Enter (most switch interfaces do), the keyboard, the big button, or the opt-in face or sound switch (`shared/face-switch.js`, it presses Space).
- **Dance moves to copy:** the dancer shows a move and its name (Wiggle, Arms up, Jump...). Standing moves, sitting moves (arms, hands, head) or none. When it freezes, the dancer freezes mid-move inside an ice block.
- **Voice:** the device voice says "Freeze!" and "Dance!" (can be turned off; can also say the moves). Screen readers hear them too.
- **Calm:** softer colours, no floating shapes, slower moves, a gentle chime instead of the sparkle and the quick "power down", quieter music.
- **Full screen:** hides the toolbar; only Exit full screen stays. Escape stops the game.

## Teacher links (this visit only)

`?mode=random|dj`, `?min=5&max=15` (seconds of dancing), `?hold=5` or `?hold=press`, `?tune=bouncy|funky|jungle|gentle|mix`, `?moves=stand|sit|off`, `?calm=1`, `?speak=0`

## Sounds

Four tunes (Bouncy, Funky, Jungle drums, Gentle) are written for this game in `js/tunes.js` and played by code in `js/freeze.js`. No music files, nothing to license. The sound engine starts on the first touch or key (iPhone silent switch, as in DJ Booth).
