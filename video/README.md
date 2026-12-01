# Switch Video

Cause and effect with YouTube videos. A teacher picks a video. Each switch press plays it for a few seconds, then it stops and waits for the next press.

Not on the home page yet. Direct link: `excessability.ca/video/`

## Picking a video

- **Search**: with a search key, results show right on the page (strict SafeSearch, only videos allowed to play on other websites). Without a key, Search opens YouTube in a new tab: copy the video's link there and paste it here.
- **Paste a link**: watch, youtu.be, Shorts and embed links all work, and a `t=` time in the link sets the start.
- **Videos used on this device**: a list of recent videos, each with a Remove button.

### Search key

The YouTube Data API needs a key. A key in a static site is visible to anyone, so either:
- put one site key in `js/config.js`, restricted in Google Cloud Console to the website `https://excessability.ca/*` and to the YouTube Data API v3 only (about 100 searches a day for the whole site), or
- each teacher adds their own key in Settings (kept on that device only, never put in a link).

## Settings (saved on this device)

Play for (2 seconds to 2 minutes, or until the video ends), wait after the press before it plays, rest before the switch works again, what a press does while playing (nothing, play longer, stop), fade the sound out, start time (per video), loop or stop at the end, volume, dim or darken the picture while waiting, big "Press" sign, time-left bar, say "Press again".

## Links for teachers

`?v=VIDEO_ID&play=5&start=1:30&delay=1&rest=2&during=ignore|more|stop&end=loop|stop` opens straight to the video with those timings for that visit. Settings has a Copy button that makes this link.

## Access

Any key or switch, a tap anywhere on the video, Switch Control and VoiceOver (the video is one big button). The press area covers YouTube's own buttons and links, so students cannot wander off to other videos. Full screen hides everything except an Exit full screen button.

Some iPads only let a video start with sound after one tap on the video itself. If a press does not start it within 2.5 seconds, a note asks the adult to tap the video once; after that the switch works.

Uses youtube-nocookie.com. Nothing is uploaded. When you change css or js files, change the `?v=` number in index.html.
