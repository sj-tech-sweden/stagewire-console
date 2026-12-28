"""Listens to the sACN the output test sends, runs the test, and judges the levels received.

  python3 check.py <output_test binary> <qlcplus checkout> <plugin folder> <sender IPv4>
                   [--soak SECONDS] [--multicast LISTENER_IPv4] [--through COMMAND]

QLC+ turns multicast loopback off, so by default the test sends unicast to this same computer.
With --multicast the sender has to be on another network: multicast_linux.sh sets that up.
"""
import argparse
import json
import socket
import struct
import subprocess
import sys
import threading
import time

UNIVERSES = 4
parser = argparse.ArgumentParser()
parser.add_argument("binary")
parser.add_argument("source")
parser.add_argument("plugins")
parser.add_argument("ip")
parser.add_argument("--soak", default="20")
parser.add_argument("--multicast", metavar="LISTENER_IPv4")
parser.add_argument("--through", default="", help="command to run the output test through")
args = parser.parse_args()

sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 1 << 20)
sock.bind(("", 5568))
if args.multicast:
    for u in range(1, UNIVERSES + 1):
        group = socket.inet_aton(f"239.255.0.{u}")
        sock.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, group + socket.inet_aton(args.multicast))
sock.settimeout(0.5)

frames = {u: [] for u in range(1, UNIVERSES + 1)}  # (time, sequence, priority, levels)
running = True


def listen():
    while running:
        try:
            data = sock.recv(2048)
        except socket.timeout:
            continue
        t = time.perf_counter()
        if data[4:16] != b"ASC-E1.17\x00\x00\x00" or len(data) < 126:
            continue
        universe = struct.unpack(">H", data[113:115])[0]
        if universe in frames:
            frames[universe].append((t, data[111], data[108], data[126:638]))


# How well this computer keeps time at all, during the test: a virtual one can be too slow to judge the
# engine by (GitHub's Macs are), or stall for a moment.
waits = []  # (time, ms)


def pulse():
    while running:
        t = time.perf_counter()
        time.sleep(0.02)
        waits.append((t, (time.perf_counter() - t) * 1000))


threads = [threading.Thread(target=listen), threading.Thread(target=pulse)]
for thread in threads:
    thread.start()
command = [*args.through.split(), args.binary, args.source, args.plugins, args.ip, args.soak]
if not args.multicast:
    command.append("unicast")
# Steps are timed when their line arrives: the two programs' clocks differ on some systems.
marks = []
with subprocess.Popen(command, stdout=subprocess.PIPE, text=True) as run:
    for line in run.stdout:
        marks.append({**json.loads(line), "t": time.perf_counter()})
running = False
for thread in threads:
    thread.join()
if run.returncode:
    sys.exit(f"output_test failed with code {run.returncode}")
start = {m["step"]: m["t"] for m in marks}
end = {a["step"]: b["t"] for a, b in zip(marks, marks[1:])}

PARS = [1, 7, 13]
HEADS = [101, 119]


def during(step, u, skip=0.1):
    """Frames of one universe while a step ran, leaving out its first moments."""
    return [f for f in frames[u] if start[step] + skip <= f[0] < end[step] - 0.02]


def seen(step, bases, offsets, universes=range(1, UNIVERSES + 1), skip=0.1):
    """Every different set of levels received for these channels during the step."""
    out = set()
    for u in universes:
        for f in during(step, u, skip):
            for base in bases:
                out.add(tuple(f[3][base - 1 + o] for o in offsets))
    return sorted(out)


results = []


def expect(name, got, want):
    ok = got == want
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}  {name}: got {got if len(got) < 7 else str(got[:3]) + f' ... {len(got)} kinds'}, expected {want}")


def note(name, value):
    print(f"NOTE  {name}: {value}")


