# DJ Booth

Pick a looped beat, then scratch the record. Students can record a few seconds of their own voice and scratch that too.

- **Scratch by hand:** put a finger on the record and drag it round, either way. Fast = high, slow = low, backwards = backwards.
- **Finger target:** a yellow circle that stays still on the record (for OT). Put a finger on it and move up and down. It fills in while a finger is on it. Settings: size (or none), side, "only scratch from the target", and how much a small movement scratches. Links: `?target=off|s|m|l&spot=right|left|top|bottom&only=1`.
- **Scratch for me:** tap the record, press the big yellow button, or press Space or Enter. Lines up with the beat (Settings).
- **Switch:** any switch interface that types Space or Enter, or the big yellow button as a touch switch. Settings > Switch picks what a press does:
  - *Scratch for me* (default): each press does one scratch, on the beat.
  - *Hold to scratch*: the record plays forward while the switch is held and scratches back when it is let go. Link: `?press=hold`.
- **Keyboard:** with the record focused, hold the arrow keys to turn it by hand.
- **Record my voice:** tap once (the browser asks to use the microphone the first time), "3, 2, 1", then talk. Stops by itself (2 to 8 seconds, Settings) or with another tap. The quiet parts are cut off and it goes straight on the record.

## Privacy

Recordings are kept in the page's memory only. Nothing is uploaded or saved; they are gone after a refresh or when the page closes. The microphone turns off as soon as each recording ends. Only settings (speeds, volumes) are saved on the device.

## Sounds

Every beat and built-in sound is made by code in `js/sounds.js` (no sound files, nothing to license). The scratching runs in an AudioWorklet (`js/deck-worklet.js`), which needs iPadOS 14.5 or newer, or a current Chromebook.

