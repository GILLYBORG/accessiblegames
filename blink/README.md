# Blink Yes

A long blink means yes. The page uses the device camera to see when the eyes stay closed
for longer than a normal blink, and shows a big YES with a chime. Made for a student who can
only answer yes with a long blink (no blink is not yes).

Live: https://gillyborg.github.io/accessiblegames/blink/ (not on the home page yet)

## Other ways to say yes ("Yes is")
Beside **Start camera** (and at the top of Settings), **Yes is** chooses what counts as yes:
a long blink, open and close the mouth, raise the eyebrows, smile, purse the lips, nod, turn the
head (either side), or **any sound** (the microphone, no camera).
Each one is held for its hold time, then let go before the next yes. Each has its own hold time,
sensitivity and calibration. Link straight to one with `?gesture=mouth` (`brows`, `smile`,
`pucker`, `nod`, `turn`, `sound`, `blink`). Shape Explorer lists the same choices under
Settings > Answer with (`../shapes/?answer=smile`).

Not added: tongue out (the face tracking cannot see the tongue) and winking one eye (already
possible: long blink with Watch set to one eye). Taken out after testing on a real iPad: puffed
cheeks and looking up (the face tracking's scores for them hardly moved, so they never counted).

**Nod and head turn** count when the head moves away from its usual place and then comes back to the
middle. The head must be still for half a second before, the movement must be quick (it doesn't
count if the head stays away for more than 3 seconds) and they start less sensitive. Calibrating a
nod also learns its direction (down or up), and then only that direction counts.

**Any sound**: only the loudness is measured; nothing is recorded. The meter shows the real loudness
and the line is how loud counts. Calibrate measures the room for 3 seconds, then the student's sound,
and puts the line between them. Drag the line on the meter (or Loudness needed in Settings) to change it.
Short gaps in a voice or hum don't end the sound. Nothing counts while the page itself makes a sound.

## Using it
1. **Start camera.** The browser asks for camera permission once.
2. **Calibrate.** Step 1: eyes open for 3 seconds. Step 2: one or more long-blink yeses within
   8 seconds. It then suggests a hold time from the student's own long blinks (**Use** button).
3. Watch the **Eyes closed** meter. When it goes past the white line, the **Hold** bar fills.
   When the hold bar is full (0.5 seconds by default), that is a yes.
   While the eyes are closed the student hears a soft click, a rising tone, then a pop when the yes counts.
4. Type a question and press **Ask** if you like. With the "Not yes after" setting, no yes
   in that time counts as not yes.
5. **That wasn't a yes** (or U / Backspace) undoes a wrong yes. Y and N let the partner answer.

## Settings (remembered on this device, shared with other games on the site)
- Eyes closed for at least (0.3 to 3 s, default 0.5), sensitivity, which eye to watch.
- "Yes?" check: after a long blink it says "Yes?" and waits 2, 3 or 5 seconds so the partner
  can cancel it (That wasn't a yes, U, Backspace or N).
- Sounds while the eyes are closed (click, rising tone, pop).
- Head movement guard: closed eyes don't count while the head is moving fast, has just moved,
  or is turned or tipped far from where it was during calibration.
- Wait after a yes, chime and volume, show or hide the camera picture, camera choice, turn the camera picture (Automatic, or upside down / a quarter turn), mirror the picture.
- Some plug-in webcams send the picture upside down or on its side. Face tracking can't read an upside-down face (it can even look like closed eyes), so the picture is turned before it is tracked. Automatic compares how surely a face is found each way up, turns the picture, and remembers the turn. No yes counts until it has checked.

## Privacy
The camera picture is processed inside the browser by Google MediaPipe Face Landmarker
(files copied into `vendor/`, Apache 2.0). It is never recorded, saved or sent anywhere.
Only the settings and calibration numbers are saved (localStorage key `ag-long-blink`).
The camera turns off when you leave the tab.

## Using it in another game
```html
<script src="../blink/js/longblink.js"></script>
<script>
  var blink = LongBlink.create({
    video: document.getElementById("my-video"),   // optional preview
    onYes: function () { /* the student said yes */ },
    onUpdate: function (s) { /* s.level, s.threshold, s.hold, s.phase, s.face */ },
    onStatus: function (text, kind) { /* loading, ready, error, stopped */ }
  });
  blink.start(); // after a tap
</script>
```
Shape Explorer uses it: Settings > Answer with > Camera (or `../shapes/?answer=blink`).

## Face or sound switch in other games
`shared/face-switch.js` uses this detector as a switch in the games that scan: home page, Sensory Room,
Peek and Find, Peek and Find Colours, Monster Sort, Pizza Kitchen and Winter Dressing. It is off until an
adult turns it on with **Face or sound switch** on the home page (or the **Change** button in a game, or a
link like `monster-sort/?switch=smile`, `?switch=off`). It lasts while the tab is open. The chosen movement
sends a Space press, and the game's switch scanning is turned on for that visit (not saved). A small panel
in the bottom corner shows the camera, the meters and Stop / Change. Hold time, sensitivity and
calibration come from this page. With **Any sound**, the game's own sounds are not counted.

**Move and pick** (in the same chooser): one movement for Forward, one for Back (optional) and one for
Select, for example head turn right, head turn left and a long blink (link: `?switch=turnR,turnL,blink`).
The light only moves when the student moves it. At the ends it goes round with a sound and a flash, or
stops with a bump (chooser setting). After Select the light stays on that choice, so Select again adds one
more (a counter shows x2, x3...). With **One movement**, after a pick the light waits on that choice for a few
seconds (chooser setting). All the face movements share one camera. If two movements count at the same
moment, neither counts and the panel says so. **Turn the head left / right** count one side only; if they
come out the wrong way round, tick "Left and right are the wrong way round" in the chooser. Each game tells
the switch what it scans with `FaceSwitch.setScanner()` (see `shared/face-switch.js`).

**Set up from any game**: every game's Settings has a **Face or sound switch** button at the top (the same
chooser as the home page), so a bookmarked game never needs the home page. The chooser also has
**Fine-tune** for each movement in use: hold time, sensitivity (or loudness needed) and **Calibrate**
(the same settings as this page), and for One movement, **Light moves every** (overrides the game's own
scan speed while the switch is on).

## Keeping the camera going (iPhone and iPad)

Every second the detector checks that the camera picture is still moving and that face tracking
still works. If the picture stops, it first nudges the video, then starts the camera again by
itself (or reloads face tracking) and shows "Starting it again…". If that happens 3 times in a
minute it stops and asks for a tap on Start camera. On slower phones face tracking leaves gaps
between frames so the picture, the game and the sounds don't get stuck.

## Works on a weak connection

After the face tracking files (about 14 MB) have loaded once, `blink-files-sw.js` (at the top of
the site) keeps a copy on the device, so the camera starts quickly and works without internet.
It only handles files in `blink/vendor/`. If those files are replaced, change `VERSION` in it.
