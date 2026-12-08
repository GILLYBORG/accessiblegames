# Switch Video

Cause and effect with YouTube videos. A teacher picks a video. Each switch press plays it for a few seconds, then it stops and waits for the next press.

Not on the home page yet. Direct link: `excessability.ca/video/`

## Picking a video

- **Video sections**: big picture cards, so a teacher can start straight away. Now: **Read Alouds** (Storyline Online picture books read by actors) and **Transportation** (Toronto streetcars, subway, trains, buses, construction vehicles). The sections live in `js/config.js` (a title, then a link and a name for each video, optional "read by" and start time).
- **Paste a link** (top of the page): any YouTube video. Watch, youtu.be, Shorts and embed links all work, and a `t=` time in the link sets the start. There is a link to open YouTube in a new tab to find one.
- **Videos used on this device**: pasted videos stay in a list on that device, each with a Remove button.
- **Switch scanning**: the Switch scanning button (or Settings) lights up the video cards one at a time, and any key or switch picks the lit one. It can read each name aloud. Off when someone lands on the site, and stays on in the same tab (same rule as the home page). Tab stops it.

There is no search inside the page. YouTube's search needs a Google key, and a key in a public website can be seen and used by anyone.

## Settings (saved on this device)

Play for (2 seconds to 2 minutes, or until the video ends), wait after the press before it plays, rest before the switch works again, what a press does while playing (nothing, play longer, stop), fade the sound out, start time (per video), loop or stop at the end, volume, dim or darken the picture while waiting, big "Press" sign, time-left bar, say "Press again", switch scanning (on or off, time on each video, read names aloud).

## Links for teachers

`?v=VIDEO_ID&play=5&start=1:30&delay=1&rest=2&during=ignore|more|stop&end=loop|stop` opens straight to the video with those timings for that visit. Settings has a Copy button that makes this link.

## Access

Any key or switch, a tap anywhere on the video, Switch Control and VoiceOver (the video is one big button). The press area covers YouTube's own buttons and links, so students cannot wander off to other videos. Full screen hides everything except an Exit full screen button.

Browsers only let a video start with sound after a real tap, click or key press on the page. A face or sound switch press is not a real one, so with nobody touching the screen the video would not start. Now, if a press can't start it with sound within about a second, it plays without sound (every browser allows that) and a note says so; the first real tap or click anywhere on the page turns the sound back on. With the face or sound switch on, an adult's tap during setup also starts the video for a moment, quietly and under the dark cover, so Safari lets later switch presses play it with sound. The page makes YouTube's frame itself with allow="autoplay", so a tap anywhere on the page counts, not only on the video. On a Mac in Safari, Settings for this website > Auto-Play > Allow All Auto-Play makes sound work with no tap at all.

Last resort (some iPads): if even without sound it does not start, a note asks the adult to tap the video once; after that the switch works.

Uses youtube-nocookie.com. Nothing is uploaded. When you change css or js files, change the `?v=` number in index.html.
