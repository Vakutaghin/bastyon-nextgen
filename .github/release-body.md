<details open>
<summary><b>🇷🇺 Русский</b></summary>

### Какой файл скачать

| Система | Файл |
| --- | --- |
| macOS на Apple Silicon (M1 и новее) | `macOS-Bastyon-NextGen-__VERSION__-Apple-Silicon.dmg` |
| macOS 10.15 и новее на Intel | `macOS-Bastyon-NextGen-__VERSION__-Intel.dmg` |
| Windows 10 и 11, x64 | `Windows-Bastyon-NextGen-__VERSION__-x64-setup.exe` |
| Если не запускается WebView2 в Windows 10 или 11 | `Windows-Bastyon-NextGen-Compatible-x64-setup.exe` |
| Linux x86_64 с glibc 2.35 и новее | `Linux-Bastyon-NextGen-__VERSION__-x86_64.AppImage` |
| Ubuntu 22.04+, Debian 12+ и совместимые, x86_64 | `Linux-Bastyon-NextGen-__VERSION__-x86_64.deb` |
| Android 7 и новее | `Android-Bastyon-NextGen-__VERSION__.apk` |
| Android TV, Google TV и Android-приставки | `Bastyon-TV-__VERSION__.apk` |

Файлы с `_` в начале имени и оба манифеста `latest.json` и `latest-compatible.json` служебные: их скачивает само приложение (обновления, модуль mesh-сетей). Вручную их качать не нужно.

Не знаете, какой процессор у вашего Mac: меню Apple → «Об этом Mac». Строка вида «Apple M1/M2/M3/M4» означает Apple Silicon, «Intel Core» — Intel.

__CHANGELOG_RU__

<details>
<summary><b>Как установить</b></summary>

<details>
<summary>macOS</summary>

Откройте .dmg и перетащите приложение в «Программы». Приложение не нотаризовано в Apple, поэтому первый запуск macOS заблокирует. Откройте «Системные настройки» → «Конфиденциальность и безопасность», прокрутите до сообщения «Файл „Bastyon NextGen“ заблокирован для защиты Вашего Mac», нажмите «Все равно открыть» и подтвердите паролем. Кнопка видна около часа после попытки запуска. На macOS 14 и старше вместо этого можно нажать на приложение правой кнопкой и выбрать «Открыть». Если macOS пишет, что приложение повреждено, выполните в Терминале:

```
xattr -dr com.apple.quarantine "/Applications/Bastyon NextGen.app"
```

</details>

<details>
<summary>Windows</summary>

Запустите -setup.exe. SmartScreen предупредит о неизвестном издателе: «Подробнее» → «Выполнить в любом случае». Права администратора не нужны: приложение ставится для вашей учётной записи. Версию, поставленную раньше из .msi, установщик удалит сам — Windows один раз спросит разрешение.

</details>

<details>
<summary>Linux</summary>

AppImage сделайте исполняемым и запустите:

```
chmod +x Linux-Bastyon-NextGen-__VERSION__-x86_64.AppImage
./Linux-Bastyon-NextGen-__VERSION__-x86_64.AppImage
```

Пакет .deb ставится так:

```
sudo apt install ./Linux-Bastyon-NextGen-__VERSION__-x86_64.deb
```

На Debian, Ubuntu и Linux Mint лучше .deb: WebKit и кодеки в нём системные, и видео может декодировать видеокарта, а не процессор.

</details>

<details>
<summary>Bastyon TV</summary>

Скачайте `Bastyon-TV-__VERSION__.apk` на телевизор или перенесите файл с компьютера. Откройте APK через файловый менеджер и разрешите ему установку, если появится запрос. Управляйте стрелками, кнопками OK и "Назад". Для работы нужен актуальный Android System WebView. Обновления TV пока устанавливаются вручную. Для Samsung Tizen и LG webOS этот APK не подходит.

</details>

<details>
<summary>Android</summary>

Понадобится разрешить установку из этого источника. Новая версия ставится поверх старой. Исключение — если на телефоне версия 0.7.1 или более ранняя: она подписана временным ключом, и поверх неё телефон новую не поставит. Тогда проверьте, что фраза восстановления записана, удалите старую версию (ключи аккаунтов удалятся вместе с ней) и поставьте новую.

</details>

</details>

<details>
<summary><b>Об обновлениях</b></summary>

