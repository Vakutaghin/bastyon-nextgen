"""Compare the Rust test vectors with a trusted Sideband checkout and RNS 1.5.4."""
import ast
from pathlib import Path
import re
import struct
import sys
from types import SimpleNamespace
from RNS.vendor import umsgpack

# Exercise only the three codecs without initializing any sensors or GPS.
source = ast.parse(Path(sys.argv[1]).read_text())
methods = {"Location": {"pack", "unpack"}, "Telemeter": {"packed"}}
functions = [fn for cls in source.body if isinstance(cls, ast.ClassDef) and cls.name in methods
             for fn in cls.body if isinstance(fn, ast.FunctionDef) and fn.name in methods[cls.name]]
scope = {"time": SimpleNamespace(time=lambda: now), "Sensor": SimpleNamespace(SID_TIME=1),
         "struct": struct, "umsgpack": umsgpack}
exec(compile(ast.Module(body=functions, type_ignores=[]), "sense.py", "exec"), scope)
rust = (Path(__file__).resolve().parents[1] /
        "src-tauri/crates/bastyon-rns/src/node/telemetry.rs").read_text()
for index, lon in enumerate([-1.25, 0.0]):
    now = 1700000000 + index
    sample = dict(latitude=0., longitude=lon, altitude=0., speed=0., bearing=0.,
                  accuracy=12.34, last_update=now)
    sensor = SimpleNamespace(data=sample, active=True, sid=2)
    sensor.pack = lambda: scope["pack"](sensor)
    binary = scope["packed"](SimpleNamespace(sensors={"location": sensor}))
    assert scope["unpack"](sensor, umsgpack.unpackb(binary)[2]) == sample
    vector = re.search(r'const ' + "AB"[index] + r': &str = "([0-9a-f]+)"', rust)[1]
    assert binary.hex() == vector
print("Sideband Location and Telemeter match both Rust fixtures")
