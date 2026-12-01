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

Some iPads only let a video start with sound after one tap on the video itself. If a press does not start it within 2.5 seconds, a note asks the adult to tap the video once; after that the switch works.

Uses youtube-nocookie.com. Nothing is uploaded. When you change css or js files, change the `?v=` number in index.html.
