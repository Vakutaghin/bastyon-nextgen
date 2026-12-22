# Barteron NextGen

В репозитории `bastyon-nextgen` оболочки находятся в `apps/barteron`, общие экраны, стили и логика в [packages/barteron](../../packages/barteron/README.md). [План интеграции](../../BARTERON_MIGRATION.md) ведется в корне. Для веб-совместимости используется iframe, для отдельной установки доступны Tauri и Capacitor.

Используйте Node 22 и pnpm 10.34.9. В корне выполните `pnpm install --frozen-lockfile`, затем `cd apps/barteron`. Команды ниже запускаются из каталога приложения.

## Команды

```sh
pnpm dev          # http://localhost:5180, в обычном браузере — на заглушке SDK
pnpm dev:https    # https://localhost:5180 — для открытия внутри Bastyon
pnpm check        # типы, линтер, форматирование, unit-тесты
pnpm test:e2e     # Playwright: заглушка SDK и настоящий sdk.js в поддельном хосте
pnpm test:coverage  # unit-тесты с покрытием, отчёт в coverage/index.html
pnpm build        # сборка в dist/ для barteron.club (SDK с bastyon.com)
BARTERON_STAND=test pnpm build   # отдельный dist-stand/ для тестового стенда, манифест «Barteron NextGen (test)», id barterontest.app
pnpm build:test   # только локальный dist-mock/, SDK с test.pocketnet.app, заглушка SDK вне Bastyon, витрина /dev/ui
node build/og-check.mjs --php <путь к php>   # превью ссылок собранной версии на поддельной ноде
node build/engines-check.mjs   # после pnpm build: нет ли в dist методов и CSS новее Chrome 89 и Safari 15
```

Сборка рассчитана на Chrome 89, Firefox 89 и Safari 15: на Chromium 89 работает старое настольное приложение Bastyon. esbuild переводит синтаксис JS и добавляет префиксы CSS, но не новые методы и не новые возможности CSS. Методы в нашем коде ловит линтер (`eslint.config.js`), CSS — `build/engines.test.ts` в `pnpm check`, код зависимостей — `build/engines-check.mjs`: его стоит запускать после обновления пакетов.

## Десктопное приложение на Tauri 2

