# publish.py - turns finished frames into the site's pictures. Run from the repository root:
#   python3 tools/rabbit-film/publish.py <frames>
# <frames>/yard holds the move out through the window, <frames>/cam-in* the walk up to it (one folder per camera list).
import glob, json, os, sys
from PIL import Image

F = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
D = f"{HERE}/../../src/app/public/media/white-rabbit/film/v2"
os.makedirs(D, exist_ok=True)
LOOKS = ("sun", "cloud")
size = lambda pattern: sum(os.path.getsize(p) for p in glob.glob(f"{D}/{pattern}")) // 1024


def pair(folder, mark, n):
    paths = [f"{folder}/f-{mark}{k}-{n}.png" for k in LOOKS]
    return paths if all(map(os.path.exists, paths)) else None


def save(src, name, mode="RGB", quality=80):
    Image.open(src).convert(mode).save(f"{D}/{name}.webp", quality=quality, method=6)


def sheets(n, have, cols=8, w=256, h=160):
    # the small soft set: every other picture, one sheet for each light, keys below zero before the window
    keys = [j - n for j in range(n) if not j % 2] + [f for f in have if not f % 2 or f == have[-1]]
    for k in LOOKS:
        sheet = Image.new("RGB", (cols * w, -(-len(keys) // cols) * h))
        for c, f in enumerate(keys):
            name = f"in-{k}-{f + n:02d}" if f < 0 else f"{k}-{f:02d}"
            sheet.paste(Image.open(f"{D}/{name}.webp").resize((w, h)), (c % cols * w, c // cols * h))
        sheet.save(f"{D}/small-{k}.webp", quality=60, method=6)
    json.dump({"cols": cols, "keys": keys}, open(f"{D}/small.json", "w"))


# the yard: 40 frames, the parked car on its own, and the wind loop at the end
have, cars = [], []
for f in range(40):
    plates, car = pair(f"{F}/yard", "", f"{f:03d}"), pair(f"{F}/yard", "car-", f"{f:03d}")
    if plates:
        for k, p in zip(LOOKS, plates):
            save(p, f"{k}-{f:02d}")
        have.append(f)
    if car:
        for k, p in zip(LOOKS, car):
            save(p, f"car-{k}-{f:02d}", "RGBA", 88)
        cars.append(f)
json.dump(have, open(f"{D}/frames.json", "w"))
json.dump(cars, open(f"{D}/car.json", "w"))
wind = [pair(f"{F}/yard", "", f"w{n:02d}") for n in range(16)]
if all(wind):
    for n, paths in enumerate(wind):
        for k, p in zip(LOOKS, paths):
            save(p, f"wind-{k}-{n:02d}")
    json.dump(len(wind), open(f"{D}/wind.json", "w"))

# the walk up to the window: the longest run of complete sections that ends at the window
parts = []
for name in ("cam-in", "cam-in2", "cam-in3", "cam-in4"):  # from the window back to the set
    cams = json.load(open(f"{HERE}/{name}.json"))
    if name == "cam-in":
        cams, last = cams[:-1], cams[-1]
    if not all(pair(f"{F}/{name}", "", f"{j:03d}") for j in range(len(cams))):
        break
    parts.insert(0, (name, cams))
if parts:
    for old in glob.glob(f"{D}/in-*.webp"):
        os.remove(old)
    every, parked = [], []
    for name, cams in parts:
        for j, cam in enumerate(cams):
            at = len(every)
            for k, p in zip(LOOKS, pair(f"{F}/{name}", "", f"{j:03d}")):
                save(p, f"in-{k}-{at:02d}")
            car = pair(f"{F}/{name}", "car-", f"{j:03d}")
            if car:
                for k, p in zip(LOOKS, car):
                    save(p, f"in-car-{k}-{at:02d}", "RGBA", 88)
                parked.append(at)
            every.append(cam)
    every.append(last)
    json.dump({"from": every[0]["pr"], "to": every[-1]["pr"], "cars": parked,
               "cams": [{k: c.get(k, 0) for k in ("pr", "p", "l", "fov", "roll")} for c in every]}, open(f"{D}/in.json", "w"))
sheets(len(every) - 1 if parts else 0, have)
print(f"yard {len(have)} frames, walk {len(parts)} sections, {size('*.webp')} KB, small sheets {size('small-*.webp')} KB")
