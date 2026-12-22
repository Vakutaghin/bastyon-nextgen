# Локальные проверки Orbit

[План переноса](../ORBIT_MIGRATION.md)

Запускайте команды из каталога `apps/bastyon`. Из корня репозитория доступны `pnpm test`, `pnpm test:e2e` и `pnpm check:orbit`. Для платежных сценариев используй только подменную ноду и тестовые аккаунты.

## Запуск и сборка

- `pnpm dev` запускает основной клиент. Без сохраненного выбора открывается Orbit. Для проверки перехода нажать в шапке кнопку Classic, затем "Переключить". Для возврата выбрать Orbit там же. Тот же сценарий доступен в обычной сборке. В режиме orbit-only и отдельных витринах переключатель скрыт.
- `pnpm exec playwright test e2e/design-default.spec.ts --workers=1` проверяет первый запуск без выбора, отмену, перезагрузку и раздельные черновики двух тестовых аккаунтов. В остальных сценариях Classic задается при создании контекста Playwright. Для полного Orbit подготовка снимает эту предустановку до первого перехода.
- `pnpm exec playwright test e2e/design-switch.spec.ts --workers=2` проверяет шапку на пяти ширинах, подтверждение и отмену в обе стороны, сохранение адреса, отказ хранилища и начало операции при открытом окне.
- `pnpm exec playwright test e2e/design-reload.spec.ts --workers=1` проверяет сессию и настройки, правку поста и репост, черновик чата, звонок и загрузку во время подтверждения. Тест вложений задерживает запись в IndexedDB и сверяет восстановленные фотографии после переходов в обе стороны.
- После `pnpm build` команда `E2E_DESIGN_PWA=1 pnpm exec playwright test e2e/design-default.spec.ts e2e/design-reload.spec.ts e2e/design-switch.spec.ts -g 'Первый запуск|После смены аккаунта|Дизайн и авторизация|Шапка Classic|Неизвестный дизайн|Ошибка сохранения' --project=chromium --workers=1` поднимает собранное приложение на порту 4198. В сценарии с авторизацией после входа и активации service worker браузер переходит в офлайн.
- Для проверки обновления собрать предыдущую версию в отдельном каталоге, затем выполнить `pnpm build` в рабочем дереве. Указать в `E2E_DESIGN_PREVIOUS` путь к готовому каталогу предыдущей сборки с index.html и sw.js. Запустить `pnpm exec playwright test e2e/design-update.spec.ts --project=chromium --workers=1`. Тест по очереди раздает прежнюю и текущую сборки на одном локальном порту, дожидается смены service worker и возвращает прежнюю сборку. Вход через подменную ноду, смена дизайна по умолчанию, настройки и правка черновика проверяются в одном браузерном профиле.
- Для нативной проверки использовать отдельный тестовый профиль. Установить прежнюю версию, задать тему и ширину, сохранить тестовый черновик. Установить новую версию поверх старой, сверить данные, выбрать Classic и затем Orbit с подтверждением. Вернуть прежнюю сборку с тем же идентификатором без очистки данных, затем снова обновить. Проверить данные и явный выбор. На Android использовать совместимую подпись и одинаковый versionCode отладочных сборок для обратной установки.
- Для Tauri и Capacitor открыть /top с параметрами и якорем, выбрать темную тему и ограниченную ширину, подтвердить переход в Orbit, перезагрузить страницу и вернуться в Classic. Проверить адрес и настройки после каждого подтверждения. На Android убедиться, что системные панели не закрывают шапку и нижнее меню после перезагрузки.
- `pnpm dev:orbit` открывает отдельную витрину. На уже работающем dev-сервере оболочка доступна по адресу `/src/designs/orbit/shell.html`, компоненты по адресу `/src/designs/orbit/preview.html`.
- `pnpm check:orbit` проверяет разрешенные и запрещенные импорты и собирает обе витрины и гостевые страницы в памяти без записи в dist.
- `pnpm dev:orbit:feed` открывает гостевую ленту. На уже работающем dev-сервере она доступна по адресу `/src/designs/orbit/feed.html`.
- `pnpm lint`, `pnpm typecheck:baseline`, `pnpm test`, `pnpm build` проверяют клиент. Дополнительно проверять новые файлы в полном выводе `pnpm typecheck`.

## Полный клиент и изоляция

