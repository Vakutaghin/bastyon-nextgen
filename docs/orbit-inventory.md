# Инвентаризация перед переносом Orbit

Снимок рабочего дерева для [плана переноса](../ORBIT_MIGRATION.md). Команда обновления - `pnpm --filter bst exec node scripts/orbit-inventory.mjs`. Включены новые файлы вне правил игнорирования. Пути приложения относительно `apps/bastyon`. Снимок сделан до разделения корня.

## Компоненты Vue

Количество компонентов в src - 718. Длина учитывает весь файл.

| Раздел | Всего | Длиннее 500 строк |
| --- | ---: | ---: |
| `src/b-components/app-update` | 2 | 0 |
| `src/b-components/boost` | 1 | 0 |
| `src/b-components/bottom-nav` | 1 | 0 |
| `src/b-components/chain-info` | 7 | 0 |
| `src/b-components/changelog` | 2 | 0 |
| `src/b-components/content` | 59 | 0 |
| `src/b-components/donate` | 1 | 0 |
| `src/b-components/effects` | 1 | 0 |
| `src/b-components/header` | 29 | 0 |
| `src/b-components/help` | 7 | 0 |
| `src/b-components/media` | 13 | 0 |
| `src/b-components/messenger` | 61 | 0 |
| `src/b-components/mobile-nav-drawer` | 1 | 0 |
| `src/b-components/offline-video` | 8 | 0 |
| `src/b-components/paid-subscription` | 3 | 0 |
| `src/b-components/profile` | 12 | 0 |
| `src/b-components/qr-scanner` | 1 | 0 |
| `src/b-components/report` | 1 | 0 |
| `src/b-components/sidebar` | 10 | 0 |
| `src/b-components/video-studio` | 3 | 0 |
| `src/b-components/voice-input` | 2 | 0 |
| `src/components` | 50 | 0 |
| `src/designs/classic` | 2 | 0 |
| `src/designs/orbit` | 298 | 0 |
| `src/mini-apps` | 8 | 0 |
| `src/pages/audio-page` | 1 | 0 |
| `src/pages/block-explorer-page` | 34 | 0 |
| `src/pages/collection-page` | 1 | 0 |
| `src/pages/compose-page` | 1 | 0 |
| `src/pages/dev-ui-page` | 11 | 0 |
| `src/pages/embed-post-page` | 1 | 0 |
| `src/pages/help-page` | 7 | 0 |
| `src/pages/home-page` | 1 | 0 |
| `src/pages/library-page` | 1 | 0 |
| `src/pages/limits-page` | 1 | 0 |
| `src/pages/mesh-page` | 15 | 0 |
| `src/pages/mini-app-page` | 1 | 0 |
| `src/pages/mini-apps-page` | 1 | 0 |
| `src/pages/monetization-page` | 2 | 0 |
| `src/pages/my-collections-page` | 2 | 0 |
| `src/pages/my-files-page` | 2 | 0 |
| `src/pages/my-videos-page` | 7 | 0 |
| `src/pages/paid-subscriptions-page` | 5 | 0 |
| `src/pages/post-page` | 3 | 0 |
| `src/pages/profile-page` | 1 | 0 |
| `src/pages/search-page` | 1 | 0 |
| `src/pages/settings-page` | 26 | 0 |
| `src/pages/top-accounts-page` | 1 | 0 |
| `src/pages/video-page` | 1 | 0 |
| `src/pages/wallets-page` | 7 | 0 |
| `src` | 1 | 0 |

## Обратные зависимости

Файлов с прямыми ссылками на каталоги интерфейса - 0. Проверены статические и строковые динамические импорты TypeScript в stores, services, composables, blockchain, db, helpers, mesh, features и mini-apps без ui, тестов и объявлений типов. Включены также импорты типов. Целевые каталоги - pages, components, b-components, mini-apps/ui, designs и точки подключения дизайна.


## Файлы длиннее 500 строк

Всего 101. Считаются физические строки, включая пустые, комментарии и последнюю строку без перевода. Файлы с нулевым байтом пропускаются.

