"""Puts the console program and everything it needs in one folder, for the desktop app.

  python3 engine/package.py [folder, desktop/console by default]

Run `npm run build` in app/ and `python3 engine/test.py --build-only` first.
"""
import os
import pathlib
import re
import shutil
import subprocess
import sys

here = pathlib.Path(__file__).resolve().parent
build, screen = here / "build", here.parent / "app" / "dist"
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else here.parent / "desktop" / "console").resolve()

shutil.rmtree(out, ignore_errors=True)
out.mkdir(parents=True)
for name in ("index.html", "host.js"):
    shutil.copy2(screen / name, out)
shutil.copy2(here / "qlcplus" / "COPYING", out / "QLC+ licence.txt")
shutil.copy2(here / "rtmidi" / "LICENSE", out / "RtMidi licence.txt")
shutil.copy2(here / "miniaudio" / "LICENSE", out / "miniaudio licence.txt")
plugins = [p for p in (build / "plugins").iterdir() if p.suffix in (".so", ".dylib", ".dll")]
(out / "plugins").mkdir()


def output(*command):
    return subprocess.run([str(c) for c in command], check=True, capture_output=True, text=True).stdout


def secure(name):
    """The part of Qt that makes secure connections with what the system has, for StageWire."""
    qmake = shutil.which("qmake6") or shutil.which("qmake") or sys.exit("qmake is not on the path")
    return pathlib.Path(output(qmake, "-query", "QT_INSTALL_PLUGINS").strip()) / "tls" / name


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