- `pnpm check:orbit:client` создает временную копию без Classic и переходных каталогов, запускает Vite в режиме `orbit-only`, проверяет совместимость синтаксиса и базовый состав кеша PWA. Копия удаляется при завершении.
- `pnpm check:orbit:client tauri` и `pnpm check:orbit:client capacitor` проверяют веб-ресурсы нативных оболочек, отсутствие регистрации service worker и платформенные ограничения. Нативные приложения собирать отдельно.
- `pnpm exec playwright test e2e/design-session.spec.ts e2e/design-switch.spec.ts --workers=1` проверяет вход с защищенной страницы, регистрацию до отправки, добавление аккаунта, возврат к прежнему аккаунту, отмену капчи, сейф, PIN и подтверждение смены дизайна.
- `E2E_ORBIT_CLIENT=1 pnpm exec playwright test e2e/design-public.spec.ts e2e/orbit-notifications.spec.ts e2e/orbit-messenger.spec.ts e2e/orbit-calls.spec.ts --workers=2` запускает эти сценарии через основную точку входа. Без флага для Orbit используется отдельная витрина.
- `pnpm exec playwright test e2e/orbit-limits.spec.ts e2e/orbit-player.spec.ts -g "Полный Orbit|лимит|выход|Гость"` проверяет параллельное появление видеокарточек в основном клиенте и доступ к лимитам в витрине.
- Для проверки PWA открыть собранный клиент по HTTP на localhost, дождаться активации service worker, отключить сеть в браузере и обновить страницу /top. Проверить шапку, меню и стили выбранной оболочки. Данные ленты зависят от наличия локальной копии.
- В Android WebView проверить верхний отступ, открытие меню по долгому нажатию ссылки, закрытие меню и окна входа системной кнопкой Back. На iOS проверить отступы и контраст системных значков в обеих темах. Для эмулятора Android использовать `-no-audio`.

## Справка и сопоставление дизайнов

- Открыть `/help` и `/src/designs/orbit/feed.html#/help`. Проверить оглавление, указатель, поиск, список избранного и копирование ссылки. В статье проверить словарь, переходы и подсветку. На странице настроек вызвать F1 и сравнить с кнопкой вопроса у заголовка вкладки.
- `pnpm test src/design-manager/routes.test.ts src/router src/helpers/help src/stores/help-store.test.ts` сверяет 30 маршрутов, старые ссылки, доступ гостя, статьи, контекстные подсказки и историю панели.
- `pnpm exec playwright test e2e/design-help.spec.ts e2e/design-public.spec.ts --workers=2` проверяет оба дизайна в Chromium и WebKit на подменной ноде. Общую подготовку страницы и проверку ошибок см. в `e2e/support/designs.ts`.
- `pnpm exec playwright test e2e/orbit-settings.spec.ts e2e/orbit-messenger.spec.ts -g 'Справка вкладки|F1 и подсказка' --workers=2` проверяет открытие поверх окна и сохранение состояния после Escape.

## Сопоставление после входа

`pnpm exec playwright test e2e/design-media.spec.ts e2e/design-money.spec.ts e2e/design-services.spec.ts --workers=2` запускает 48 проверок в Chromium и WebKit на macOS. Тесты используют подменную ноду, локальные ответы PeerTube, имитацию IPFS и MeshCore. Внешняя ссылка перехватывается до открытия вкладки.

- В `design-media.spec.ts` проверить оба вида очереди. При воспроизведении перейти на второй трек и вернуться в каталог. При загрузке получить отказ сервера, закрыть панель, уйти из студии и вернуться. Исходный файл и введенное название должны сохраниться. После повтора дождаться завершения без публикации поста.
- В `design-money.spec.ts` проверить адрес получателя и сумму за вычетом комиссии в подтверждении и в перехваченном запросе. При отмене запросов отправки быть не должно. В тесте обозревателя дождаться страницы блока перед выбором транзакции, так как ссылка на ту же транзакцию есть и на обзорной странице.
- `pnpm exec playwright test e2e/orbit-subscriptions.spec.ts -g "Закрытый пост" --project=webkit --repeat-each=4 --workers=2` проверяет карточку платного поста при переходе из гостевой ленты к тестовому аккаунту. До оплаты должны быть видны условия подписки и скрыт текст публикации. После подтверждения проверить появление текста.
- В `design-services.spec.ts` проверить сохранение настройки мобильной раздачи при смене вкладок и возврат через историю браузера. В сервисе проверить, что диалог показывает адрес сайта без параметров, а браузеру передается полная ссылка после подтверждения. Отозвать оба решения только у тестового сервиса и повторить запрос доступа.

