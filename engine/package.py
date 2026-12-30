"""Puts the console program and everything it needs in one folder, for the desktop app.

  python3 engine/package.py [folder, desktop/console by default]

Run `npm run build` in app/, `npm install` in engine/console/ and `python3 engine/build.py` first.
"""
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

OLDEST_MACOS = 13  # what Electron needs. Also in CMakeLists.txt and docs/getting-started.md

here = pathlib.Path(__file__).resolve().parent
build, console, screen = here / "build", here / "console", here.parent / "app" / "dist"
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else here.parent / "desktop" / "console").resolve()

shutil.rmtree(out, ignore_errors=True)
out.mkdir(parents=True)
for name in ("index.html", "host.js"):
    shutil.copy2(screen / name, out)
for file in console.glob("*.mjs"):
    shutil.copy2(file, out)

# The web sockets, in a folder that electron-builder does not leave out as it does node_modules
shutil.copytree(console / "node_modules" / "ws", out / "ws")
(out / "package.json").write_text(json.dumps({"type": "module", "imports": {"#ws": "./ws/wrapper.mjs"}}), "utf-8")

program = "lights.exe" if os.name == "nt" else "lights"
built = next((p for p in (build / "Release" / program, build / program) if p.exists()), None) or sys.exit("Build it first: python3 engine/build.py")
shutil.copy2(built, out)
if sys.platform == "darwin":
    # A part that is built for a newer macOS than the app says it needs would not start there
    shown = subprocess.run(["vtool", "-show-build", str(built)], check=True, capture_output=True, text=True).stdout
    needs = re.findall(r"^\s+minos (\d+)", shown, re.M) or sys.exit("vtool does not say which macOS the lights program needs")
    if max(map(int, needs)) > OLDEST_MACOS:
        sys.exit(f"The lights program needs macOS {max(map(int, needs))}, and the app should run on {OLDEST_MACOS}")

for source, name in ((here.parent / "LICENSE", "StageWire Console licence.txt"), (here / "licences" / "Apache-2.0.txt", "Apache licence 2.0.txt"),
                     (here / "rtmidi" / "LICENSE", "RtMidi licence.txt"), (here / "miniaudio" / "LICENSE", "miniaudio licence.txt")):
    shutil.copy2(source, out / name)


def notices():
    """What the licences of the other parts ask to say, for the program and for what is in index.html."""
    text = ["""StageWire Console is under the MIT licence ("StageWire Console licence.txt"). It is made with the work of others, listed here,
which keeps its own licences. They are in this folder, and those of Electron and Chromium come with the app.

The list of fixtures in the screen (index.html) is made from the fixture library of QLC+, in another form. That is copyright Heikki
Junnila, Massimo Callegari and contributors, and stays under the Apache License 2.0 ("Apache licence 2.0.txt").

RtMidi, copyright Gary P. Scavone ("RtMidi licence.txt"), and miniaudio, by David Reid ("miniaudio licence.txt"), are in the program
that sends the DMX.

The screen (index.html) and the console program hold the packages below. The icons of the screen are Google's Material Icons, under
the Apache License 2.0 too."""]
    ws = console / "node_modules" / "ws"
    text.append(f"ws {json.loads((ws / 'package.json').read_text('utf-8'))['version']}\n\n" + (ws / "LICENSE").read_text("utf-8").strip())
    app = here.parent / "app"
    for name in json.loads((app / "package.json").read_text("utf-8"))["dependencies"]:
        package = app / "node_modules" / name
        version = json.loads((package / "package.json").read_text("utf-8"))["version"]
        text.append(f"{name} {version}\n\n" + (package / "LICENSE").read_text("utf-8").strip())
        text += [f"The font {f.name.removesuffix('-OFL.txt')}\n\n" + f.read_text("utf-8").strip() for f in sorted(package.glob("fonts/*-OFL.txt"))]
    return f"\n\n{'-' * 78}\n\n".join(text) + "\n"


(out / "Licences.txt").write_text(notices(), "utf-8")
print("\n".join(sorted(str(p.relative_to(out)) for p in out.rglob("*") if p.is_file())))