Понадобятся Node.js, pnpm, стабильный Rust с Cargo и [системные зависимости Tauri](https://v2.tauri.app/start/prerequisites/). На macOS нужны Xcode Command Line Tools. Если терминал был открыт до установки Rust через rustup, выполни `. "$HOME/.cargo/env"`.

```sh
pnpm tauri:dev             # Окно Barteron NextGen и Vite на 127.0.0.1:5181
pnpm tauri:build           # Сборка приложения и установщика для текущей ОС
pnpm tauri:build --bundles app  # На macOS только .app
CI=true pnpm tauri:build --ci  # Сборка APP и DMG без настройки окна Finder на macOS
```

При первом запуске размер окна составляет 1200x800. При закрытии окна или выходе из приложения Tauri сохраняет размер и развернутое состояние в `.window-state.json` в каталоге настроек приложения. При следующем запуске окно восстанавливается автоматически. Положение окна и полноэкранный режим не сохраняются.

На Mac открой `src-tauri/target/release/bundle/macos/Barteron NextGen.app`. Образ диска лежит в соседнем каталоге `dmg/`. Сборка использует локальную подпись ad hoc. Для запуска готового приложения Vite и установленный Bastyon не требуются.

`pnpm tauri:build:frontend` собирает интерфейс в `dist-native/tauri/`. Окно загружает локальный HTML. [Адаптер самостоятельного приложения](src/standalone/index.ts) читает объявления через [семь прокси Pocketnet](../../packages/pocketnet/README.md). Для загрузки каталога нужен интернет. Избранное хранится локально. В мини-приложении аккаунтом управляет Bastyon. В Tauri и Capacitor вход и регистрация проходят в [окне Barteron NextGen](src/standalone/DesktopAuthDialog.vue).

- Для входа нажми "Войти". Введи секретную фразу Bastyon, приватный ключ HEX или WIF либо выбери изображение с QR-кодом. Адрес вычисляется локально. Данные профиля, объявления и баланс загружаются из Pocketnet.
- Для регистрации выбери "Создать аккаунт", укажи публичное имя и сохрани 12 слов по порядку. После подтверждения приложение запрашивает стартовые монеты, при необходимости показывает капчу и отправляет подписанный профиль в основную сеть. Запись публичная. Если закроешь окно до подтверждения сети, снова нажми "Войти".
- "Запомнить на этом устройстве" позволяет восстановить аккаунт или продолжить регистрацию после перезапуска. [Хранилище](src/standalone/vault.ts) использует AES-GCM и неизвлекаемый ключ WebCrypto в IndexedDB этого приложения. Любой с доступом к запущенному приложению может пользоваться аккаунтом. На общем компьютере отключи запоминание. Для выхода выбери "Выйти из аккаунта" в меню аватара.
- Если запоминание выключено, после перезапуска введи ту же фразу для продолжения регистрации. [Прогресс регистрации](src/standalone/checkpoint.ts) остается на устройстве в зашифрованном виде до завершения или отмены. Приватный ключ и фраза при этом не сохраняются. Если при запуске возникла ошибка чтения сохраненного сеанса, повтори попытку. Удаляй его только при наличии резервной копии ключа.
- После потери ответа нажми "Войти" и продолжи регистрацию. Клиент сверит профиль, получение средств и при необходимости идентификатор уже подписанной транзакции. Пока состояние неизвестно, сохрани фразу и не отменяй регистрацию на устройстве.
- Общие [операции входа и регистрации](../../packages/pocketnet/README.md#аккаунт-и-регистрация) используются через локальные адаптеры. Встроенный каталог работает с адресом Bastyon и не открывает базу этой установки.
- Для проверки используй вымышленные аккаунты. Команда `pnpm exec vitest run src/standalone` проверяет совместимость с NextGen и имитирует отправку транзакции без обращения к основной сети.

В Tauri и Capacitor доступны профиль Barteron, публикация с фото, редактирование, продление, снятие, удаление, отзыв и оценка. Черновик на устройстве сохраняет ссылки на успешно загруженные фотографии. Для ручного переноса основных полей черновиков, избранного и ссылок на сделки откройте в профиле [Перенос данных](../../packages/barteron/README.md#перенос-и-восстановление). Автоматической синхронизации с Bastyon нет. Результаты проверки и ограничения версии 2.0.1 собраны в [функциональном аудите](FUNCTIONAL-AUDIT.md).

В Tauri кнопка отправки ссылки копирует ее в буфер обмена, а жалоба открывает окно поддержки с идентификатором объявления или профиля. Письмо отправляет сам пользователь. [Возможности по режимам](../../docs/barteron/capabilities.md). Личная переписка работает через [Matrix](../../packages/messenger/README.md). Откройте карточку для покупки или вопроса продавцу. В списке сообщений можно принять приглашение и ответить. В [группе из трех участников](../../packages/barteron/README.md#обмен-и-безопасная-сделка) доступны обмен и сделка с гарантом. Перевод PKOIN требует отдельного подтверждения. Автоматическая отправка жалоб пока недоступна.

## Android на Capacitor 8

Поддерживается Android 7.0 (API 24) и выше с актуальным Android System WebView (минимум Chromium 89). Для установки скачай `Barteron NextGen_X.Y.Z_android.apk` из [папки Barteron NextGen](https://yadi.sk/d/zf-yMOuLVDE2lg) и открой его на телефоне. Если Android запросит разрешение на установку из этого источника, после установки его можно отключить.

Вкладка "Профиль" открывает вход или регистрацию. Сохраненный аккаунт можно удалить с устройства через "Профиль" -> "Выйти из аккаунта". Сохрани секретную фразу отдельно. Ключ WebCrypto и зашифрованные данные находятся в IndexedDB приложения. Автоматическое резервное копирование и перенос данных на другой телефон отключены. Очистка данных или удаление приложения стирает сохраненный вход.

Сборка использует тот же каталог и авторизацию, что и Tauri. Кнопка "Поделиться" открывает системное меню Android. Разрешение на геопозицию запрашивается по действию пользователя. Кнопка "Назад" закрывает верхнее окно, возвращает по истории или сворачивает приложение на главной. Личный чат доступен в карточке и на нижней панели. Группы обмена и переводы по сделке работают через тот же код, что и в Tauri.

### Сборка APK

Понадобятся Node.js 22.12 или новее, pnpm 10, JDK 21, Android SDK Platform 36, Build Tools 36.0.0 и Platform Tools. Укажи `JAVA_HOME` для JDK 21 и `ANDROID_HOME` для SDK. На Mac с Homebrew и стандартным расположением SDK используй следующие команды.

```sh
export JAVA_HOME="$(brew --prefix openjdk@21)/libexec/openjdk.jdk/Contents/Home"
export ANDROID_HOME="$HOME/Library/Android/sdk"
pnpm cap:build:android  # dist-native/capacitor и cap sync android
pnpm cap:open:android   # Открыть проект в Android Studio по желанию
pnpm android:debug      # Отдельный пакет club.barteron.app.debug
pnpm android:apk        # Подписанный release APK, включает сборку интерфейса и sync
```

Результат лежит в `android/app/build/outputs/apk/release/Barteron NextGen_X.Y.Z_android.apk`. Версия берется из `package.json`. Код версии равен `major * 1000000 + minor * 1000 + patch`. При каждом обновлении увеличивай версию. Для установки поверх предыдущего выпуска нужны прежний идентификатор `club.barteron.app` и тот же ключ подписи.

На машине издателя ключ хранится в `~/Library/Application Support/Barteron Publisher/android-release.p12`, пароль в связке ключей macOS под именем `club.barteron.app.signing`, учетная запись `barteron`. Храни резервные копии ключа и пароля отдельно в защищенном месте вне репозитория. На другой машине передай абсолютный путь в `ANDROID_KEYSTORE_FILE` и пароль через `ANDROID_KEYSTORE_PASSWORD`. Псевдоним по умолчанию `barteron`.

## Переход на имя Barteron NextGen

Установщики версии 2.0.1 на Диске переименованы без изменения содержимого. Новое имя внутри приложения появится со следующей версией. Идентификаторы мини-приложения `barteron.pocketnet.app`, Tauri `club.barteron.desktop` и Android `club.barteron.app` сохраняются.

На macOS и Windows при обновлении проверь, не остались ли два приложения или ярлыка. Установщик NSIS использует название продукта для каталога и записи удаления. Пакет DEB `barteron-next-gen` заменяет `barteron`, исполняемый файл остается в `/usr/bin/barteron`.

## Публикация сборок на Яндекс Диске

На Mac для выпуска нужны Python 3, запись издателя SonicRig в связке ключей macOS и локальный файл `~/Library/Application Support/Barteron Publisher/folder.json`. Файл содержит поля `path`, `resource_id` и `public_url` из метаданных публичной папки Barteron NextGen. Токен остается в связке ключей.

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin  # Один раз для текущего Rust
pnpm tauri:release  # Проверки, сборка и публикация обоих DMG для macOS
pnpm tauri:build:intel       # Только сборка для Intel
pnpm tauri:build:arm64       # Только сборка для Apple Silicon
pnpm tauri:publish dmg-intel # Публикация DMG для Intel
pnpm tauri:publish dmg-arm64 # Публикация DMG для Apple Silicon
pnpm tauri:compare dmg-intel # Сверка DMG для Intel, для Apple Silicon укажи dmg-arm64
pnpm tauri:publish  # Публикация локального DMG после сборки без --target
pnpm tauri:compare  # Сверка DMG после сборки без --target по SHA-256
pnpm tauri:publish nsis      # Windows x64
pnpm tauri:publish deb       # Linux amd64
pnpm tauri:publish appimage  # Linux amd64
pnpm tauri:compare deb       # Работает также с nsis и appimage
pnpm android:publish         # Проверка и публикация подписанного APK
pnpm android:compare         # Сверка публичного APK с локальным
```

Для Android перед публикацией выполни `pnpm check`, `python3 -IB build/yadisk_test.py`, `pnpm android:apk` и проверь APK на устройстве или эмуляторе. Скрипт сверяет подпись с закрепленным сертификатом, имя пакета и версию через `apksigner` и `aapt2`. У APK отдельная история версий.

Перед выпуском новой версии обнови `version` в `package.json` и `src-tauri/Cargo.toml` в формате `X.Y.Z`. Сверь версию пакета `barteron` в `src-tauri/Cargo.lock`. Команда `pnpm tauri:build` собирает приложение локально. Для Windows нужен установщик NSIS, для Linux подходят DEB и AppImage. Для Linux используй Ubuntu 24.04 с WebKitGTK 4.1, xdg-utils и плагинами GStreamer base и good или совместимую систему. Перед публикацией помести проверенные пакеты в соответствующие каталоги внутри `src-tauri/target/`.

| Команда публикации             | Путь внутри target                                                                       |
| ------------------------------ | ---------------------------------------------------------------------------------------- |
| `pnpm tauri:publish`           | `release/bundle/dmg/Barteron NextGen_X.Y.Z_<архитектура>.dmg`                            |
| `pnpm tauri:publish dmg-intel` | `x86_64-apple-darwin/release/bundle/dmg/Barteron NextGen_X.Y.Z_x64.dmg`                  |
| `pnpm tauri:publish dmg-arm64` | `aarch64-apple-darwin/release/bundle/dmg/Barteron NextGen_X.Y.Z_aarch64.dmg`             |
| `pnpm tauri:publish nsis`      | `x86_64-pc-windows-gnu/release/bundle/nsis/Barteron NextGen_X.Y.Z_x64-setup.exe`         |
| `pnpm tauri:publish deb`       | `x86_64-unknown-linux-gnu/release/bundle/deb/Barteron NextGen_X.Y.Z_amd64.deb`           |
| `pnpm tauri:publish appimage`  | `x86_64-unknown-linux-gnu/release/bundle/appimage/Barteron NextGen_X.Y.Z_amd64.AppImage` |

[Скрипт публикации](build/yadisk.py) проверяет DMG через `hdiutil`, содержимое DEB через `tar`, установщик Windows и AppImage через `7zz`. Для macOS скрипт монтирует образ только для чтения и сверяет название, идентификатор, версию, архитектуру и подпись приложения. Для Windows проверяет архитектуру приложения и WebView2Loader.dll, для AppImage проверяет целостность SquashFS и права запуска. Для Linux отдельно проверь установку DEB через `dpkg -i` и запуск AppImage от обычного пользователя. Если в контейнере нет FUSE, используй `--appimage-extract-and-run`.

В сборке для Windows с MinGW и Cargo 1.100 изменился путь к библиотеке WebView2. Если tauri-build 2.6.3 останавливается после `resource.lib` с ошибкой `os error 2`, проверь каталог `src-tauri/target/x86_64-pc-windows-gnu/release/`. Создай в нем `build/build/`, скопируй `WebView2Loader.dll` из `build/webview2-com-sys/<хеш>/out/x64/` текущей сборки рядом с `barteron.exe` и повтори `pnpm tauri build --target x86_64-pc-windows-gnu --bundles nsis --ci`.

На Яндекс Диске имя начинается с ОС и варианта сборки, например `macOS Intel - Barteron NextGen 2.0.2.dmg` или `Linux DEB x64 - Barteron NextGen 2.0.1.deb`. Так при сортировке по имени сборки одной ОС идут рядом. Локальные имена остаются прежними.

При повторном выпуске под тем же номером изменившийся пакет заменяет одноименный файл. Каждый формат и архитектура обновляются отдельно. Если на Диске есть более новая версия этого пакета, публикация останавливается. После сверки SHA-256 по публичной ссылке и в аккаунте скрипт переносит предыдущие версии этого пакета в корзину. Остальные файлы и подпапки сохраняются. После сбоя укажи нужный формат в обеих командах, например `pnpm tauri:compare dmg-intel`, затем `pnpm tauri:publish dmg-intel`. Проверка логики без сети и доступа к связке ключей выполняется через `python3 -IB build/yadisk_test.py`.

## Сборка для сервера

Как и у старого приложения, в `dist/` лежит `index.php`, а не `index.html`. Это та же страница, в которую PHP добавляет теги превью ссылок. Bastyon строит по ним превью ссылки на приложение: его сервер открывает `https://barteron.club/<путь>` и читает теги. Сервер запускает `index.php` для любого пути. Превью строят [php/og.php](php/og.php) и [php/rpc.php](php/rpc.php), к ноде они ходят через `http://proxy:8898/`, как раньше. Страницу собирает плагин [build/index-php.ts](build/index-php.ts). Поэтому `pnpm preview` собранную версию не откроет: её открывает PHP, например `php -S 127.0.0.1:8090 -t dist build/og-router.php`.

[Шаблоны выкладки](deploy/disabled/) отключены до отдельной передачи каждого сайта. Оба запускаются только вручную из main. В [инструкции запуска](LAUNCH.md) указаны место сборки, проверка манифеста и откат. Перед выпуском сверяйте канал командой `node ../../scripts/check-release.mjs barteron barteron-v2.0.2` с актуальной версией из этого приложения. Установщики распространяются через Яндекс Диск. Метка `barteron-vX.Y.Z` не запускает публикацию. GitHub Latest и ключ обновлений Bastyon зарезервированы за Bastyon. Сохраните проверенный комплект и контрольные суммы предыдущей версии до замены файлов на Диске.

## Как приложение подключается к Bastyon

При штатной сборке Bastyon открывает Barteron NextGen в iframe. В закрытой сборке с `VITE_BARTERON_MODE=embedded` Bastyon загружает маркетплейс из своего дистрибутива. Далее описано подключение сайта. Приложение загружает `https://<VITE_SDK_HOST>/js/lib/apps/sdk.js` и общается с хостом через `window.BastyonSdk`. [Веб-адаптер](src/web/connect.ts) загружает SDK и получает `appinfo`. [Точка входа](src/connect.ts) выбирает адаптер. При запуске Tauri и Capacitor используется [локальный клиент](src/standalone/index.ts).

Общие типы определены в [контракте](../../packages/barteron/src/contracts/index.ts). Тестовая реализация находится в [testing](../../packages/barteron/src/testing/).

Заглушка включается, только если приложение открыто не в iframe и сборка это разрешает (`VITE_ALLOW_MOCK=true` — в dev и test). В production вне Bastyon приложение показывает «Откройте Barteron NextGen в Bastyon».

## Открыть внутри нового Bastyon (bastyon-nextgen)

1. `pnpm dev:https`.
2. Откройте https://localhost:5180 в том же браузере и примите самоподписанный сертификат. Без этого хост не сможет загрузить манифест.
3. В Bastyon: «Сервисы» → внизу «Для разработчиков: открыть своё приложение» → адрес `https://localhost:5180` → «Загрузить».

Почему так:

- **https.** CSP веб-версии bastyon-nextgen пускает фреймы и запросы только по https, поэтому http://localhost не загрузится.
- **Свой id.** Dev-сервер отдаёт манифест с id `barterondev.pocketnet.app`. Настоящий id `barteron.pocketnet.app` встроен в хост, и с другого адреса хост его не примет.
- **Без записи в сеть.** Методы `barteron.*` хост разрешает только настоящему id. Поэтому из dev-сборки записывать в сеть нельзя, только читать.

Тестовый стенд `https://test.barter.pocketnet.app` открывается так же, через «Для разработчиков», под id `barterontest.app`. Как подключить его в обоих Bastyon и когда с него можно писать в сеть — [LAUNCH.md](LAUNCH.md), «Как открыть тестовый стенд в Bastyon».

Без входа в аккаунт Bastyon приложение покажет «Вы не вошли в Bastyon». Если хост не дал доступ к аккаунту, будет кнопка «Разрешить доступ».

## Дизайн-система

Витрина компонентов — http://localhost:5180/dev/ui (`pnpm dev`). На ней три вкладки, по листам прототипа `foundations`, `components` и `marketplace`, и переключатели темы и языка. В production-сборку витрина не попадает: её включает `VITE_SHOWCASE=true` в `.env.development`, `.env.https` и `.env.test`.

- **Токены** — [src/styles/tokens.css](../../packages/barteron/src/styles/tokens.css). Имена те же, что в макетах: `--page`, `--surface`, `--text2`, `--primary`… В компонентах и экранах используются только они, без цветов напрямую.
- **Тема** — [src/stores/theme.ts](../../packages/barteron/src/stores/theme.ts): «Системная» (внутри Bastyon — тема хоста, вне его — тема ОС), «Светлая», «Тёмная». Выбор хранится в `localStorage`.
- **Базовые компоненты** — [src/ui/](../../packages/barteron/src/ui/), имена с `Ui…`: кнопки, поля, выбор, вкладки, чипы, плашки, тосты (`showToast`), окна и листы, аватары, рейтинг, шаги.
- **Компоненты маркетплейса** — [src/components/](../../packages/barteron/src/components/): карточки объявлений, цена, «Меняю на», продавец, статус сети и панель транзакции, шапка, таб-бар.
- **Иконки** — [src/ui/icons.ts](../../packages/barteron/src/ui/icons.ts), сгенерированы из листа `foundations` и экранов. Показываются через `<UiIcon name="…" />`.

## Данные

Клиент читает данные ноды через `sdk.rpc`. В Бастионе транзакции подписывает хост. В отдельных приложениях подпись выполняется в локальной сессии. [Общий отправитель](../../packages/pocketnet/README.md#публикации) сверяет результат по txid.

- **Модели** — [src/models/](../../packages/barteron/src/models/): объявление (транзакция 211), профиль Barteron NextGen (104), отзыв и оценка, профиль Bastyon, дерево категорий. Каждая модель умеет разобрать транзакцию из ответа ноды и собрать то, что уходит в `sdk.barteron.*`. Формат — точно как у старого приложения: обе версии правят одни и те же объявления.
- **Запросы к ноде** — [src/api/barteron.ts](../../packages/barteron/src/api/barteron.ts). Бан-лист применяется здесь же, к каждой выдаче.
- **Для экранов** — [src/api/queries.ts](../../packages/barteron/src/api/queries.ts): `useFeed`, `useOffer`, `useAccount`, `useCategories`, `useRates` и другие (TanStack Query). Одиночные запросы карточек собираются в один запрос к ноде.
- **Транзакции** — [src/stores/tx.ts](../../packages/barteron/src/stores/tx.ts): `send(kind, payload)` отправляет транзакцию и ведёт её статус: отправляем → ждём блок → в сети, при ошибке можно повторить.
- **Внешние сервисы** — курсы (CoinGecko, НБРБ для BYN, CryptoCompare для недостающих валют), адреса (Nominatim) и уведомления в Telegram и VK и опрос (p2p.back, [src/api/notify.ts](../../packages/barteron/src/api/notify.ts), [src/api/survey.ts](../../packages/barteron/src/api/survey.ts)). При включенном хостом Tor внешние запросы требуют подтверждения [туннеля](public/miniapp-service-worker.js). Подробнее о [правилах загрузки](../../packages/barteron/README.md#сетевые-запросы).

В обычном браузере заглушка SDK отвечает из сети в памяти: [testing/mock-network.ts](../../packages/barteron/src/testing/mock-network.ts), демо-объявления — в [testing/mock-data.ts](../../packages/barteron/src/testing/mock-data.ts). Блок приходит через 4 секунды. Если заголовок начинается с `!error`, нода отказывает сразу, а с `!reject` транзакция не попадает в блок. Посмотреть всё вместе можно на вкладке «Данные» витрины: http://localhost:5180/dev/ui/data. p2p.back на заглушке тоже в памяти ([testing/mock-notify.ts](../../packages/barteron/src/testing/mock-notify.ts)): имя бота, начинающееся с `!error`, сервис не примет, как и ответ в опросе с `!error`. `__barteronMock.setOffline(true)` в консоли — нода перестаёт отвечать.

## Экраны

- **Главная** `/` — категории, подсказки, «Может подойти для обмена», «Вы смотрели», новые объявления.
- **Каталог и поиск** `/category/:id`, `/category/search?search=…` (все категории) — пути старого приложения. Фильтры записываются в адрес страницы: `price`, `exchange`, `mylist`, `condition`, `delivery`, `safedeal`, `free`. Модель фильтров — [src/models/filters.ts](../../packages/barteron/src/models/filters.ts).
- **Карта** `/category/:id/map` — новый путь, тот же набор фильтров.
- **Объявление** `/barter/:id` — путь старого приложения. Одна страница для трёх случаев: чужое объявление, своё (с управлением и статусом сети) и пункт выдачи (категория 97). `?view=buyer` показывает своё объявление глазами покупателя. Код — [src/views/item/](../../packages/barteron/src/views/item/) и [src/components/item/](../../packages/barteron/src/components/item/); обмен, покупка и вопрос продавцу открывают чат Bastyon с теми же сообщениями, что и старое приложение ([src/composables/chat.ts](../../packages/barteron/src/composables/chat.ts)).
- **Подача объявления** `/barter/create`, правка — `/barter/create/:id` и `/barter/edit/:id` (пути старого приложения). Мастер из пяти шагов, черновик хранится на устройстве. Пункт выдачи — тот же мастер с категорией 97. Предпросмотр черновика — `/barter/draft` (`?edit=<id>` при правке). Код — [src/views/create/](../../packages/barteron/src/views/create/), [src/components/create/](../../packages/barteron/src/components/create/), состояние формы — [src/composables/offer-form.ts](../../packages/barteron/src/composables/offer-form.ts), перевод формы в транзакцию — [src/models/draft.ts](../../packages/barteron/src/models/draft.ts).
- **Кабинет и профиль** `/profile/:id` — путь старого приложения. Свой адрес открывает кабинет, разделы — в хеше, как вкладки старого профиля: `#ads`, `#barters`, `#favorites`, `#votes`, и новые `#deals`, `#viewed`, `#wallet`, `#notifications`, `#settings`, `#mylist`, `#public` (свой профиль глазами других). Чужой адрес — публичный профиль продавца. На заглушке у пользователя и у демо-продавца Ильи есть роли гаранта и модератора. Код — [src/views/profile/](../../packages/barteron/src/views/profile/), [src/components/cabinet/](../../packages/barteron/src/components/cabinet/), запись профиля — [src/composables/my-account.ts](../../packages/barteron/src/composables/my-account.ts).
- **Обмены** — раздел кабинета `#barters` (прямые обмены и цепочки по всем моим объявлениям), варианты для одного объявления `/barter/exchange/:id` и одна цепочка из трёх `/barter/search?source=…&target=…&via=…` — пути старого приложения. Подбор делает нода (`getbarterondeals`, `getbarteroncomplexdeals`); общий кеш на главную, своё объявление и кабинет — [src/composables/exchanges.ts](../../packages/barteron/src/composables/exchanges.ts), правила — [src/models/exchange.ts](../../packages/barteron/src/models/exchange.ts), экраны — [src/views/exchange/](../../packages/barteron/src/views/exchange/) и [src/components/exchange/](../../packages/barteron/src/components/exchange/). На заглушке у ноутбука пользователя один прямой обмен и одна цепочка через планшет Ильи.
- **Безопасная сделка** `/barter/safedeal?id=…&offer=…&buyer=…&validator=…&fee=…` и **модерация низкой оценки** `/barter/moderation?offer=…&user=…&score=…` — пути старого приложения; список сделок этого устройства — раздел кабинета `#deals`. ID сделки и сообщение перевода — как у старого приложения ([src/models/safe-deal.ts](../../packages/barteron/src/models/safe-deal.ts)), статус — из переводов в сети ([src/composables/safe-deal.ts](../../packages/barteron/src/composables/safe-deal.ts)), заявки и решения — в профилях Barteron NextGen ([src/models/moderation.ts](../../packages/barteron/src/models/moderation.ts)). Экраны — [src/views/deal/](../../packages/barteron/src/views/deal/) и [src/components/deal/](../../packages/barteron/src/components/deal/). На заглушке у пользователя четыре сделки, по одной на каждую роль и одна завершённая.
- **О проекте** `/about` (путь старого приложения) и **Полезные советы** `/help` (новый путь; в старом приложении это было окно) — [src/views/info/](../../packages/barteron/src/views/info/), структура советов — [src/models/tips.ts](../../packages/barteron/src/models/tips.ts).
- **Что продают рядом** `/nearby` (новый путь, этап 10): категории, районы на карте, продавцы и свежие объявления вокруг выбранного места; выбор района сужает всё до него. Считается по одной странице из 200 новейших объявлений области, а не по счётчикам ноды — те включают снятые и истёкшие (PLAN.md, этап 10). Если пусто — ближайшие места. Правила — [src/models/nearby.ts](../../packages/barteron/src/models/nearby.ts), данные — [src/composables/nearby.ts](../../packages/barteron/src/composables/nearby.ts), экран — [src/views/NearbyView.vue](../../packages/barteron/src/views/NearbyView.vue) и [src/components/nearby/](../../packages/barteron/src/components/nearby/). На заглушке есть объявления вокруг Москвы и Белграда; лента заглушки, как настоящая нода, отдаёт и снятые, и истёкшие.
- **Системные экраны и окна** — [src/components/system/](../../packages/barteron/src/components/system/): 404, «Не удалось связаться с Bastyon», «Вышла новая версия» (не загрузился кусок приложения), «Нет связи с сетью», «Аккаунт активируется», «Нужны разрешения»; поддержка, опрос (p2p.back, [src/api/survey.ts](../../packages/barteron/src/api/survey.ts)), реферальная программа, юридическая информация, валюта, язык и тема. Окна открываются через `useUiStore().openDialog(…)`, на телефоне это листы снизу. На телефоне те же настройки и помощь — в разделе кабинета `#settings`.
- Страница статуса подключения — `/dev/status`, только в dev- и test-сборках.

Каркас страницы — [src/components/layout/AppLayout.vue](../../packages/barteron/src/components/layout/AppLayout.vue): шапка, подвал, таб-бар телефона и экраны поиска, категорий и места поверх страницы. Карта — Leaflet с плитками OpenStreetMap, грузится отдельным куском. На заглушке плиток нет, чтобы не ходить в сеть.

## Структура

- `src/main.ts`, `src/App.vue` и `src/connect.ts` запускают приложение, подключают плагины и управляют состоянием загрузки. Общая часть начинается в [BarteronMarketplace.vue](../../packages/barteron/src/runtime/BarteronMarketplace.vue).
- `src/web/` подключает SDK, туннель и переходы из внешнего Bastyon. В `public/` находится service worker.
- `src/standalone/` содержит нативный адаптер, окно входа, регистрацию, хранилище и обработчики платформы.
- `build/` собирает веб-манифест из [данных продукта](../../packages/barteron/src/identity/product.json) и [политики веб-версии](build/manifest-policy.json). Vite берет иконки и документы из [assets](../../packages/barteron/assets/) по прежним URL.
- `php/` отвечает за превью. В `e2e/` находятся браузерные проверки оболочек и тестовый хост. В `deploy/disabled/` остались отключенные шаблоны выкладки.
