"""Fetches RtMidi and miniaudio, and builds the lights program with them. Works on Linux, macOS and Windows.

  python3 engine/build.py [-D<cmake option> ...]

Needs git, CMake and a C++ compiler, and on Linux pkg-config and ALSA (see docs/development.md).
"""
import pathlib
import subprocess
import sys

RTMIDI_REPO = "https://github.com/thestk/rtmidi"
RTMIDI_COMMIT = "7e31b5bfcc9350058fbaf81d62a8eb39dd29c5f7"  # 6.1.0
MINIAUDIO_REPO = "https://github.com/mackron/miniaudio"
MINIAUDIO_COMMIT = "877ea4a7c2601c7b0f2a44e83dfac42e6470fea6"  # 0.11.26

here = pathlib.Path(__file__).resolve().parent


def need(*command):
    print("+", *command, flush=True)
    if subprocess.run([str(c) for c in command]).returncode:
        sys.exit(1)


for folder, repo, commit in ((here / "rtmidi", RTMIDI_REPO, RTMIDI_COMMIT), (here / "miniaudio", MINIAUDIO_REPO, MINIAUDIO_COMMIT)):
    if not folder.exists():
        # Without the history and the files of older versions, which are most of the download.
        need("git", "clone", "--filter=blob:none", "--no-checkout", repo, folder)
    need("git", "-C", folder, "checkout", "--quiet", commit)
need("cmake", "-S", here, "-B", here / "build", "-DCMAKE_BUILD_TYPE=Release", *sys.argv[1:])
need("cmake", "--build", here / "build", "--config", "Release", "--parallel")