Начиная с версии 0.3.0 приложение само раз в сутки проверяет релизы здесь и сообщает о новой версии. С версии 0.9.4 приложение для компьютера ставит её само: кнопка «Обновить» скачивает новую версию, проверяет подпись и перезапускает приложение. Пакет .deb так не обновляется — скачайте новый здесь. На Android «Обновить» тоже скачивает новую версию сама, сверяет контрольную сумму и подпись и передаёт установщику Android — подтвердите установку; в версиях, где этой кнопки на телефоне ещё нет, следующую поставьте вручную. Новая версия ставится поверх старой и на десктопе, и на Android — кроме перехода с Android-версии 0.7.1 и более ранних, см. «Как установить» → Android.

</details>

</details>

<details>
<summary><b>🇬🇧 English</b></summary>

### Which file to download

| System | File |
| --- | --- |
| macOS on Apple Silicon (M1 and newer) | `macOS-Bastyon-NextGen-__VERSION__-Apple-Silicon.dmg` |
| macOS 10.15 or newer on Intel | `macOS-Bastyon-NextGen-__VERSION__-Intel.dmg` |
| Windows 10 and 11, x64 | `Windows-Bastyon-NextGen-__VERSION__-x64-setup.exe` |
| If WebView2 fails on Windows 10 or 11 | `Windows-Bastyon-NextGen-Compatible-x64-setup.exe` |
| Linux x86_64 with glibc 2.35 or later | `Linux-Bastyon-NextGen-__VERSION__-x86_64.AppImage` |
| Ubuntu 22.04+, Debian 12+ and compatible distributions, x86_64 | `Linux-Bastyon-NextGen-__VERSION__-x86_64.deb` |
| Android 7 and newer | `Android-Bastyon-NextGen-__VERSION__.apk` |
| Android TV, Google TV and Android TV boxes | `Bastyon-TV-__VERSION__.apk` |

Files whose names start with `_`, and the manifests `latest.json` and `latest-compatible.json`, are for the app itself (updates, the mesh module). You do not need to download them.

Not sure which processor your Mac has: Apple menu → "About This Mac". A line like "Apple M1/M2/M3/M4" means Apple Silicon, "Intel Core" means Intel.

__CHANGELOG_EN__

<details>
<summary><b>How to install</b></summary>

<details>
<summary>macOS</summary>

Open the .dmg and drag the app into Applications. The app is not notarized by Apple, so macOS blocks the first launch. Open System Settings → Privacy & Security, scroll down to "“Bastyon NextGen” was blocked to protect your Mac", click "Open Anyway" and confirm with your password. The button stays there for about an hour after the launch attempt. On macOS 14 and earlier you can instead right-click the app and choose "Open". If macOS says the app is damaged, run in Terminal:

```
xattr -dr com.apple.quarantine "/Applications/Bastyon NextGen.app"
```

</details>

<details>
<summary>Windows</summary>

Run the -setup.exe. SmartScreen will warn about an unknown publisher: "More info" → "Run anyway". No administrator rights are needed: the app is installed for your user account. A version installed earlier from the .msi is removed by the installer itself — Windows asks for permission once.

</details>

<details>
<summary>Linux</summary>

Make the AppImage executable and run it:

```
chmod +x Linux-Bastyon-NextGen-__VERSION__-x86_64.AppImage
./Linux-Bastyon-NextGen-__VERSION__-x86_64.AppImage
```

The .deb package installs like this:

```
sudo apt install ./Linux-Bastyon-NextGen-__VERSION__-x86_64.deb
```

On Debian, Ubuntu and Linux Mint the .deb is better: it uses the system WebKit and codecs, and the graphics card can decode video instead of the processor.

</details>

<details>
<summary>Bastyon TV</summary>

Download `Bastyon-TV-__VERSION__.apk` on the TV or transfer it from a computer. Open it with a file manager and allow installation from that source if prompted. Use the arrows, OK and Back on the remote. Keep Android System WebView up to date. Install TV updates manually for now. This APK does not run on Samsung Tizen or LG webOS.

</details>

<details>
<summary>Android</summary>

You will need to allow installation from this source. A new version installs over the old one. The exception is a phone with 0.7.1 or an earlier version: it was signed with a temporary key, and the phone will not install the new one over it. Then make sure your recovery phrase is written down, remove the old version (the account keys are removed with it) and install the new one.

</details>

</details>

<details>
<summary><b>About updates</b></summary>

Starting with 0.3.0 the app checks the releases here once a day and tells you about a newer version. Since 0.9.4 the desktop app installs it itself: the “Update” button downloads the new version, checks its signature and restarts the app. The .deb package is not updated this way — download the new one here. On Android “Update” also downloads the new version itself, checks its checksum and signature and hands it to the Android installer — confirm the installation; in versions where the phone does not have this button yet, install the next one by hand. A new version installs over the old one both on desktop and on Android — except when moving from Android version 0.7.1 or earlier, see “How to install” → Android.

</details>

</details>