## Mesh и мини-приложения

- Витрина открывается по адресам `/src/designs/orbit/feed.html#/mesh?net=meshcore` и `/src/designs/orbit/feed.html#/miniapps`. В обычном браузере физические устройства недоступны.
- `pnpm exec playwright test e2e/orbit-mesh.spec.ts e2e/mesh*.spec.ts --workers=2` проверяет установку модуля, радио, каналы, обмен сообщениями, Reticulum и NomadNet. Эмуляторы находятся в `e2e/support/mock-mesh.ts`.
- `pnpm exec playwright test e2e/orbit-miniapps.spec.ts e2e/miniapp*.spec.ts --workers=2` проверяет каталог, установку по манифесту, открытие, запросы из iframe, отказ от подписи, платеж без отправки, подсказку выхода с клавиатуры, повтор после таймаута SDK и возврат.
- `pnpm test src/mini-apps src/features/mini-apps src/mesh` проверяет мост, разрешения, обработчики, отмену операций, протоколы радио и хранилища.

## Настройки и безопасность

- `pnpm exec vitest run src/features/settings src/pages/settings-page src/components/app-lock src/stores/app-lock src/b-components/app-update src/composables/use-app-preferences src/composables/use-backup-nudge` проверяет общие сценарии и интерфейс Classic.
- `pnpm exec playwright test e2e/orbit-settings.spec.ts e2e/app-lock.spec.ts e2e/header-layout.spec.ts e2e/orbit-notifications.spec.ts --workers=2` запускает Chromium и WebKit. Использовать подменную ноду. В тесте Orbit браузер создает отдельное хранилище для вымышленного аккаунта. Витрина сама не восстанавливает сеанс и не открывает сейф.
- В витрине `/src/designs/orbit/feed.html#/settings` гость видит кнопку входа. С тестовым аккаунтом проверить ширину 360 и 1360, видимость активной вкладки, кнопку "Назад", контрастность, ограничение мобильной раздачи, отмену очистки и старую ссылку `?tab=diagnostics`.
- В окне 360x640 и на компьютере проверить создание PIN и графического ключа, быстрый повтор жеста, блокировку с открытым ключом и повторный вход. При включении пароля-фразы сначала ввести неверные слова. После появления предупреждения кнопка "Проверить" должна остаться видимой. Исправить слова, задать пароль-фразу, затем снять ее с подтверждением.
- В имитации Tauri проверить, что после отказа от включения Tor переключатель остается выключенным и команда запуска не уходит. Из панели IPFS открыть "Мои файлы" и убедиться, что окно управления закрылось.
- Перед открытием переключателя повторить на устройствах запуск с существующим сейфом, смену аккаунта, восстановление доступа, перекрытие других окон замком и системную кнопку Back. На устройствах проверить уведомления, переключение Tor и IPFS, обновление модулей, перенос загрузок, автозапуск и установку обновлений.

## Обозреватель блокчейна

- `pnpm exec vitest run src/features/explorer src/pages/block-explorer-page src/composables/use-block-explorer src/helpers/explorer src/b-components/chain-info src/stores/chain-info src/services/network-map src/stores/network-map` проверяет обработку данных, поиск, историю, статистику и компоненты Classic.
- `pnpm exec playwright test e2e/orbit-explorer.spec.ts e2e/explorer-stats.spec.ts --workers=1` проверяет оба режима, поиск и поздние ответы, догрузку, смену блока, графики, клавиатуру, исходный JSON и повтор при ошибке. Тестовые ответы ноды заданы локально. Переходы из кошелька, уведомлений, поиска и постов проверяются в соответствующих наборах Orbit.
- `pnpm exec playwright test e2e/chain-info.spec.ts e2e/explorer-network.spec.ts e2e/explorer-network-map.spec.ts --workers=1` проверяет вложенные карточки и возврат, запуск сбора вручную, фильтры, выбор ноды, схему и карту на тестовых данных. В `e2e/orbit-explorer.spec.ts` также проверяются кошельки, QR-код, повтор догрузки и смена адреса. В `e2e/explorer-stats.spec.ts` проверяется управление тепловой картой с клавиатуры.

