"""Check the exact Reticulum payload in an APK against the Android build."""
import os
from pathlib import Path
import re
import struct
import sys
import zipfile

MAIN = Path(__file__).resolve().parents[1] / "android/app/src/main"
JAVA = MAIN / "java/com/bastyon/app/plugins/radio/RnsNative.java"
LIB = "libbastyon_rns_jni.so"
ELF = {"arm64-v8a": (2, 183), "armeabi-v7a": (1, 40), "x86_64": (2, 62)}


def require(ok, reason):
    if not ok:
        raise SystemExit(f"Reticulum APK check failed: {reason}")


def check(apk, abis):
    require(abis and set(abis).issubset(ELF), "invalid ABI list")
    entries = [p for p in apk.namelist() if p.endswith("/" + LIB)]
    require(sorted(entries) == sorted(f"lib/{abi}/{LIB}" for abi in abis), entries)
    methods = re.findall(r"static\s+native\s+\w+\s+(\w+)\(", JAVA.read_text())
    require(methods, "no JNI methods found")
    for path in entries:
        abi = path.split("/")[1]
        data = apk.read(path)
        require(data == (MAIN / "jniLibs" / abi / LIB).read_bytes(), f"{abi} stale JNI")
        bits, machine = ELF[abi]
        require(data[:6] == b"\x7fELF" + bytes([bits, 1]) and len(data) >= 20 and
                struct.unpack_from("<H", data, 18)[0] == machine, f"{abi} ABI")
        for method in methods:
            symbol = f"Java_com_bastyon_app_plugins_radio_RnsNative_{method}\0".encode()
            require(symbol in data, f"{abi} missing {method}")
        print(f"Reticulum {abi}: {len(data)} bytes, {len(methods)} JNI names")


if __name__ == "__main__":
    with zipfile.ZipFile(sys.argv[1]) as package:
        check(package, os.environ.get("RNS_ANDROID_ABIS", "arm64-v8a armeabi-v7a").split())
