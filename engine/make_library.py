"""Makes the screen's fixture library, app/src/library.json, from the QLC+ checkout that test.py fetched.

  python3 engine/make_library.py

One line per fixture: [maker, model, kind, [[mode, [channel, ...], pixels], ...],
[[channel name, role, how], ...], [pan, tilt, zoom from, zoom to]].
Pixels is how many parts light up by themselves, and is only there when QLC+ says that it is more than one.
A role says which of the console's values drives the channel. How says what its values mean, where that is not
simply 0 to 255 (see how() below and app/src/engine/dmx.js). The last list has degrees, 0 when unknown.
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
    # QLC+ files these under Shutter too
    if re.search("iris|blade|framing|duration", channel.get("Name", ""), re.I):
        return ""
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


def how(channel, role):
    """What the values mean.
    dim: [lowest, highest] when only a part of the channel dims
    strobe: [open, slowest, fastest], or [open] when it can't strobe
    gobo: the value of every gobo, open first
    zoom: -1 when it goes from wide to narrow
    anything else: the value to leave it on, when that is not 0
    """
    preset = channel.get("Preset", "")
    caps = [(int(c.get("Min")), int(c.get("Max")), c.get("Preset") or "", (c.text or "").strip().lower())
            for c in channel.findall(NS + "Capability")]
    default = int(channel.get("Default") or 0)

    def find(test):
        return next((c for c in caps if test(c)), None)

    if role == "dim":
        part = find(lambda c: re.search(r"dim|intens|0 ?%? ?(-|to|→|\.+) ?100", c[3]) and "strobe" not in c[3] and c[1] - c[0] > 60)
        return [part[0], part[1]] if part and (part[0] > 1 or part[1] < 254) else None
    if role == "strobe":
        if preset:
            return [0, 255, 1] if preset == "ShutterStrobeFastSlow" else None
        is_open = find(lambda c: c[2] in ("ShutterOpen", "LampOn") and not re.search("clos|blackout", c[3])) or find(lambda c: not c[2] and re.search(r"\bopen$|^open|no func|no strobe|^off|led on|light on|always on", c[3]))
        slow = find(lambda c: c[2] in ("StrobeSlowToFast", "StrobeFreqRange")) or find(lambda c: c[2] == "StrobeFastToSlow") \
            or find(lambda c: not c[2] and "strobe" in c[3] and not re.search("random|sound|no strobe", c[3]) and c[1] - c[0] > 20)
        if is_open:
            value = (is_open[0] + is_open[1]) // 2 if is_open[0] else 0
        else:  # not said
            closed = find(lambda c: c[2] == "ShutterClose" or re.search("clos|blackout", c[3]))
            value = 255 if closed and closed[0] == 0 and not (slow and slow[1] == 255) else 0
        if not slow:
            return [value]
        back = slow[2] == "StrobeFastToSlow" or re.search("fast.*slow", slow[3])
        return [value, slow[1], slow[0]] if back else [value, slow[0], slow[1]]
    if role == "gobo":
        slots = [c for c in caps if c[2] == "GoboMacro" or not c[2] and not re.search("shak|rot|scroll|spin|rainbow|rotat|speed", c[3])]
        slots.sort(key=lambda c: (not re.search("open|no gobo|no func", c[3]), c[0]))
        return [(c[0] + c[1]) // 2 if c[0] else 0 for c in slots[:20]] or None
    if role == "zoom":
        cap = caps[0] if len(caps) == 1 else None
        back = preset == "BeamZoomBigSmall" or cap and (cap[2] == "BigToSmall" or re.search("(wide|big|max).*(narrow|small|min)", cap[3]))
        return -1 if back else None
    if role in ("pan", "tilt") or role in COLOURS.values():
        return None
    if preset == "ShutterIrisMinToMax":
        return 255
    if "iris" in channel.get("Name", "").lower() and not preset:
        opened = find(lambda c: re.search("open", c[3]) and not re.search("clos|puls|min", c[3]))
        opening = find(lambda c: re.search("(clos|min|small).*(open|max|big)", c[3]))
        return (opened[0] if opened else opening[1] if opening else default) or None
    if role == "wheel":
        white = find(lambda c: re.search("open|no func", c[3]))
        return default or (white[0] if white else 0) or None
    return default or None


def physical(root):
    """Degrees: [pan, tilt, zoom from, zoom to]. A mode can have its own, the first one that says wins."""
    out = [0, 0, 0, 0]
    for found in root.iter(NS + "Physical"):
        focus, lens = found.find(NS + "Focus"), found.find(NS + "Lens")
        new = [float(e.get(k) or 0) if e is not None else 0 for e, k in
               ((focus, "PanMax"), (focus, "TiltMax"), (lens, "DegreesMin"), (lens, "DegreesMax"))]
        out = [round(a or b, 1) for a, b in zip(out, new)]
    if out[3] <= out[2]:
        out[2] = out[3] = 0
    return [int(v) if v == int(v) else v for v in out]


def described(channel):
    name, what = channel.get("Name"), role(channel)
    more = how(channel, what)
    return [name, what] if more is None else [name, what, more]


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
                     modes, [described(c) for c in channels], physical(root)])
rows.sort(key=lambda row: (row[0].lower(), row[1].lower()))
out = here.parent / "app" / "src" / "library.json"
out.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n", encoding="utf-8")
print(len(rows), "fixtures,", out.stat().st_size // 1024, "kB")
