"""Puts the console program and everything it needs in one folder, for the desktop app.

  python3 engine/package.py [folder, desktop/console by default]

Run `npm run build` in app/ and `python3 engine/test.py --build-only` first.
"""
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

OLDEST_MACOS = 13  # what Qt and Electron need. Also in CMakeLists.txt and docs/getting-started.md

here = pathlib.Path(__file__).resolve().parent
build, screen = here / "build", here.parent / "app" / "dist"
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else here.parent / "desktop" / "console").resolve()

shutil.rmtree(out, ignore_errors=True)
out.mkdir(parents=True)
for name in ("index.html", "host.js"):
    shutil.copy2(screen / name, out)
shutil.copy2(here.parent / "LICENSE", out / "StageWire Console licence.txt")
shutil.copy2(here / "qlcplus" / "COPYING", out / "QLC+ licence.txt")
kissfft = here / "qlcplus" / "engine" / "audio" / "src" / "kissfft"
(out / "KISS FFT licence.txt").write_text("\n\n".join((kissfft / f).read_text("utf-8") for f in ("COPYING", "LICENSE-BSD-3-Clause")), "utf-8")
shutil.copy2(here / "rtmidi" / "LICENSE", out / "RtMidi licence.txt")
shutil.copy2(here / "miniaudio" / "LICENSE", out / "miniaudio licence.txt")
shutil.copy2(here / "licences" / "LGPL-3.0.txt", out / "Qt licence.txt")
shutil.copy2(here / "licences" / "GPL-3.0.txt", out / "Qt licence, the GPL it builds on.txt")
shutil.copy2(here / "licences" / "Qt parts.txt", out / "Qt licence, parts from others.txt")
if os.name == "nt":
    shutil.copy2(here / "licences" / "Windows runtime.txt", out / "Windows runtime licence.txt")
plugins = [p for p in (build / "plugins").iterdir() if p.suffix in (".so", ".dylib", ".dll")]
(out / "plugins").mkdir()


def output(*command):
    return subprocess.run([str(c) for c in command], check=True, capture_output=True, text=True).stdout


def notices(qt):
    """What the licences of the other parts ask to say, for the libraries and for what is in index.html."""
    text = [f"""StageWire Console is under the MIT licence ("StageWire Console licence.txt"). It is made with the work of others, listed here,
which keeps its own licences. They are in this folder.

Qt {qt}, copyright The Qt Company Ltd. and other contributors, under the GNU Lesser General Public License, version 3
("Qt licence.txt"). It is used unmodified, as separate library files that you may replace with your own build of them. On a Mac
the app then has to be signed again: codesign --force --deep --sign - "StageWire Console.app". The source of this version is at
https://download.qt.io/archive/qt/{qt.rsplit(".", 1)[0]}/{qt}/ and the parts that Qt itself takes from others are in
"Qt licence, parts from others.txt". Among them are FreeType, copyright The FreeType Project (www.freetype.org), and software that is
based in part on the work of the Independent JPEG Group.

QLC+, copyright Heikki Junnila, Massimo Callegari and contributors ("QLC+ licence.txt", the Apache License 2.0). It is used
unmodified. The list of fixtures in the screen (index.html) is made from its fixture library, in another form, and stays under that
licence. QLC+ holds KISS FFT, copyright Mark Borgerding ("KISS FFT licence.txt").

RtMidi, copyright Gary P. Scavone ("RtMidi licence.txt"), and miniaudio, by David Reid ("miniaudio licence.txt").

On Windows libc++ and libunwind come along, from the LLVM project, and the MinGW-w64 runtime ("Windows runtime licence.txt").

The screen (index.html) holds the packages below. Its icons are Google's Material Icons, under the Apache License 2.0, which is
the text in "QLC+ licence.txt"."""]
    app = here.parent / "app"
    for name in json.loads((app / "package.json").read_text("utf-8"))["dependencies"]:
        package = app / "node_modules" / name
        version = json.loads((package / "package.json").read_text("utf-8"))["version"]
        text.append(f"{name} {version}\n\n" + (package / "LICENSE").read_text("utf-8").strip())
        text += [f"The font {f.name.removesuffix('-OFL.txt')}\n\n" + f.read_text("utf-8").strip() for f in sorted(package.glob("fonts/*-OFL.txt"))]
    return f"\n\n{'-' * 78}\n\n".join(text) + "\n"


