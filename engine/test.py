"""Fetches QLC+, RtMidi and miniaudio, builds its engine with our tests, and runs them. Works on Linux, macOS and Windows.

  python3 engine/test.py [--soak SECONDS] [--build-only] [-D<cmake option> ...]

Needs git, CMake, Ninja, pkg-config, a C++ compiler and Qt 6 with Multimedia (see README.md).
"""
import argparse
import os
import pathlib
import socket
import subprocess
import sys

QLC_REPO = "https://github.com/mcallegari/qlcplus"
QLC_COMMIT = "20e54a5145d404cf7f98718255ba75ab2b681367"
RTMIDI_REPO = "https://github.com/thestk/rtmidi"
MINIAUDIO_REPO = "https://github.com/mackron/miniaudio"
MINIAUDIO_COMMIT = "877ea4a7c2601c7b0f2a44e83dfac42e6470fea6"  # 0.11.26
RTMIDI_COMMIT = "7e31b5bfcc9350058fbaf81d62a8eb39dd29c5f7"  # 6.1.0

here = pathlib.Path(__file__).resolve().parent
qlc, rtmidi, miniaudio, build = here / "qlcplus", here / "rtmidi", here / "miniaudio", here / "build"


def run(*command, **options):
    print("+", *command, flush=True)
    return subprocess.run([str(c) for c in command], **options).returncode


def need(*command, **options):
    if run(*command, **options):
        sys.exit(1)


def own_address():
    """This computer's address on its network. Connecting a UDP socket sends nothing."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(("192.0.2.1", 9))
        return s.getsockname()[0]


parser = argparse.ArgumentParser()
parser.add_argument("--soak", default="20", help="seconds to measure the frame rate")
parser.add_argument("--build-only", action="store_true")
args, cmake_options = parser.parse_known_args()

for folder, repo, commit in ((qlc, QLC_REPO, QLC_COMMIT), (rtmidi, RTMIDI_REPO, RTMIDI_COMMIT), (miniaudio, MINIAUDIO_REPO, MINIAUDIO_COMMIT)):
    if not folder.exists():
        # Without the history and the files of older versions, which are most of the download.
        need("git", "clone", "--filter=blob:none", "--no-checkout", repo, folder)
    need("git", "-C", folder, "checkout", "--quiet", commit)
need("cmake", "-S", here, "-B", build, "-G", "Ninja", "-DCMAKE_BUILD_TYPE=Release", *cmake_options)
need("cmake", "--build", build)
if args.build_only:
    sys.exit()

env = dict(os.environ)
exe = ".exe" if os.name == "nt" else ""
if os.name == "nt":  # no rpath on Windows: the engine's DLL is found through PATH
    env["PATH"] = os.pathsep.join([str(build / "qlc" / "engine" / "src"), env["PATH"]])
failed = run(build / f"fader_test{exe}", qlc, build / "fakefader", env=env)
failed += run(sys.executable, here / "output-test" / "check.py", build / f"output_test{exe}", qlc,
              build / "plugins", own_address(), "--soak", args.soak, env=env)
sys.exit(1 if failed else 0)
