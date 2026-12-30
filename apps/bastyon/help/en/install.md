---
keywords: [install, download, macOS, Windows, Linux, Android, APK, iPhone]
---

# Installing the app

Where to download Bastyon NextGen for your computer and phone, and how to install it on macOS, Windows, Linux and Android.

## Which file to download

All versions are on the [releases page](https://github.com/Vakutaghin/bastyon-nextgen/releases) on GitHub. Open the latest release and pick the file for your system under Assets:

| System | File |
|---|---|
| macOS on Apple Silicon (M1 and newer) | `macOS-Bastyon-NextGen-…-Apple-Silicon.dmg` |
| macOS 10.15 or newer on Intel | `macOS-Bastyon-NextGen-…-Intel.dmg` |
| Windows 10 and 11, x64 | `Windows-Bastyon-NextGen-…-x64-setup.exe` |
| If WebView2 fails on Windows 10 or 11 | `Windows-Bastyon-NextGen-Compatible-x64-setup.exe` |
| Linux x86_64 with glibc 2.35 or later | `Linux-Bastyon-NextGen-…-x86_64.AppImage` |
| Ubuntu 22.04+, Debian 12+ and compatible distributions, x86_64 | `Linux-Bastyon-NextGen-…-x86_64.deb` |
| Android 7 and newer | `Android-Bastyon-NextGen-….apk` |

Files whose names start with `_`, and the manifests `latest.json` and `latest-compatible.json`, are for the app itself (updates, the mesh module). You do not need to download them.

You can see which processor your Mac has in Apple menu → "About This Mac": a line like "Apple M1" (M2, M3, M4) means Apple Silicon, "Intel Core" means Intel.

## macOS

1. Open the .dmg file and drag Bastyon NextGen into the Applications folder.
2. Launch the app. The first time, macOS blocks it: the app is not notarized by Apple.
3. Open System Settings → Privacy & Security, scroll down to the message about Bastyon NextGen and click "Open Anyway". The button stays there for about an hour after the launch attempt. On macOS 14 and earlier you can instead right-click the app and choose "Open".

If macOS says the app is damaged, run this in Terminal:

```
xattr -dr com.apple.quarantine "/Applications/Bastyon NextGen.app"
```

Later macOS will ask for access to the microphone and camera — it is needed for voice messages, [voice input](voice-input.md) and signing in with a QR code. Everything else works without it.

The app's interface runs on the Safari engine, so macOS 10.15 needs Safari 15 or newer. If you see "The app could not start" instead of the app, update Safari: System Preferences → Software Update. The latest version for macOS 10.15 is Safari 15.6.

If a version from 0.9.0 to 0.9.4 quits right after launch on an Apple Silicon Mac, install a newer one: those versions looked for a Homebrew library that most Macs do not have.

## Windows

If the window stays blank, update Microsoft Edge WebView2 or install **Bastyon NextGen Compatible** for Windows x64. It has the same interface and features and includes its own browser engine. Choose the Compatible installer from the same release or click the download button on the startup error screen. Install it over the regular edition under the same Windows account. Keep the application data. Both editions share the same profile and replace each other. Compatible receives separate updates including the engine.

For graphics driver issues try starting the app with `--disable-gpu`. If Windows cannot launch the application at all, open the releases page manually. The bundled engine still requires a supported Windows version and CPU.

Run the -setup.exe file. SmartScreen may warn about an unknown publisher: click "More info" → "Run anyway". No administrator rights are needed: the app is installed for your user account, so it also updates without questions from Windows. Do not run the installer “as administrator”, and keep the suggested folder: Program Files cannot be written to without administrator rights, and every update would ask for them. If you pick such a folder, the installer offers your account’s folder instead.

Earlier versions were installed from an .msi file, for the whole computer. The installer removes such a version itself and installs the new one for your user account; Windows asks once whether to allow it — answer "Yes". Accounts and settings are kept.

If Windows says MSVCP140.dll was not found, install a version newer than 0.9.4. Before it, the app needed the Microsoft Visual C++ Redistributable package, which a clean Windows does not have.

The standard app may fail on Windows 8.1. Microsoft no longer updates WebView2 for this system. The Compatible installer requires 64-bit Windows 10 or later. Neither edition runs on Windows 7.

## Linux

The AppImage requires glibc 2.35 or later and libstdc++ with GLIBCXX_3.4.30. Run `getconf GNU_LIBC_VERSION` to check glibc. The .deb requires glibc 2.34 or later and WebKitGTK 4.1. On Ubuntu 20.04 and Debian 11, upgrade the distribution before using either package. Replacing glibc manually can break the entire system.

Make the AppImage executable and run it.

```
chmod +x Linux-Bastyon-NextGen-*-x86_64.AppImage
./Linux-Bastyon-NextGen-*-x86_64.AppImage
```

The .deb package for Debian, Ubuntu and Linux Mint installs like this:

```
sudo apt install ./Linux-Bastyon-NextGen-*-x86_64.deb
```

On Debian, Ubuntu and Linux Mint the .deb is the better choice: it uses the system WebKit and codecs, which are newer, and where the system supports it, the graphics card decodes video instead of the processor. On a low-end laptop this makes a difference. The package installs the H.264 decoder that videos need (`gstreamer1.0-libav`) itself: a standard Ubuntu installation does not have it, and without it videos do not play. The app does not update the .deb package itself: install a new version the same way.

The system tray icon needs the `libayatana-appindicator3-1` library: the .deb package suggests it by itself, and for the AppImage install it from your distribution's repository. Without it the app works, just without the icon.

## Android

1. Download the .apk file to your phone and open it.
2. Allow installing from this source — the phone offers the right setting itself.

If you see "The app could not start" instead of the app, update "Android System WebView" and Chrome in Google Play: the app runs on their engine.

> [!WARNING]
> If the phone has version 0.7.1 or earlier, a new one cannot be installed over it: the old one has to be removed first. Removing it also deletes the account keys from the phone. Before that, make sure your recovery phrase is written down — see [Updates](updates.md).

## Without installing

Bastyon NextGen has no browser version at a public address yet, and there is no iPhone app. In any browser, including on an iPhone, you can use the previous Bastyon app at bastyon.com — with the same account.

## See also

- [Updates](updates.md)
- [Signing up](create-account.md)
- [The desktop app](desktop-app.md)
- [The phone app](mobile-app.md)
