"""Compare both directions with the pinned Sideband audioproc.py, no audio device."""
from hashlib import sha256
from pathlib import Path
import os
import runpy
import subprocess
import sys
import tempfile

import numpy as np

source = Path(sys.argv[1])
if sha256(source.read_bytes()).hexdigest() != "06d7448896e32e947801fcfd78f996de76268e2292fcb576128edad91e470de9":
    raise ValueError("Check the version of Sideband sbapp/sideband/audioproc.py")
peer = runpy.run_path(str(source))
samples = np.rint(10000 * np.sin(np.arange(16000)*2*np.pi*220/8000)).astype(np.int16)
with tempfile.TemporaryDirectory(prefix="codec2-") as folder:
    for mode, rate in peer["codec2_modes"].items():
        data = peer["encode_codec2"](samples, mode)
        Path(folder, f"{rate}.c2").write_bytes(data)
    subprocess.run(["pnpm", "--filter", "bst", "exec", "vitest", "run",
                    "src/mesh/codec2/library.test.ts"], cwd=Path(__file__).resolve().parents[3],
                   env={**os.environ, "MESH_CODEC2_LAB": folder}, check=True, timeout=90)
    for mode, rate in peer["codec2_modes"].items():
        data = Path(folder, f"{rate}.reply").read_bytes()
        pcm = np.frombuffer(peer["decode_codec2"](data, mode), dtype=np.int16)
        if len(pcm) != len(samples) or np.max(pcm) < 500:
            raise ValueError(rate)
        print(rate, len(data), len(pcm)/8000)
    opus = subprocess.check_output(["ffmpeg", "-loglevel", "error", "-f", "s16le", "-ar", "8000",
                                    "-ac", "1", "-i", "-", "-c:a", "libopus", "-b:a", "16k",
                                    "-vbr", "off", "-f", "ogg", "-"], input=samples.tobytes())
    pcm = subprocess.check_output(["ffmpeg", "-loglevel", "error", "-i", "-", "-af", "asetpts=N/SR/TB", "-ar", "48000",
                                   "-ac", "1", "-f", "s16le", "-"], input=opus)
    if len(pcm) != 96000 * 2:
        raise ValueError("Ogg Opus duration")
    print("Ogg Opus", len(opus), len(pcm)/96000)
