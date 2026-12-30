"""How long a frame takes in the JavaScript of the app's Qt.

  pip install PySide6-Essentials==$(python3 app/test/qt/run.py --version)
  python3 trial/bench/qt.py <host.js> <folder with shows>
"""
import os
import pathlib
import sys
import time

os.environ["QV4_GC_TIMELIMIT"] = "0"  # as in engine/console/main.cpp
from PySide6.QtCore import QCoreApplication, qVersion
from PySide6.QtQml import QJSEngine

app = QCoreApplication([])
for name in ("demo", "bars20", "bars60", "bars120"):
    engine = QJSEngine()
    engine.globalObject().setProperty("globalThis", engine.globalObject())
    for script in (sys.argv[1], pathlib.Path(__file__).with_name("work.js")):
        loaded = engine.evaluate(pathlib.Path(script).read_text("utf-8"), str(script))
        if loaded.isError():
            sys.exit(loaded.toString())
    show = pathlib.Path(sys.argv[2], f"{name}.json").read_text("utf-8")
    work = engine.globalObject().property("makeWork").call([engine.toScriptValue(show), engine.toScriptValue(name != "demo")])
    if work.isError():
        sys.exit(work.toString())
    frame, command = work.property("frame"), work.property("command")
    took = []
    for i in range(500):
        if i % 25 == 0:
            command.call([engine.toScriptValue(i)])
        start = time.perf_counter()
        levels = frame.call()
        took.append((time.perf_counter() - start) * 1000)
        if not levels.isArray():
            sys.exit("the rules failed")
    took.sort()
    print(f"Qt {qVersion()} {name:8} usually {took[250]:.2f} ms, 99% {took[495]:.2f}, longest {took[-1]:.2f}", flush=True)