plain = sorted(ms for t, ms in waits)
judged = plain[len(plain) // 2] < 30
RGB = [0, 1, 2, 3]
print("== QLC+'s own scenes, our programmer on top")
fade = [f[3][0] for f in during("scene_red_fade", 1, 0)]
rising = all(a <= b for a, b in zip(fade, fade[1:]))
expect("1 s fade rises evenly to 200", [(rising, fade[-1])], [(True, 200)])
expect("programmer beats the running cue, dimmer lower too", seen("programmer_over_scene", PARS, RGB), [(40, 0, 255, 0)])
expect("programmer holds while another cue starts", seen("scene_blue_under_programmer", PARS, RGB), [(40, 0, 255, 0)])
note("released, red and blue scenes both running", seen("programmer_released", PARS, RGB))
expect("blue scene alone after red stops", seen("scene_red_stopped", PARS, RGB), [(100, 0, 0, 255)])
note("blue scene with its level at half", seen("executor_half", PARS, RGB))
expect("dark when scenes stop", seen("scenes_stopped", PARS, RGB), [(0, 0, 0, 0)])
print("== Our own latest-wins layers")
expect("red look", seen("layer_red", PARS, RGB), [(200, 255, 0, 0)])
expect("blue over red, lower dimmer wins", seen("layer_blue_over_red", PARS, RGB), [(100, 0, 0, 255)])
expect("red comes back when blue is released", seen("layer_blue_released", PARS, RGB), [(200, 255, 0, 0)])
came = [(f[0], tuple(f[3][0:4])) for f in during("layer_fade_to_blue", 1, 0) if f[3][0:4] != bytes((200, 255, 0, 0))]
fade = [v for t, v in came]
# The red goes from 255 to 0 in a second. A frame may be two frames late or early.
smooth = all(a[1] - b[1] <= 255 * (u - t + 0.04) for (t, a), (u, b) in zip(came, came[1:]))
even = all(a[0] >= b[0] and a[1] >= b[1] and a[3] <= b[3] for a, b in zip(fade, fade[1:]))
# In every frame the dimmer and the blue are as far along as the red is
along = [(255 - v[1]) / 255 for v in fade]
together = all(abs(v[0] - (200 - 100 * x)) < 4 and abs(v[3] - 255 * x) < 6 for v, x in zip(fade, along))
expect("our layer fades red to blue without a jump or a dip",
       [(even, smooth or not judged, together, fade[-1])],
       [(True, True, True, (100, 0, 0, 255))])
expect("dark when all are released", seen("layers_released", PARS, RGB), [(0, 0, 0, 0)])
print("== Palettes")
note("dimmer from the palette at 90", seen("palette_cue", PARS, [0]))
note("palette changed to 220, cue still running", seen("palette_changed", PARS, [0]))
note("after restarting the cue", seen("palette_cue_again", PARS, [0]))
print("== Moving heads")
PT = [0, 2]
expect("defaults with nothing running, universes 1-3", seen("idle", HEADS, PT, [1, 2, 3]), [(127, 127)])
expect("cue position", seen("head_cue", HEADS, PT), [(100, 60)])


def effect(step):
    values = seen(step, HEADS, PT)
    return min(v[0] for v in values), max(v[0] for v in values), min(v[1] for v in values), max(v[1] for v in values)


note("effect around (100, 60): pan min/max, tilt min/max", effect("effect_on"))
expect("programmer beats effect and cue", seen("programmer_over_effect", HEADS, PT), [(200, 30)])
note("effect again after release", effect("programmer_released_effect"))
expect("back to the cue when the effect stops", seen("effect_off", HEADS, PT), [(100, 60)])
expect("back to defaults, universes 1-3", seen("head_cue_off", HEADS, PT, [1, 2, 3]), [(127, 127)])
note("universe 4, which has no default layer", seen("head_cue_off", HEADS, PT, [4]))


def pan16(step):
    return [(f[0], f[3][100] * 256 + f[3][101]) for f in during(step, 1, 0)]


path = pan16("effect_on")[10:] + pan16("effect_faster")
steps = [(abs(b[1] - a[1]) / 256, b[0]) for a, b in zip(path, path[1:])]
change = start["effect_faster"]
usual = max(s for s, t in steps if t < change)
# On a slow computer the first frame after the change can come late
at_change = max((s for s, t in steps if change - 0.02 <= t < change + 0.1), default=next(s for s, t in steps if t >= change))
note("largest pan step per frame, usual / when the speed is doubled", (round(usual, 2), round(at_change, 2)))
print("== Changes reach the network")
for step, base, channel, value in (("programmer_over_scene", 1, 2, 255), ("programmer_released_effect", 101, 0, None)):
    t = next(f[0] for f in frames[1] if f[0] >= start[step] and
             (f[3][base - 1 + channel] == value if value is not None else f[3][base - 1] != 200))
    note(f"{step}, milliseconds", round((t - start[step]) * 1000, 1))
print("== Frame timing in the soak")
for u in frames:
    got = [f for f in frames[u] if start["soak"] <= f[0] < end["soak"]]
    gaps = sorted((b[0] - a[0]) * 1000 for a, b in zip(got, got[1:]))
    # QLC+ counts 1 to 255 and skips 0, so 255 is followed by 1
    lost = sum((b[1] - a[1] - 1) % 255 for a, b in zip(got, got[1:]))
    rate = len(got) / (end["soak"] - start["soak"])
    print(f"universe {u}: {len(got)} frames, {rate:.1f}/s, gap median {gaps[len(gaps)//2]:.1f} ms, "
          f"99.9% {gaps[int(len(gaps)*.999)]:.1f} ms, longest {gaps[-1]:.1f} ms, frames lost {lost}, priority {got[0][2]}")
note("a plain wait of 20 ms on this computer, median and longest", (round(plain[len(plain) // 2], 1), round(plain[-1], 1)))
note("longest waits, as (seconds into the test, ms)", [(round(t - marks[0]["t"], 1), round(ms)) for t, ms in sorted(waits, key=lambda w: -w[1])[:4]])
gaps = sorted((((b[0] - a[0]) * 1000, a[0]) for a, b in zip(frames[1], frames[1][1:])), reverse=True)[:4]
note("longest gaps between frames, the same way", [(round(t - marks[0]["t"], 1), round(ms)) for ms, t in gaps])
if not judged:
    note("timing is not judged", "this computer can't keep a plain wait")
print(f"{sum(results)} of {len(results)} checks passed")
sys.exit(0 if all(results) else 1)