## Деньги и платные подписки

- `pnpm exec playwright test e2e/orbit-subscriptions.spec.ts e2e/orbit-profile.spec.ts e2e/orbit-wallet.spec.ts e2e/orbit-payment.spec.ts e2e/orbit-notifications.spec.ts --workers=2` проверяет начисления, доступ к посту, профиль, продление, комиссию, смену аккаунта и действия автора в Chromium и WebKit.
- `pnpm test paid-subscription monetization-page account-settings pinned-posts-store use-post-restriction` проверяет Classic, расчет сроков, фильтрацию платежей, сохранение настроек и защиту от повторной отправки.
- `pnpm exec playwright test e2e/orbit-payment.spec.ts e2e/orbit-wallet.spec.ts e2e/wallet-history.spec.ts e2e/orbit-actions.spec.ts e2e/orbit-asides.spec.ts e2e/boost.spec.ts --workers=2` проверяет оба дизайна, выбор адреса, отмену, подтверждение и повтор, смену аккаунта, чаевые и продвижение. Все платежи перехватывает Playwright.
- `pnpm test src/features/money src/blockchain/core/transactions src/blockchain/core/actions src/b-components/boost` проверяет комиссию, сборку и подпись, повторный выбор входов, отказ ноды, неизвестный результат и блокировку повторной отправки.
- `pnpm exec playwright test e2e/orbit-wallet.spec.ts e2e/orbit-limits.spec.ts e2e/wallet-history.spec.ts e2e/wallet-buy.spec.ts --workers=2` проверяет кошельки, адреса, историю и покупку в Chromium и WebKit. Нода, котировки и буфер обмена в сценариях Orbit подменены. Биржи проверяются по адресу перехода без реальной оплаты.

## Мессенджер и звонки

- `pnpm exec playwright test e2e/orbit-calls.spec.ts e2e/orbit-limits.spec.ts --workers=2` проверяет вызовы без звука, журнал, разрешения, маршруты, переключение режима чата, перемещение и размер виджета, выбор лимитов по адресу, обновление, выход и переход в кошелек.
- `pnpm test audio-call src/features/messenger/calls messenger-window src/features/money src/locales` проверяет хранение вызовов, восстановление, звук и оповещения с подменами, размер окна, обработку ответа ноды и переводы.
- `pnpm exec playwright test e2e/orbit-chat-tools.spec.ts e2e/messenger-{archive,groups,channels,mentions,screen}.spec.ts e2e/share-to-chat.spec.ts --workers=2` проверяет группы, каналы, фильтры, обмен и архив. Для проверки экспорта тест распаковывает ZIP и читает Markdown.
- `pnpm test src/features/messenger src/b-components/messenger src/pages/settings-page` проверяет общую логику и сохранение поведения Classic.
- `pnpm exec playwright test e2e/orbit-messenger.spec.ts e2e/messenger-{chat-search,list-marks,message-search,screen,pins,history,channels}.spec.ts --workers=2` проверяет списки, поиск и действия в обоих дизайнах. Серверы подменены.
- `pnpm test src/features/messenger/list src/features/messenger/lib/direct-invites.test.ts src/features/messenger/store src/b-components/messenger/components` проверяет общую логику, список, смену владельца, повторные приглашения и блокировки.

## Файлы и медиа

