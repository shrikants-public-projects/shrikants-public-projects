# Interface audio

The Glass implementation uses an original, offline Web Audio fallback because
the execution environment could not resolve the Kenney download host. No
third-party samples or runtime network requests are present.

| Cue | Trigger | Duration | Implementation |
| --- | --- | ---: | --- |
| tab | Intentional navigation or theme switch | 48 ms | Soft descending sine transient |
| open | Explicitly opening another urgent request | 74 ms | Lower descending sine transient |
| settle | Successful save, Done or Snooze | 128 ms | Muted descending confirmation |

The envelopes and frequencies were created for Rounds in `src/sound.ts`; no
external audio is incorporated. Sound defaults off and has a 25% volume default.

Proposed replacement source: [Kenney UI Audio](https://kenney.nl/assets/ui-audio),
published under CC0 by Kenney. The actual pack could not be downloaded or
auditioned; upstream filenames, individual sample edits and audible matching
have not been verified. Do not claim that the current cues are Kenney assets.
When replacing the fallback, audition the actual pack, trim and fade the three
chosen mono WAV files, put them in `public/audio/`, and record the original
filenames, source, license and edits here. The production server already
recognizes `audio/wav`.