### Зависимости и файлы фиксации версий (34)

| Строк | Файл |
| ---: | --- |
| 15210 | `pnpm-lock.yaml` |
| 8772 | `src-tauri/vendor/rns-net/src/driver/tests.rs` |
| 7997 | `src-tauri/Cargo.lock` |
| 6072 | `src-tauri/vendor/rns-net/src/common/link_manager.rs` |
| 4509 | `src-tauri/vendor/rns-net/src/node.rs` |
| 3722 | `src-tauri/vendor/rns-net/src/driver/runtime_config.rs` |
| 3407 | `src-tauri/vendor/rns-net/src/rpc.rs` |
| 2209 | `src-tauri/vendor/rns-net/src/interface/backbone.rs` |
| 2133 | `src-tauri/vendor/rns-net/src/driver/events.rs` |
| 1967 | `src-tauri/vendor/rns-net/src/common/config.rs` |
| 1603 | `src-tauri/vendor/rns-net/src/interface/auto.rs` |
| 1480 | `src-tauri/vendor/rns-net/src/interface/rnode/mod.rs` |
| 1477 | `src-tauri/vendor/rns-net/src/driver/dispatch.rs` |
| 1283 | `src-tauri/vendor/rns-net/src/interface/local.rs` |
| 1238 | `src-tauri/vendor/rns-net/src/holepunch/orchestrator.rs` |
| 1228 | `src-tauri/vendor/rns-net/src/driver.rs` |
| 1157 | `src-tauri/vendor/rns-net/src/discovery.rs` |
| 1148 | `src-tauri/vendor/rns-net/src/common/event.rs` |
| 1022 | `src-tauri/vendor/rns-net/src/pickle.rs` |
| 934 | `src-tauri/vendor/rns-net/src/provider_bridge.rs` |
| 895 | `src-tauri/vendor/rns-net/src/common/discovery.rs` |
| 843 | `src-tauri/vendor/rns-net/src/driver/queries.rs` |
| 827 | `src-tauri/vendor/rns-net/src/interface/tcp.rs` |
| 794 | `src-tauri/vendor/rns-net/src/storage.rs` |
| 777 | `src-tauri/vendor/rns-net/src/interface/kiss_iface.rs` |
| 741 | `src-tauri/vendor/rns-net/src/interface/i2p/sam.rs` |
| 737 | `src-tauri/vendor/rns-net/src/shared_client.rs` |
| 728 | `src-tauri/vendor/rns-net/src/interface/tcp_server.rs` |
| 694 | `src-tauri/vendor/rns-net/src/holepunch/probe.rs` |
| 626 | `src-tauri/vendor/rns-net/src/remote_management.rs` |
| 618 | `src-tauri/vendor/rns-net/src/interface/i2p/mod.rs` |
| 606 | `src-tauri/vendor/rns-net/src/rnode_kiss.rs` |
| 593 | `src-tauri/vendor/rns-crypto/src/bigint.rs` |
| 561 | `patches/matrix-js-sdk@40.1.0.patch` |

### Нативные модули и установщик (22)

| Строк | Файл |
| ---: | --- |
| 2888 | `src-tauri/crates/bastyon-rns/src/node.rs` |
| 2196 | `src-tauri/src/ipfs/mod.rs` |
| 1431 | `src-tauri/src/lib.rs` |
| 1359 | `src-tauri/windows/installer.nsi` |
| 1063 | `src-tauri/crates/bastyon-tor/src/connect.rs` |
| 1047 | `src-tauri/src/asr/mod.rs` |
| 1019 | `src-tauri/src/offline/download.rs` |
| 906 | `src-tauri/src/ipfs/installer.rs` |
| 871 | `src-tauri/src/ipfs/verify.rs` |
| 820 | `android/app/src/main/java/com/bastyon/app/plugins/offline/OfflineDownloader.java` |
| 811 | `src-tauri/src/tor/installer.rs` |
| 798 | `src-tauri/crates/bastyon-tor/src/lib.rs` |
| 757 | `android/app/src/main/java/com/bastyon/app/plugins/offline/OfflineManager.java` |
| 742 | `src-tauri/src/ffmpeg/mod.rs` |
| 666 | `src-tauri/crates/bastyon-tor/src/moat.rs` |
| 656 | `src-tauri/crates/bastyon-asr-jni/src/lib.rs` |
| 639 | `src-tauri/src/offline/mod.rs` |
| 621 | `android/app/src/main/java/com/bastyon/app/plugins/MediaPlaybackService.java` |
| 602 | `android/app/src/main/java/com/bastyon/app/plugins/radio/MeshRadioPlugin.java` |
| 591 | `src-tauri/src/asr/engine.rs` |
| 555 | `android/app/src/main/java/com/bastyon/app/plugins/NodeLinkPlugin.java` |
| 504 | `src-tauri/src/ipfs/shares.rs` |

