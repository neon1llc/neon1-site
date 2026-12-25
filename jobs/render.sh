#!/bin/bash
# jobs/render.sh - Renders the white rabbit walk's frames on a job machine (see tools/rabbit-film/README.md).
# Before running, put the uncommitted inputs in tools/rabbit-film/. Results go to $JOB_RESULTS; finished frames are skipped.
set -euo pipefail
dnf install -y -q libXi libXxf86vm libXfixes libXrender mesa-libGL libxkbcommon libSM libICE libXext xz tar
ROOT=$PWD
F=blender-4.5.15-linux-x64.tar.xz
for m in https://mirrors.ocf.berkeley.edu/blender/release https://mirror.clarkson.edu/blender/release https://ftp.nluug.nl/pub/graphics/blender/release; do
  curl -sSfL -o /tmp/$F $m/Blender4.5/$F && break  # blender.org refuses data-center addresses
done
echo "0d2b8bb2efe97e6c8eb57de6b7322f8800e1984e3125b60decca5f6771e4773e  /tmp/$F" | sha256sum -c -
tar xf /tmp/$F -C /tmp
export BLENDER=/tmp/blender-4.5.15-linux-x64/blender ROOT THREADS=$(($(nproc) / 4))
# one line per chunk of six frames: camera, frames, car or plate, samples
chunks() { python3 - <<'P'
import json
for cam in ("cam-in2", "cam-in3", "cam-in4"):
    n = len(json.load(open(f"tools/rabbit-film/{cam}.json")))
    for part, samples in (("plate", 20), ("car", 40)):
        if part == "car" and cam == "cam-in4":
            continue  # the window is out of sight
        for a in range(0, n, 6):
            print(cam, ",".join(map(str, range(a, min(a + 6, n)))), part, samples)
P
}
one() {
  cam=$1 frames=$2 part=$3 samples=$4
  mkdir -p "$JOB_RESULTS/$cam"
  n=$(python3 -c "import json;print(len(json.load(open('$ROOT/tools/rabbit-film/$cam.json'))))")
  if [ "$part" = car ]; then nocar= caronly=1; else nocar=1 caronly=; fi
  NOCAR=$nocar CARONLY=$caronly SECTION=$cam.json ANIM=$n ROOMF=room-090.json FRAMES=$frames \
    "$BLENDER" -b --factory-startup -P "$ROOT/tools/rabbit-film/build.py" -- 960 "$samples" "$JOB_RESULTS/$cam/f" > "/tmp/$cam-$part-${frames%%,*}.log" 2>&1
  grep -E "^FRAME|Error|Traceback" "/tmp/$cam-$part-${frames%%,*}.log" || true
}
export -f one
chunks | xargs -P 4 -L 1 bash -c 'one "$0" "$1" "$2" "$3"'