- `pnpm exec playwright test e2e/orbit-files.spec.ts e2e/my-files-permanent-link.spec.ts e2e/orbit-search.spec.ts --workers=2` проверяет постоянные ссылки в обоих дизайнах, публикацию и управление раздачей в Orbit, открытие ссылок из поиска, гостевой режим и запрет под Tor.
- `pnpm test ipfs ipns my-files` проверяет модуль, файлы, безопасное открытие ссылок, статусы сервиса, смену аккаунта и подписи IPNS.
- `pnpm exec playwright test e2e/orbit-studio.spec.ts e2e/media-studio.spec.ts e2e/video-studio.spec.ts --workers=2` проверяет студию в обоих дизайнах. В Orbit дополнительно проверяются скрытие и возврат очереди после ошибки, смена аккаунта и выбор из нескольких постов с одним видео.
- `pnpm test src/stores/video-uploads src/pages/my-videos-page src/features/media/studio src/b-components/video-studio` проверяет загрузку, обложки, публикацию, проверку автора, квоты, объединение источников, статистику и действия в Classic.
- `pnpm exec playwright test e2e/orbit-downloads.spec.ts e2e/offline-video.spec.ts e2e/offline-video-queue.spec.ts --workers=2` проверяет скачивание в обоих дизайнах с подменными нодой и PeerTube. В Orbit звук тестового плеера отключен. Для проверки удаления используются только тестовые профили.
- `pnpm test src/stores/offline-videos src/features/media/offline src/features/media/use-offline-download src/services/offline-video src/b-components/offline-video` проверяет очередь, фоновое восстановление, общий файл нескольких аккаунтов, подписи и сохранение файла.
- `pnpm exec playwright test e2e/orbit-author-media.spec.ts e2e/profile-videos.spec.ts --workers=2` проверяет вкладки и фильтры в обоих дизайнах. Для Orbit также проверяются права на плейлисты, рекомендации, возврат из очереди и смена аккаунта при медленной загрузке мини-плеера.
- `pnpm exec playwright test e2e/orbit-collections.spec.ts e2e/my-collections.spec.ts --workers=2` проверяет страницы и редакторы обоих дизайнов. Для Orbit дополнительно проверяются старые ссылки, права гостя, пропуск недоступных записей, очередь из нескольких страниц и конфликт при сохранении.
- `pnpm test src/features/media/collections src/services/media-library src/stores/collections-store.test.ts src/pages/my-collections-page` проверяет объединение личных списков, порядок, подтверждение транзакций и действия в меню.
- `pnpm exec playwright test e2e/orbit-catalog.spec.ts --workers=2` проверяет вкладки, поиск и режимы разделов, окно ролика, очередь, повтор и переходы между треками и видеопостами. Тестовые медиа воспроизводятся с отключенным звуком.
- `pnpm exec playwright test e2e/orbit-album.spec.ts e2e/post-audios.spec.ts e2e/media-sections.spec.ts --workers=2` проверяет альбомы, очередь и переходы в обоих дизайнах с подменными нодой и сервером PeerTube.
- `pnpm test src/features/media src/services/media src/b-components/content/video-player src/b-components/content/post-card/components/post-audios src/stores/playback-queue-store.test.ts` проверяет работу плеера, отмену попыток, выбор качества, жесты, приоритет перемотки, P2P, фон и очередь.
- `pnpm exec playwright test e2e/orbit-player.spec.ts e2e/video-player.spec.ts e2e/video-controls.spec.ts e2e/video-sources.spec.ts e2e/video-close-while-loading.spec.ts e2e/video-portrait.spec.ts e2e/video-codec.spec.ts e2e/video-pip.spec.ts --workers=2` проверяет оба интерфейса с подменной нодой и локальными файлами.

## Лента, профили, уведомления и редактор

