"""Runs the tests of the rules in the JavaScript of the Qt version that the app has, because Node's is newer and forgives more.

  pip install PySide6-Essentials==$(python3 app/test/qt/run.py --version)
  python3 app/test/qt/run.py

Needs Node, and `npm ci` in app/.
"""
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
WANTED = re.search(r'QT_VERSION: "([\d.]+)"', (HERE.parents[2] / ".github/workflows/engine.yml").read_text(encoding="utf-8"))[1]
if "--version" in sys.argv:
    print(WANTED)
    sys.exit()

os.environ["QV4_GC_TIMELIMIT"] = "0"  # as in engine/console/main.cpp
from PySide6.QtCore import QCoreApplication, qVersion
from PySide6.QtQml import QJSEngine

if qVersion() != WANTED:
    sys.exit(f"The app has Qt {WANTED}, and this is {qVersion()}")

with tempfile.TemporaryDirectory() as folder:
    subprocess.run(["node", str(HERE / "build.mjs"), folder], check=True)
    script = pathlib.Path(folder, "tests.js").read_text(encoding="utf-8")
    skip = json.loads(pathlib.Path(folder, "skip.json").read_text(encoding="utf-8"))

app = QCoreApplication([])
engine = QJSEngine()
engine.installExtensions(QJSEngine.Extension.ConsoleExtension)
engine.globalObject().setProperty("globalThis", engine.globalObject())
loaded = engine.evaluate(script, "tests.js")
if loaded.isError():
    sys.exit(f"tests.js:{loaded.property('lineNumber').toInt()}: {loaded.toString()}")

names = engine.globalObject().property("testNames").call([]).toVariant()
gone = [name for name in skip if name not in names]
if gone or len(names) < 200:
    sys.exit(f"{len(names)} tests, and these are left out but not there: {gone}")
run = engine.globalObject().property("runTest")
wrong = 0
for number, name in enumerate(names):
    if name in skip:
        continue
    problem = run.call([number]).toString()
    if problem:
        wrong += 1
        print(f"FAIL  {name}\n      {problem}")
print(f"{len(names) - len(skip) - wrong} passed, {wrong} failed and {len(skip)} left out, in Qt {qVersion()}")
sys.exit(1 if wrong else 0)
