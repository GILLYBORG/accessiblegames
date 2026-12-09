# Free Speech

A spelling board for students who use a switch, a long blink (Blink Yes), a face or sound switch, or touch.

**Smart letter order:** the board starts with the high-frequency alphabet (E T A O I N S H R D L U C M F W Y P V B G K J Q X Z).
After each letter, the letters that most often come next move to the top row, so a switch user reaches them in fewer steps
(after T H, E comes first). Space moves up when a word is likely finished. The teacher can choose a fixed order instead.

- Word guesses: after the first letter, up to 4 common words that start that way show above the letters
  (the first row when scanning). Picking one finishes the word and adds a space. `?words=0-4`.
- Pictures beside word guesses: Mulberry symbols (built in, from ../stamps/symbols/mulberry/, CC BY-SA, Steve Lee), map made by `tools/build-word-symbols.py`. `?pics=0`.
- Speak is a tall button in the last column; when scanning, it lights at the end of every row.
- Student profiles (Teacher panel): named settings per student kept on the device (localStorage `ag-spell-profiles`), Save as a file / Open a file (.json), Copy share link (`?profile=`). Settings only, never what was spelled.
- Works offline in the browser. Nothing that is spelled is saved or sent; it is gone after a refresh.
  The voice uses only voices on the device.
- Switch scanning: rows then letters, or one at a time. After each pick the light starts again at the top row.
- Face or sound switch (../shared/face-switch.js) and Move and pick work, e.g. `?switch=blink`.
- Links: `?order=smart|freq|abc`, `?first=usual|smart`, `?cols=5`, `?scan=1`, `?style=rows|one`, `?speed=2`, `?loops=2`,
  `?saylit=0|1`, `?saypick=0`, `?sayword=0`, `?case=lower`.

Letter statistics (`js/letter-model.js`) are made by `tools/build-letter-model.py` from public domain books
(Project Gutenberg, the NLTK copies) plus a short list of everyday words.

Built with the help of Claude.
