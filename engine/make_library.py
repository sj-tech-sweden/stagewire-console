"""Makes the screen's fixture library, app/src/library.json, from the QLC+ checkout that test.py fetched.

  python3 engine/make_library.py

One line per fixture: [maker, model, kind, [[mode, [channel, ...], pixels], ...], [[channel name, role], ...]].
Pixels is how many parts light up by themselves, and is only there when QLC+ says that it is more than one.
A role says which of the console's values drives the channel. Only the names and the order of the
channels are taken, not what every value of a channel does: the engine reads that from QLC+ itself.
"""
import json
import pathlib
import re
import xml.etree.ElementTree as ET

here = pathlib.Path(__file__).resolve().parent
fixtures = here / "qlcplus" / "resources" / "fixtures"
NS = "{http://www.qlcplus.org/FixtureDefinition}"

PRESETS = {
    "IntensityMasterDimmer": "dim", "IntensityDimmer": "dim",
    "IntensityMasterDimmerFine": "dimFine", "IntensityDimmerFine": "dimFine",
    "PositionPan": "pan", "PositionPanFine": "panFine", "PositionTilt": "tilt", "PositionTiltFine": "tiltFine",
    "IntensityRed": "r", "IntensityGreen": "g", "IntensityBlue": "b", "IntensityWhite": "w", "IntensityAmber": "a",
    "IntensityUV": "uv", "IntensityLime": "lime", "IntensityIndigo": "indigo",
    "IntensityCyan": "c", "IntensityMagenta": "m", "IntensityYellow": "y",
    "ColorWheel": "wheel", "ColorMacro": "wheel", "GoboWheel": "gobo",
    "ShutterStrobeSlowFast": "strobe", "ShutterStrobeFastSlow": "strobe",
    "BeamZoomSmallBig": "zoom", "BeamZoomBigSmall": "zoom",
    "BeamFocusNearFar": "focus", "BeamFocusFarNear": "focus",
}
GROUPS = {"Colour": "wheel", "Gobo": "gobo", "Shutter": "strobe", "Prism": "prism"}
COLOURS = {"Red": "r", "Green": "g", "Blue": "b", "White": "w", "Amber": "a", "UV": "uv", "Lime": "lime",
           "Indigo": "indigo", "Cyan": "c", "Magenta": "m", "Yellow": "y"}


def role(channel):
    preset = channel.get("Preset")
    if preset:
        return PRESETS.get(preset, "")
    group = channel.find(NS + "Group")
    if group is None:
        return ""
    kind, fine = (group.text or "").strip(), group.get("Byte") == "1"
    name = channel.get("Name", "")
    if kind in ("Pan", "Tilt"):
        return kind.lower() + ("Fine" if fine else "")
    if fine:
        return ""
    if kind == "Intensity":
        colour = (channel.findtext(NS + "Colour") or "").strip()
        if colour in COLOURS:
            return COLOURS[colour]
        return "dim" if re.search(r"dim|intens|master", name, re.I) else ""
    if kind == "Beam":
        return "zoom" if re.search("zoom", name, re.I) else "focus" if re.search("focus", name, re.I) else ""
    # The first gobo wheel, not its rotation
    if kind == "Gobo" and re.search(r"rot|spin|speed|shake", name, re.I):
        return ""
    return GROUPS.get(kind, "")


def pixels(mode, roles):
    """Heads that share all their channels are one light, and a head without light is none."""
    heads = {tuple(sorted(int(c.text) for c in head.findall(NS + "Channel"))) for head in mode.findall(NS + "Head")}
    return sum(any(i < len(roles) and (roles[i] == "dim" or roles[i] in COLOURS.values()) for i in head) for head in heads)


rows = []
for path in sorted(fixtures.glob("*/*.qxf")):
    root = ET.parse(path).getroot()
    channels = root.findall(NS + "Channel")
    index = {c.get("Name"): i for i, c in enumerate(channels)}
    modes = []
    for mode in root.findall(NS + "Mode"):
        inside = sorted(mode.findall(NS + "Channel"), key=lambda c: int(c.get("Number")))
        if inside:
            order = [index[c.text] for c in inside]
            count = pixels(mode, [role(channels[i]) for i in order])
            modes.append([mode.get("Name"), order] + ([count] if count > 1 else []))
    if modes:
        rows.append([root.findtext(NS + "Manufacturer"), root.findtext(NS + "Model"), root.findtext(NS + "Type"),
                     modes, [[c.get("Name"), role(c)] for c in channels]])
rows.sort(key=lambda row: (row[0].lower(), row[1].lower()))
out = here.parent / "app" / "src" / "library.json"
out.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n", encoding="utf-8")
print(len(rows), "fixtures,", out.stat().st_size // 1024, "kB")