- `pnpm exec playwright test e2e/orbit-feed.spec.ts e2e/orbit-post.spec.ts e2e/category-filters.spec.ts e2e/feed-language.spec.ts --workers=2` проверяет ленту, пост и обсуждение на подменной ноде в Chromium и WebKit.
- `pnpm exec playwright test e2e/orbit-card.spec.ts e2e/article-reading.spec.ts e2e/post-links.spec.ts e2e/post-youtube-card.spec.ts --workers=2` проверяет статьи, галерею, выбор скачиваемого кадра, превью, смену аккаунта, избранное и доступ к опросу.
- `pnpm exec playwright test e2e/orbit-discussion.spec.ts --workers=2` проверяет ввод, восстановление черновика, вложения, повтор после ошибки, ветки ответов, правку, удаление, оценки, лимиты и смену аккаунта. Успешные транзакции имитируются только в Playwright.
- `pnpm exec playwright test e2e/orbit-actions.spec.ts e2e/rating-hold.spec.ts e2e/my-collections.spec.ts e2e/share-to-chat.spec.ts e2e/profile-pinned-search.spec.ts --workers=2` проверяет действия в Orbit и связанные сценарии Classic.
- `pnpm exec playwright test e2e/orbit-asides.spec.ts e2e/boost.spec.ts e2e/profile-mobile.spec.ts e2e/miniapp-exit.spec.ts --workers=2` проверяет полку, панели, ответы, подписки, продвижение и переходы в чат и мини-приложения.
- `pnpm exec playwright test e2e/orbit-profile.spec.ts e2e/profile-*.spec.ts e2e/followers-search.spec.ts e2e/relations.spec.ts --workers=2` проверяет оба интерфейса, списки людей, закрепление, поиск, догрузку, запоздалые ответы, состояния регистрации и смену аккаунта.
- `pnpm exec playwright test e2e/orbit-edit-profile.spec.ts e2e/profile-mobile.spec.ts e2e/relations.spec.ts --workers=2` проверяет редактирование, счетчик, адреса для пожертвований, аватар, повтор после ошибки, запоздалые ответы и смену аккаунта.
- `pnpm exec playwright test e2e/orbit-search.spec.ts e2e/search-account-by-key.spec.ts e2e/mobile-nav.spec.ts e2e/block-explorer.spec.ts --workers=2` проверяет подсказки и переходы, историю, клавиатуру, поиск по ключу, теги, догрузку, повтор, запоздалые ответы, меню и просмотр IPFS. Нода, IPFS и приложение каталога подменены.
- `pnpm exec playwright test e2e/orbit-top.spec.ts e2e/top-accounts.spec.ts --workers=2` проверяет топ в обоих дизайнах, места, догрузку, задержку имен, повтор после ошибок, подписки, разблокировку, смену аккаунта и возврат из профиля.
- `pnpm exec playwright test e2e/orbit-notifications.spec.ts e2e/notifications.spec.ts --workers=2` проверяет уведомления и ожидающие операции, переходы, фильтры, прочтение, ответы, оценки, клавиатуру, смену аккаунта и восстановление сети.
- `pnpm exec playwright test e2e/orbit-composer.spec.ts e2e/orbit-actions.spec.ts e2e/orbit-profile.spec.ts --workers=2` проверяет оба режима редактора Orbit, черновики, теги, опрос, статью, вложения, правку, расширенный репост и отложенную публикацию.
- `pnpm exec playwright test e2e/profile-own.spec.ts e2e/post-composer.spec.ts e2e/composer-images.spec.ts e2e/composer-tags.spec.ts e2e/post-confirmation.spec.ts e2e/post-audios.spec.ts e2e/video-studio.spec.ts --workers=2` проверяет Classic, черновики, редактор статей, вложения, публикацию и возврат из редактора.
- `pnpm test src/features/posts src/b-components/content/post-composer src/helpers/common/resize-image src/helpers/common/image-metadata` проверяет общую логику публикаций, подготовку изображений и блокировку полей Classic.

## Оболочка и совместимость

- `pnpm exec playwright test e2e/orbit-shell.spec.ts --workers=2` проверяет ширину, клавиатуру, меню, поворот, фокус поиска, переходы, возврат наверх и изоляцию истории. Клавиатура, вырезы и Back имитируются в браузере.
- `pnpm exec playwright test e2e/header-layout.spec.ts e2e/notifications.spec.ts e2e/comments-images.spec.ts e2e/comments-mobile-layout.spec.ts e2e/comments-long-collapse.spec.ts e2e/comments-order.spec.ts --workers=1` проверяет затронутые разделы Classic.
- `pnpm exec playwright test e2e/orbit-preview.spec.ts --workers=2` проверяет витрину в Chromium и WebKit при ширине 320, 390, 820, 1024 и 1440. Отдельные сценарии проверяют диалог, обработчик Android Back, возврат фокуса, клавиатуру, контраст и смену языка.
- `pnpm test src/designs/orbit src/services/layers src/components/ui-core` проверяет вложенные окна, обязательное подтверждение и общие механизмы слоев.
- `pnpm exec playwright test e2e/orbit-preview.spec.ts e2e/design-dialogs.spec.ts e2e/category-filters.spec.ts e2e/page-width-window.spec.ts e2e/feed-mobile-layout.spec.ts e2e/app-lock.spec.ts e2e/post-composer.spec.ts --workers=1` проверяет первый этап в Chromium и WebKit.
- `pnpm exec playwright test e2e/messenger-sync-journal.spec.ts e2e/messenger-photo-metadata.spec.ts e2e/explorer-stats.spec.ts --workers=1` запускает проверки перенесенных модулей с подменными ответами. Тест диалогов вызывает обработчик Android Back внутри браузера. Аппаратную кнопку проверяем отдельно.
