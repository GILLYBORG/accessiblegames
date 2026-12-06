# Symmetry Painter

Paint on one side of the paper and the mirror paints the other side. A first look at lines of symmetry (Ontario math: geometry and spatial sense).

- **Mirror lines:** None, 1 line up and down, 1 line across, 2 lines (four matching parts) or 4 lines (eight parts, like a snowflake). Dashed lines show where the mirrors are (Settings can hide them).
- **Paint with:** brush, eraser, or stamps (star, heart, circle, square, triangle, flower). Drag a stamp to leave a trail. 9 colours plus Rainbow, 3 sizes. Undo (also Ctrl+Z) and Clear (Undo brings a cleared picture back).
- **Mirror brushes:** dashed circles show where the mirror is painting right now.
- **Save picture:** a 1600 x 1600 PNG. On an iPad or iPhone the share sheet opens (Save Image puts it in Photos); on a Chromebook it goes to Downloads.

## Access

- **Touch, pen, mouse** on the paper.
- **Keyboard:** Tab to the paper, arrow keys move the brush (Shift for bigger steps), hold Space to paint, or Enter to put the brush down and lift it. With a stamp chosen, Space or Enter stamps.
- **Switch scanning** (Settings, or `?scan=1&speed=2`): the paint box groups light up (Mirror lines, Colour, Paint with, Size, Paint on the picture, Undo). A press opens the group, a second press picks the lit button. *Paint on the picture* lights up rows of the painting side, then spots in the row; each press paints (or stamps) there and the mirror copies it. Settings: how many spots across (4, 6 or 8).
- **Face or sound switch** (`shared/face-switch.js`): works with the same scanning, one movement or Move and pick.
- **High contrast** (`?contrast=1`): black paper, thick yellow mirror lines, brighter paints, white instead of black.
- **Painting sounds:** a soft tone while painting, higher near the top and in the left or right ear for each side; a pop for each stamp. Can be turned off.
- **Paint on one side only** (`?side=1`): the mirror side is shaded and only the mirror paints there.
- **Teacher choice:** Settings can hide the mirror buttons and fix the lines (`?mirror=v|h|both|eight|off`, `?choice=0`).

## Privacy

Paintings live in the page's memory only. Nothing is uploaded or saved; the picture is gone after a refresh unless Save picture is used. Only settings are kept on the device (localStorage `symmetry-settings`).