def qmake(what):
    program = shutil.which("qmake6") or shutil.which("qmake") or sys.exit("qmake is not on the path")
    return output(program, "-query", what).strip()


def secure(name):
    """The part of Qt that makes secure connections with what the system has, for StageWire."""
    return pathlib.Path(qmake("QT_INSTALL_PLUGINS")) / "tls" / name


qt = qmake("QT_VERSION")
(out / "Licences.txt").write_text(notices(qt), "utf-8")
# On Linux, only to try the app, Qt is whatever the system has
if sys.platform != "linux" and not (here / "licences" / "Qt parts.txt").read_text("utf-8").startswith(f"Qt {qt} "):
    sys.exit(f"The licences are of another Qt: python3 engine/licences/qt_parts.py {qt}")

if sys.platform == "darwin":
    # A small app bundle, because macdeployqt knows how to fill one
    inside = out / "console.app" / "Contents"
    (inside / "MacOS").mkdir(parents=True)
    (inside / "PlugIns").mkdir()
    shutil.copy2(build / "console", inside / "MacOS")
    (inside / "Info.plist").write_text(
        '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>'
        "<key>CFBundleExecutable</key><string>console</string>"
        "<key>CFBundleIdentifier</key><string>se.sj-tech.stagewire-console.engine</string>"
        "<key>CFBundleName</key><string>StageWire Console engine</string>"
        f"<key>LSMinimumSystemVersion</key><string>{OLDEST_MACOS}.0</string>"
        "<key>CFBundlePackageType</key><string>APPL</string><key>LSUIElement</key><true/>"
        "<key>NSLocalNetworkUsageDescription</key><string>Sends DMX to the lights over the network.</string>"
        "<key>NSMicrophoneUsageDescription</key><string>Listens to timecode on the sound input you choose.</string>"
        "</dict></plist>")
    for p in plugins:
        shutil.copy2(p, inside / "PlugIns")
    (inside / "PlugIns" / "tls").mkdir()
    shutil.copy2(secure("libqsecuretransportbackend.dylib"), inside / "PlugIns" / "tls")
    engine = next((build / "qlc" / "engine" / "src").glob("*qlcplusengine*.dylib")).parent
    copies = [f"-executable={p}" for p in (inside / "PlugIns").rglob("*.dylib")]
    subprocess.run(["macdeployqt", out / "console.app", *copies, f"-libpath={engine}", "-no-plugins", "-codesign=-"], check=True)
    # A part that is built for a newer macOS than the app says it needs would not start there
    for p in [inside / "MacOS" / "console", *(inside / "PlugIns").rglob("*.dylib"), *(inside / "Frameworks").glob("*.dylib")]:
        for needs in re.findall(r"^\s+minos (\d+)", output("vtool", "-show-build", p), re.M):
            if int(needs) > OLDEST_MACOS:
                sys.exit(f"{p.name} needs macOS {needs}, and the app should run on {OLDEST_MACOS}")
    (out / "plugins").rmdir()
    (out / "plugins").symlink_to("console.app/Contents/PlugIns")
elif os.name == "nt":
    for p in plugins:
        shutil.copy2(p, out / "plugins")
    shutil.copy2(build / "console.exe", out)
    (out / "tls").mkdir()
    shutil.copy2(secure("qschannelbackend.dll"), out / "tls")
    # Every DLL that is not part of Windows, found with the ldd of MSYS2
    env = dict(os.environ, PATH=os.pathsep.join([str(build / "qlc" / "engine" / "src"), os.environ["PATH"]]))
    for p in [build / "console.exe", *plugins, *(out / "tls").iterdir()]:
        for line in subprocess.run(["ldd", str(p)], check=True, capture_output=True, text=True, env=env).stdout.splitlines():
            found = re.search(r"=> (/.*\S) \(", line)
            if not found or re.match(r"/[a-z]/windows/", found[1], re.I):
                if "not found" in line:
                    sys.exit(f"{p.name}: {line.strip()}")
                continue
            source = output("cygpath", "-w", found[1]).strip()
            if not (out / pathlib.PureWindowsPath(source).name).exists():
                shutil.copy2(source, out)
else:
    # Only to try the desktop app on Linux: Qt comes from the system
    for p in plugins:
        shutil.copy2(p, out / "plugins")
    shutil.copy2(build / "console", out)
print("\n".join(sorted(str(p.relative_to(out)) for p in out.rglob("*") if p.is_file() and ".framework" not in str(p))))
