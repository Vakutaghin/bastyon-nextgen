"""Offline publisher checks. Run with python3 -IB build/yadisk_test.py."""

import hashlib
from pathlib import Path
import plistlib
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import yadisk as disk

CONFIG = {"path": "disk:/Test/Barteron NextGen", "resource_id": "test", "public_url": "public"}
OLD = "Barteron_2.0.9_aarch64.dmg"
NEW = "macOS Apple Silicon - Barteron NextGen 2.0.10.dmg"
DATA = b"test build"
SHA = hashlib.sha256(DATA).hexdigest()


class Publisher(unittest.TestCase):
    def setUp(self):
        output = patch("builtins.print")
        output.start()
        self.addCleanup(output.stop)
        self.files = {OLD: {"md5": "f" * 32}}
        self.inventory = self.mock("inventory", side_effect=lambda *_: self.files.copy())
        self.match = self.mock("public_match", return_value=True)
        self.upload = self.mock("upload", side_effect=self.replace)
        self.delete = self.mock("api", side_effect=self.trash)
        self.mock("time")

    def mock(self, name, **kwargs):
        context = patch.object(disk, name, **kwargs)
        self.addCleanup(context.stop)
        return context.start()

    def replace(self, token, path, data):
        self.assertEqual(path, CONFIG["path"] + "/" + NEW)
        self.files[NEW] = {"sha256": hashlib.sha256(data).hexdigest()}

    def trash(self, endpoint, token, **params):
        self.assertEqual(params, dict(method="DELETE", permanently="false",
                                      path=CONFIG["path"] + "/" + OLD, md5="f" * 32))
        del self.files[OLD]

    def publish(self):
        disk.publish(CONFIG, "test", "2.0.10", "aarch64.dmg", DATA)

    def test_verified_only_same_arch_and_repeat(self):
        keep = ["Barteron_2.0.8_x64.dmg", "Barteron_2.0.0_aarch64.dmg.bak", "notes.txt"]
        self.files.update({name: {} for name in keep})
        self.publish()
        self.publish()
        self.assertEqual(set(self.files), {NEW, *keep})
        self.upload.assert_called_once()
        self.match.assert_called_with(CONFIG, NEW, SHA)
        self.delete.assert_called_once()

    def test_all_installer_names(self):
        for kind in disk.BUNDLES:
            path, suffix = disk.installer(kind, "2.0.10")
            self.assertEqual(path.name, "Barteron NextGen_2.0.10_" + suffix)

    def test_disk_names(self):
        for suffix, expected in {
            "android.apk": "Android - Barteron NextGen 2.0.10.apk",
            "amd64.AppImage": "Linux AppImage x64 - Barteron NextGen 2.0.10.AppImage",
            "amd64.deb": "Linux DEB x64 - Barteron NextGen 2.0.10.deb",
            "aarch64.dmg": NEW,
            "x64.dmg": "macOS Intel - Barteron NextGen 2.0.10.dmg",
            "x64-setup.exe": "Windows x64 - Barteron NextGen 2.0.10.exe",
        }.items():
            self.assertEqual(disk.disk_name("2.0.10", suffix), expected)

    def test_mac_targets(self):
        for kind, target, suffix in [
            ("dmg-intel", "x86_64-apple-darwin", "x64.dmg"),
            ("dmg-arm64", "aarch64-apple-darwin", "aarch64.dmg"),
        ]:
            path, actual = disk.installer(kind, "2.0.10")
            self.assertEqual(actual, suffix)
            self.assertEqual(path, disk.ROOT / "src-tauri/target" / target / "release/bundle/dmg"
                             / f"Barteron NextGen_2.0.10_{suffix}")

    def test_mac_payload_checks_and_unmount(self):
        info = dict(CFBundleIdentifier="club.barteron.desktop", CFBundleDisplayName=disk.PRODUCT,
                    CFBundleExecutable="barteron", CFBundleShortVersionString="2.0.10")
        for kind, arch in [("dmg-intel", "x86_64"), ("dmg-arm64", "arm64")]:
            path, _ = disk.installer(kind, "2.0.10")
            with patch.object(disk.subprocess, "run") as run, patch.object(
                    disk.subprocess, "check_output", return_value=arch + "\n") as lipo, patch.object(
                    Path, "read_bytes", return_value=plistlib.dumps(info)) as metadata:
                disk.verify(path, kind, DATA)
                self.assertEqual(run.call_args_list[-2].args[0][0], "/usr/bin/codesign")
                self.assertEqual(run.call_args.args[0][1], "detach")
                lipo.return_value = "arm64" if arch == "x86_64" else "x86_64"
                with self.assertRaisesRegex(disk.Error, arch):
                    disk.verify(path, kind, DATA)
                self.assertEqual(run.call_args.args[0][1], "detach")
                metadata.return_value = plistlib.dumps(dict(info, CFBundleShortVersionString="2.0.9"))
                with self.assertRaisesRegex(disk.Error, "version"):
                    disk.verify(path, kind, DATA)
                self.assertEqual(run.call_args.args[0][1], "detach")

    def test_separate_histories(self):
        for kind in disk.BUNDLES:
            path, suffix = disk.installer(kind, "2.0.9")
            files = {disk.installer(other, "2.0.9")[0].name: {"md5": "a" * 32}
                     for other in disk.BUNDLES}
            files["Barteron_2.0.9_" + suffix + ".bak"] = {}
            for other in disk.DISK_LABELS:
                files[disk.disk_name("2.0.9", other)] = {"md5": "b" * 32}
            name = disk.disk_name("2.0.9", suffix)
            files[name + ".bak"] = {}
            self.assertEqual(disk.previous(files, "2.0.10", suffix),
                             {path.name: "a" * 32, name: "b" * 32})
            self.assertEqual(disk.previous(files, "2.0.9", suffix), {})
            with self.assertRaisesRegex(disk.Error, "Newer"):
                disk.previous({name: {}}, "2.0.8", suffix)

    def test_android_release_only(self):
        apk, suffix = disk.installer("apk", "2.0.9")
        self.assertEqual(suffix, "android.apk")
        self.assertEqual(apk.name, "Barteron NextGen_2.0.9_android.apk")
        signed = "Signer #1 certificate SHA-256 digest: " + disk.ANDROID_CERT
        info = "package: name='club.barteron.app' versionCode='2000009' versionName='2.0.9'"
        info += "\napplication-label:'Barteron NextGen'"
        with patch.object(disk.subprocess, "check_output", side_effect=[signed, info]):
            disk.verify_apk(apk)
        for bad in (info.replace(" NextGen", ""), info + "\napplication-debuggable", info.replace("2.0.9", "2.0.8"),
                    info.replace("club.barteron.app", "example.invalid")):
            with patch.object(disk.subprocess, "check_output", side_effect=[signed, bad]):
                with self.assertRaisesRegex(disk.Error, "package"):
                    disk.verify_apk(apk)
        with patch.object(disk.subprocess, "check_output", return_value=signed + "0"):
            with self.assertRaisesRegex(disk.Error, "certificate"):
                disk.verify_apk(apk)

    def test_invalid_linux_installer(self):
        for kind in ("deb", "appimage"):
            with self.assertRaises(disk.Error):
                disk.verify(Path("test"), kind, b"invalid")

    def test_restricted_appimage_launcher(self):
        header = b"\x7fELF\x02\x01\x01\x00AI\x02" + bytes(7) + b"\x3e\0hsqs"
        listing = "Mode = -rwxr-xr-x\n" * 2 + "Mode = -rwxrwx---\n"
        with patch.object(disk.subprocess, "run"), patch.object(
                disk.subprocess, "check_output", return_value=listing):
            with self.assertRaisesRegex(disk.Error, "launcher"):
                disk.verify(Path("test"), "appimage", header)

    def test_downgrade(self):
        self.files["Barteron_2.0.11_aarch64.dmg"] = {}
        with self.assertRaisesRegex(disk.Error, "Newer"):
            self.publish()
        self.upload.assert_not_called()
        self.delete.assert_not_called()

    def test_failed_upload(self):
        self.upload.side_effect = disk.Error("failed")
        with self.assertRaisesRegex(disk.Error, "failed"):
            self.publish()
        self.delete.assert_not_called()

    def test_wrong_public_hash(self):
        self.match.return_value = False
        with self.assertRaisesRegex(disk.Error, "SHA-256"):
            self.publish()
        self.delete.assert_not_called()

    def test_changed_previous(self):
        self.inventory.side_effect = [
            self.files.copy(), {OLD: {"md5": "0" * 32}, NEW: {"sha256": SHA}},
        ]
        with self.assertRaisesRegex(disk.Error, "Previous"):
            self.publish()
        self.delete.assert_not_called()

    def test_changed_replacement(self):
        self.inventory.side_effect = [self.files.copy(), {NEW: {"sha256": "changed"}}]
        with self.assertRaisesRegex(disk.Error, "Replacement"):
            self.publish()
        self.delete.assert_not_called()


