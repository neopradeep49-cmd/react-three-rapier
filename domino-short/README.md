# Domino chain Short: 618 dominoes, one bell

A 45-second vertical (1080x1920, 30 fps) domino run with synced sound, built
with three.js, React Three Fiber, `@react-three/rapier`, drei and
`@react-three/postprocessing`. Every frame comes from a real Rapier simulation.

## What happens

| Video | Section |
| --- | --- |
| 0:00 | A finger taps the first domino |
| 0:01 | Straight start, then an S-curve |
| 0:06 | Double spiral (155 dominoes). The camera orbits slowly, and the middle runs at about 2x |
| 0:14 | Staircase climb: 10 steps of 0.25 units onto a raised board |
| 0:19 | Split 1 > 2 > 3: two lanes swing out, and the middle spur knocks down a 3-level pyramid wall |
| 0:22 | The lanes rejoin, and the run fans out to 7 rows |
| 0:23 | Top-down reveal: the 7 rows fall left to right and spell **NEPAL** in gold (shown at half speed) |
| 0:30 | Fan back in to 1, then 10 dominoes that each grow 1.25x |
| 0:34 | The giant pushes a marble into a slot in the board, and the marble runs down the ramp |
| 0:38 | The marble strikes the bell (0.25x slow motion) |
| 0:42 | The camera rises over the whole run |

## Physics

- Dominoes are 0.5 x 1 x 0.15 units (1 unit = 5 cm, so these are real 25 x 50 x 7.5 mm tiles).
  Each one is a Rapier rigid body with a cuboid collider, friction 0.4, restitution 0.05 and CCD on.
- Every body starts asleep. Rapier wakes a body only when something touches it.
- The spacing is 0.6 x domino height, centre to centre. Gravity is 40 units/s² (`src/config.ts`),
  so the wave runs at about 12 dominoes a second.
- The world steps at a fixed 1/240 s. Nothing depends on the machine's speed.
- The growing dominoes use 1.25x per step. At 1.5x, the 10th domino would be 57 times taller
  than the first, too tall to fit the table and the camera shot. Change `GROW_FACTOR` in
  `src/layout.ts` if you want to try it.
- The marble sits at the top of a slot cut into the board, so the falling giant lands over
  it instead of crushing it.

`npm run bake` checks that **every domino fell** and that the marble rang the bell.
With `--fix`, it finds the first domino left standing whose hitters all fell. It moves that
domino 0.08 units closer, saves `public/tweaks.json` and bakes again (6 tries). The current
layout passes with no tweaks: all 618 fall, and the bell is hit at 37.9 s of sim time.

## How it is made (three passes)

1. **Bake** (`?bake`, `src/bake/`). The whole run is simulated once with `@react-three/rapier`
   in headless Chromium. The script records each moving body's transform at 120 Hz and each
   collision start. For each collision it also records the impulse, summed from Rapier's
   contact-force events (force x dt) over the next 4 steps, and the time and position.
   The output is `public/bake.json`.
2. **Render** (`?render`, `src/Player.tsx`). Each frame maps video time to sim time
   (`src/playback.ts`, which handles the speed-ups and slow motion), reads every body's baked
   transform, places the camera and renders one frame. The camera path for all 1,350 frames
   is computed up front (`src/camera.ts`), so frames can render in any order on several
   browsers and still match. The shots are:
   - a spring follow cam on the wavefront (the dominoes that fell in the last 0.4 s)
   - a low chase angle
   - an orbit around the spiral
   - a top-down shot for the word
   - a low shot looking back along the growing dominoes
   - a 0.25x close-up on the bell
3. **Audio** (`scripts/audio.py`). The script builds the soundtrack from the collision log:
   - one synthesized click per domino hit, with pitch and volume set by the impulse,
     slight random variation, and stereo panning by where the hit is on screen
   - dull clacks when dominoes land on the table
   - sub thumps for the big ones
   - marble roll noise that follows the marble's speed
   - a brass bell chime
   - a soft D-major pad that ducks under the clicks

   librosa then detects the click onsets and compares them with the frame times of the
   collisions (`out/sync_report.json`). Finally, ffmpeg muxes the audio into the MP4.

## Re-render

Needs Node 22+, Playwright with Chromium, `ffmpeg`, and Python 3 with
`numpy scipy soundfile librosa`.

```bash
npm install
npm run build
node scripts/bake.mjs --fix        # ~20 s: simulate, check every domino fell -> public/bake.json
node scripts/render.mjs --workers 3   # ~15 min on 4 CPU cores -> out/video-silent.mp4
python3 scripts/audio.py           # -> out/audio.wav, out/sync_report.json, out/domino-short.mp4
```

Quick checks:

```bash
node scripts/render.mjs --stills 5,24,29,40   # stills at these video seconds -> out/stills/
npm run dev                                  # real-time preview of the baked run (?t=20 to start at 0:20)
```

If you change `src/layout.ts` or `src/config.ts`, run `npm run build` and bake again before you render.
