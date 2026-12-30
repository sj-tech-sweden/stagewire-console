"""Collects the licences of what Qt itself takes from others, for the parts of Qt that come with the app.

  python3 engine/licences/qt_parts.py 6.10.2

Writes "Qt parts.txt" beside it. Run it again with every new version of Qt; package.py checks the version.
"""
import io
import json
import pathlib
import posixpath
import re
import sys
import tarfile
import urllib.request

version = sys.argv[1]
OURS = {"qtcore", "qtdbus", "qtgui", "qtmultimedia", "qtnetwork", "qtqml", "qtwebsockets"}
LEFT_OUT = {"android-native-style"}  # not on Windows or Mac, and FFmpeg does not come along (package.py)

parts, texts = [], {}
for module in ("qtbase", "qtdeclarative", "qtmultimedia", "qtwebsockets"):
    with urllib.request.urlopen(f"https://codeload.github.com/qt/{module}/tar.gz/refs/tags/v{version}") as answer:
        tar = tarfile.open(fileobj=io.BytesIO(answer.read()))
    top = tar.getnames()[0].split("/")[0]
    names = set(tar.getnames())
    read = lambda name: tar.extractfile(name).read().decode("utf-8-sig", "replace").replace("\r\n", "\n").strip()
    for name in sorted(n for n in names if n.endswith("/qt_attribution.json")):
        found = json.loads(read(name), strict=False)
        for part in found if isinstance(found, list) else [found]:
            if part.get("QDocModule") not in OURS or "libs" not in part.get("QtParts", ["libs"]) or part["Id"] in LEFT_OUT or part["Id"].startswith("ffmpeg"):
                continue
            files = part.get("LicenseFiles") or [part["LicenseFile"]] if part.get("LicenseFile") or part.get("LicenseFiles") else []
            files = [posixpath.normpath(posixpath.join(posixpath.dirname(name), f)) for f in files]
            files = files or [f"{top}/LICENSES/{one}.txt" for one in re.split(r" (?:AND|OR|WITH) ", part["LicenseId"])]
            for f in files:
                if f not in names:
                    sys.exit(f"{part['Id']}: {f} is missing")
                texts.setdefault(read(f), []).append(part["Name"])
            owner = part.get("Copyright") or (read(posixpath.join(posixpath.dirname(name), part["CopyrightFile"])) if part.get("CopyrightFile") else "")
            owner = "\n".join(owner) if isinstance(owner, list) else owner
            parts.append(f"{part['Name']} ({part['LicenseId']})\n{part.get('Homepage', '')}\n{owner.strip()}")

line = f"\n\n{'-' * 78}\n\n"
out = [f"Qt {version} takes these parts from others. Their licences are further down.", *parts]
out += [f"The licence of {', '.join(dict.fromkeys(of))}\n\n{text}" for text, of in texts.items()]
pathlib.Path(__file__).with_name("Qt parts.txt").write_text(line.join(out) + "\n", "utf-8")
print(f"{len(parts)} parts, {len(texts)} licences")
