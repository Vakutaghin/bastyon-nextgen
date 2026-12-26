"""Generate a local overview and compare identical PNGs. Python 3.12, pmtiles 3.8.2, Pillow 13.0."""
import base64
import hashlib
import io
import math
import re
import sqlite3
import tempfile
from pathlib import Path

from PIL import Image
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer

ROOT = Path(__file__).resolve().parents[1]
source = (ROOT / "src/services/network-map/data/world-dots.ts").read_text()
land = base64.b64decode(re.search(r"LAND_BITS\s*=\s*'([^']+)'", source)[1])


def tile(z, x, y):
    side = 256 << z
    img = Image.new("1", (256, 256))
    for j in range(256):
        lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y * 256 + j + .5) / side))))
        row = int((90 - lat) / 2)
        for i in range(256):
            index = row * 180 + int(180 * (x * 256 + i + .5) / side)
            img.putpixel((i, j), (land[index // 8] >> (index % 8)) & 1)
    buf = io.BytesIO()
    img = img.convert("L").point(lambda p: int(p > 0), "P")
    img.putpalette([218, 236, 250, 154, 198, 173])
    img.save(buf, format="PNG", bits=1, optimize=True)
    return buf.getvalue()


metadata = {"name": "Natural Earth 2°", "attribution": "Natural Earth (public domain)",
            "format": "png", "minzoom": "0", "maxzoom": "2"}
archive = io.BytesIO()
pm = Writer(archive)
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "world.mbtiles"
    db = sqlite3.connect(path)
    db.executescript("""
      CREATE TABLE metadata (name text, value text);
      CREATE TABLE tiles (zoom_level integer, tile_column integer, tile_row integer, tile_data blob);
      CREATE UNIQUE INDEX tile_index ON tiles (zoom_level,tile_column,tile_row);
    """)
    db.executemany("INSERT INTO metadata VALUES (?,?)", metadata.items())
    tiles = {}
    for z in range(3):
        for y in range(1 << z):
            for x in range(1 << z):
                data = tile(z, x, y)
                db.execute("INSERT INTO tiles VALUES (?,?,?,?)", (z, x, (1 << z)-1-y, data))
                tiles[zxy_to_tileid(z, x, y)] = data
    db.commit()
    db.close()
    print("MBTiles", path.stat().st_size)
    for key in sorted(tiles):
        pm.write_tile(key, tiles[key])
    pm.finalize({"tile_type": TileType.PNG, "tile_compression": Compression.NONE,
                 "min_lat_e7": -850511287, "max_lat_e7": 850511287}, metadata)
data = archive.getvalue()
digest = hashlib.sha256(data).hexdigest()
print("PMTiles", len(data), digest)
target = ROOT / "src/mesh/map"
(target / "world.pmtiles").write_bytes(data)
(target / "world.sha256").write_text(digest + "\n")
