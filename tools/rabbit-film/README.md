# White rabbit pictures

The white rabbit walk is path traced with Blender 4.5 (Cycles) into still frames. The page plays them by scroll and draws the live things (screen, car, dust, rays) over them (`src/app/public/js/white-rabbit-film.js`).

| File | What it does |
|---|---|
| `build.py` | Rebuilds the yard and room in Blender and renders: `blender -b --factory-startup -P build.py -- <width> <samples> <out prefix>` |
| `autumn.py` | Autumn leaf colouring that `build.py` uses |
| `cam-in*.json` | Camera for each frame of the walk, from the window (`cam-in`) back to the set (`cam-in4`) |
| `dump.cjs`, `dumproom.cjs` | Write the live scene's geometry to `scene.json` and `room.json` |
| `publish.py` | Turns rendered frames into the site's WebP files |

## Inputs `build.py` expects beside it

Not committed, for size:

- `scene.json`, `ground.png`, `room-090.json`: dumps of the live scene (the `.cjs` scripts, run against a local copy of the site that exposes the scene as `window.__s`).
- `plan/polyhaven/`: CC0 models, textures, and sky from [Poly Haven](https://polyhaven.com). `build.py` names each one.
- `site/src/app/public/media/white-rabbit/car.glb`: the site's car model.

## Render settings

Set by environment: `SECTION` (camera file), `ANIM` (its frame count), `FRAMES` (which ones), `ROOMF` (room dump), `NOCAR=1` (frames without the car), `CARONLY=1` (the car alone), `THREADS`. Frames are 960 wide, 20 samples, 40 for the car. Existing frames are skipped. Each render needs about 28 GB of memory.

On AWS, `n1 job run jobs/render.json` (neon1-harness, `tools/big-jobs`) runs `jobs/render.sh` on a machine that shuts itself down.