class Destination(unittest.TestCase):
    def test_retry_public_read_without_authorization(self):
        reply = {"type": "file", "sha256": SHA}
        with patch.object(disk, "request", side_effect=[TimeoutError(), reply]) as read:
            with patch.object(disk, "time"):
                self.assertTrue(disk.public_match(CONFIG, NEW, SHA))
            self.assertEqual(read.call_count, 2)
            self.assertFalse(read.call_args.args[0].has_header("Authorization"))

    def test_no_blind_delete_retry(self):
        with patch.object(disk, "request", side_effect=TimeoutError()) as write:
            with self.assertRaises(TimeoutError):
                disk.api("resources", "test", method="DELETE", path=OLD)
            write.assert_called_once()

    def test_wrong_folder(self):
        with patch.object(disk, "api", return_value={**CONFIG, "type": "dir", "resource_id": "other"}):
            with self.assertRaisesRegex(disk.Error, "folder"):
                disk.inventory(CONFIG, "test")

    def test_wrong_upload_host(self):
        with patch.object(disk, "api", return_value={"method": "PUT", "href": "https://yandex.net.example.org"}):
            with self.assertRaisesRegex(disk.Error, "endpoint"):
                disk.upload("test", "file", DATA)


if __name__ == "__main__":
    unittest.main()
