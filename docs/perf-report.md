# White rabbit scene: performance report

Measured by `make perf` (scripts/perf.cjs) on site v0.89.0, in headless Chromium 161.0.8219.4, on 2026-12-26.

## How it is measured

The script serves the site on loopback, enters the scene the way a visitor does (`?rabbit=now`, then a click or tap on the rabbit), and scrolls to six fixed checkpoints. At each one it records 12 frames of three.js's `renderer.info`: draw calls and triangles for the scene and for the whole frame (every postprocessing pass), plus live geometries, textures, and shader programs. Counts are the median frame. Geometries, textures, and programs are the most seen.

The budget holds these counts because they depend on the scene, not the machine. Headless Chromium draws WebGL in software (SwiftShader), so **frame times and the time to the first frame are software-rendered**. Compare them only between runs on the same machine. The scene's adaptive step sees those slow frames too, lowers its pixel ratio, and drops bloom, so each row notes the pixel ratio and postprocessing passes it ran at. A real desktop GPU keeps bloom, which adds about a dozen full-screen draws from the window on.

Scene ready is the time from the catch to the first composed frame.

## Desktop, 1440x900 at 1x

Pointer is fine (the desktop path). Scene ready: 2,815 ms (software-rendered). Bytes fetched after the catch: 4,293 KB.

| Progress | In view | Scene calls | Scene triangles | Frame calls | Frame triangles | Geometries | Textures | Programs | Frame p50 / p95 ms (software) | Pixel ratio, passes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 0.05 | at the TV, the landing on its screen | 67 | 421,194 | 69 | 421,196 | 544 | 76 | 64 | 2413 / 2437 | 1, 3 |
| 0.30 | gliding back across the floor, the set and both chairs | 385 | 508,567 | 401 | 508,583 | 544 | 76 | 65 | 3073 / 3082 | 1, 5 |
| 0.45 | turned to the window, the sun in the eyes | 359 | 443,328 | 375 | 443,344 | 544 | 76 | 65 | 2652 / 2676 | 1, 5 |
| 0.70 | walking over, the car on the sill | 359 | 443,328 | 375 | 443,344 | 544 | 76 | 65 | 2676 / 2693 | 1, 5 |
| 0.85 | at the open window, the yard below | 359 | 443,328 | 375 | 443,344 | 544 | 76 | 65 | 2651 / 2677 | 1, 5 |
| 0.95 | out through the opening, the yard and the water | 359 | 443,328 | 375 | 443,344 | 544 | 76 | 65 | 2624 / 2650 | 1, 5 |

Hidden tab: audio running before, suspended while hidden, running after.

## Pixel 7 emulation (412x839 at 2.625x, touch), CPU 4x slower

Pointer is coarse (the phone path: pixel ratio capped at 1.5, the lighter car, no bloom, no antialiasing). Scene ready: 4,731 ms (software-rendered). Bytes fetched after the catch: under today's; this run's 8,561 KB counted each prefetched file twice.

| Progress | In view | Scene calls | Scene triangles | Frame calls | Frame triangles | Geometries | Textures | Programs | Frame p50 / p95 ms (software) | Pixel ratio, passes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 0.05 | at the TV, the landing on its screen | 56 | 285,612 | 58 | 285,614 | 544 | 76 | 64 | 1677 / 1726 | 1.5, 3 |
| 0.30 | gliding back across the floor, the set and both chairs | 296 | 351,626 | 299 | 351,629 | 544 | 76 | 65 | 1716 / 1767 | 1.5, 4 |
| 0.45 | turned to the window, the sun in the eyes | 221 | 346,943 | 224 | 346,946 | 544 | 76 | 65 | 1985 / 2024 | 1.5, 4 |
| 0.70 | walking over, the car on the sill | 166 (max 169) | 311,258 | 169 | 311,261 | 544 | 76 | 65 | 1532 / 1646 | 1.5, 4 |
| 0.85 | at the open window, the yard below | 166 (max 169) | 311,258 | 169 | 311,261 | 544 | 76 | 65 | 1537 / 1570 | 1.5, 4 |
| 0.95 | out through the opening, the yard and the water | 169 (max 172) | 311,490 | 172 | 311,493 | 544 | 76 | 65 | 1538 / 1578 | 1.5, 4 |

Hidden tab: audio running before, suspended while hidden, running after.

## Budget

`scripts/perf-budget.json` holds the most each profile may reach at any checkpoint. It was set from v0.31.0's counts with about 10% headroom, rounded up, and raised the same way for the fuller yard and the baked room light. The desktop's frame calls, textures, and programs also leave room for bloom. A feature that goes past the budget fails `make perf` and needs a deliberate budget change. Frame times are not budgeted, since this runner can't measure them.

| Profile | Scene calls | Scene triangles | Frame calls | Geometries | Textures | Programs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| desktop | 385 of 460 | 508,567 of 560,000 | 401 of 500 | 544 of 585 | 76 of 90 | 65 of 75 |
| phone | 296 of 320 | 351,626 of 390,000 | 299 of 325 | 544 of 560 | 76 of 84 | 65 of 72 |

Every profile is within its budget.

## Hidden tabs

The scene draws only from `requestAnimationFrame`, which browsers stop for hidden tabs. The controller suspends the audio device on `visibilitychange` and resumes it on return. Headless pages are always visible, so the script reports the page as hidden through `visibilityState` and the event. The adaptive quality step ignores a frame gap over a second, so returning to the tab doesn't lower quality.

## Running it

```bash
make perf                                   # measure and check the budget
PERF_REPORT=docs/perf-report.md make perf   # also rewrite this report
```

It needs Node's `playwright` package and its Chromium, like `make behavior`, so it stays out of `make check`. A desktop and a phone run take a few minutes. Run it before adding to the room or the yard, and raise a budget only on purpose, in the same change.