### Прочие модули клиента (19)

| Строк | Файл |
| ---: | --- |
| 1187 | `src/features/messenger/store/messenger-store.ts` |
| 1056 | `src/mesh/store/mesh-chat-store.ts` |
| 1023 | `src/mesh/meshtastic/session.ts` |
| 889 | `src/services/offline-video/web-worker.ts` |
| 864 | `src/services/offline-video/download-core.ts` |
| 849 | `src/features/messenger/services/matrix-service.ts` |
| 821 | `src/blockchain/store/auth-store.ts` |
| 689 | `src/helpers/voice-input/spoken-commands.ts` |
| 667 | `src/types/rpc-responses/get-hierarchical-strip.ts` |
| 613 | `src/services/peertube/peertube-upload.ts` |
| 611 | `src/mesh/meshcore/session.ts` |
| 593 | `src/blockchain/lib/pocketnet/modules/psbt.js` |
| 588 | `src/blockchain/storage/vault/crypto-vault.ts` |
| 572 | `src/blockchain/ws/ws-service.ts` |
| 532 | `src/mesh/meshcore/client.ts` |
| 527 | `src/helpers/ipfs/ipfs-node.ts` |
| 523 | `src/stores/voice-input-store.ts` |
| 521 | `src/mesh/meshtastic/codec.ts` |
| 515 | `src/helpers/ipfs/ipfs-verify.ts` |

### Сборка, инструменты и сервер (4)

| Строк | Файл |
| ---: | --- |
| 858 | `.github/workflows/release.yml` |
| 686 | `stats-server/server.py` |
| 636 | `stats-server/admin.js` |
| 622 | `scripts/ui-snapshots.mjs` |

### Словари (9)

| Строк | Файл |
| ---: | --- |
| 5384 | `src/locales/fr.ts` |
| 5383 | `src/locales/de.ts` |
| 5334 | `src/locales/es.ts` |
| 5317 | `src/locales/it.ts` |
| 5269 | `src/locales/sr.ts` |
| 5261 | `src/locales/en.ts` |
| 5239 | `src/locales/ru.ts` |
| 5216 | `src/locales/kr.ts` |
| 5021 | `src/locales/zh.ts` |

### Тесты и их окружение (13)

| Строк | Файл |
| ---: | --- |
| 1293 | `src/blockchain/store/auth-store.test.ts` |
| 790 | `src/mesh/meshcore/testing/fake-companion.ts` |
| 711 | `src/blockchain/core/keys/key-generation.test.ts` |
| 693 | `src/services/offline-video/download-core.test.ts` |
| 670 | `src/mesh/meshtastic/testing/fake-device.ts` |
| 665 | `e2e/audio-calls.live.spec.ts` |
| 609 | `src/services/peertube/peertube-upload.test.ts` |
| 607 | `e2e/popups-fit.spec.ts` |
| 591 | `src/features/messenger/store/messenger-store/use-matrix-listeners.test.ts` |
| 588 | `android/app/src/test/java/com/bastyon/app/plugins/offline/OfflineDownloaderTest.java` |
| 584 | `src/helpers/content/editorjs-parser.test.ts` |
| 582 | `src/blockchain/ws/ws-service.test.ts` |
| 560 | `src/blockchain/store/auth-store/restore-session.test.ts` |
