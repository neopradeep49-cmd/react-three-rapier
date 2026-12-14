# Bindu Saves 50 Hz: oil pressure governor Short

A 60-second vertical (1080x1920, 30 fps) explainer of how a hydro turbine's
oil pressure governor holds 50 Hz. It is built with three.js, React Three Fiber
and `@react-three/rapier`, with no Blender and no external models.

## Story (6 scenes)

| Time | Scene |
| --- | --- |
| 0:00 to 0:05 | Hook: the valley switches on, but the frequency holds |
| 0:05 to 0:15 | More load slows the turbine, and frequency falls to 49.5 Hz |
| 0:15 to 0:30 | Flyball governor (Gopal) drops in and moves the pilot valve |
| 0:30 to 0:45 | Accumulator oil (Bindu, red) drives the servomotor, gate ring and wicket gates |
| 0:45 to 0:55 | Feedback linkage re-centres the pilot valve, and the speed setter trims to 50 Hz |
| 0:55 to 1:00 | Payoff: "Small valve. Big oil. Huge gates." |

High-pressure oil is red, return oil is blue and water is turquoise.

## How it works

- `src/sim.ts` is the single engineering model (swing equation, floating lever,
  4 % droop, servo, speed setter). Every moving part reads from it.
- `src/scene/Particles.tsx` uses Rapier for the water that swirls through the
  kinematic wicket gates and runner, and for return oil dropping into the sump.
  The world is stepped manually at 1/60 s, so renders are deterministic.
- `src/overlay/Overlay.tsx` draws the Hz meter, captions, insets and payoff.
- `src/script.ts` and `src/vo.json` hold the captions and voice-over timings.
- `src/scene/CameraRig.tsx` holds the camera keyframes for each shot.

Story licence: the servomotor is held until 0:30 so each link of the chain can be
shown in turn. A real governor reacts within seconds, and the video says so.

## Run

```bash
npm install
npm run dev            # real-time preview, add ?t=30 to start at 0:30
npm run build
node scripts/render.mjs                    # out/governor-short.mp4 + .srt (about 7 min on 4 CPU cores)
node scripts/render.mjs --stills 2,22,40   # quick check stills in out/stills/
```

The render script needs Playwright with Chromium and `ffmpeg` on the PATH.
The MP4 is silent, so add your voice-over (`out/governor-short.srt` has the
lines and timings) and music in your editor.
