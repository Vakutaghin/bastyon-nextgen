# Bastyon NextGen и Barteron NextGen

Основной репозиторий обоих продуктов. Клиент Bastyon, его справка, тесты и нативные проекты находятся в [apps/bastyon](apps/bastyon/). Веб, Tauri и Android маркетплейса находятся в [apps/barteron](apps/barteron/README.md). Общий интерфейс и данные продукта находятся в [packages/barteron](packages/barteron/README.md). Оба приложения используют [общие операции Pocketnet](packages/pocketnet/README.md) для сети, ключей, регистрации, фотографий, публикаций и переводов по сделкам Barteron. В обычном режиме Bastyon открывает маркетплейс через iframe. В разработке и закрытой сборке можно включить [встроенный каталог](packages/barteron/README.md#предпросмотр-в-bastyon) с публикациями, черновиками, переносом данных, [личной и групповой перепиской](packages/messenger/README.md), обменом втроем и безопасной сделкой. Переключение описано в [плане](BARTERON_MIGRATION.md).

## Локальная разработка

Используйте pnpm 10.34.9 из корневого `packageManager`. Для фронтенда Bastyon в CI используется Node 20.19+, для Barteron и Capacitor 8 нужен Node 22. Установка из корня одна для обоих приложений.

```sh
pnpm install --frozen-lockfile
pnpm dev                  # Bastyon, порт 1980
VITE_BARTERON_MODE=embedded pnpm dev  # Встроенный каталог в Classic и Orbit, порт 1980
pnpm dev:orbit            # Витрина Orbit вместо обычного запуска
pnpm barteron:dev         # В другом терминале, порт 5180, тестовые данные
pnpm barteron:tauri:dev   # Отдельное окно, порт 5181
```

| Команда из корня | Результат |
| --- | --- |
| `pnpm check:boundaries` | Проверка импортов и разрешения Vue в обоих приложениях |
| `pnpm check:release` | Сверить версии, идентификаторы, канал Latest и разные сертификаты Android |
| `VITE_BARTERON_MODE=embedded pnpm build` | Закрытая веб-сборка Bastyon, встроенный каталог Classic и Orbit |
| `BARTERON_STAND=test pnpm barteron:build:web` | Тестовый сайт в `apps/barteron/dist-stand/` |
| `pnpm check:all` | Проверки фронтенда и веб-сборки обоих продуктов без E2E |
| `pnpm build` | Веб-клиент Bastyon в `apps/bastyon/dist/` |
| `pnpm barteron:check` | Типы, ESLint, Prettier и Vitest Barteron |
| `pnpm barteron:test:e2e` | Playwright Barteron на тестовой сети в памяти |
| `pnpm barteron:build:web` | Сайт с PHP и превью в `apps/barteron/dist/` |
| `pnpm barteron:build:desktop` | Интерфейс Tauri в `apps/barteron/dist-native/tauri/` |
| `pnpm barteron:build:android` | Интерфейс в `apps/barteron/dist-native/capacitor/` и синхронизация Android |

Команды Bastyon из корня передают аргументы в `apps/bastyon`. Например, `pnpm test src/helpers/api` и `pnpm test:e2e e2e/design-services.spec.ts`. Для прямого вызова инструмента используйте `pnpm --filter bst exec <команда>` или `pnpm --filter barteron-nextgen exec <команда>`. Запускайте Cargo из `apps/bastyon/src-tauri` или `apps/barteron/src-tauri`, чтобы он прочитал настройки нужного проекта.

При переносе локальной установки переместите свои файлы окружения Bastyon из корня в `apps/bastyon/`. Локальные настройки Android находятся в `apps/bastyon/android/local.properties`. После установки зависимостей выполните `pnpm cap:build:android` или `pnpm cap:build:ios` на Node 22 перед открытием проекта в IDE.

Зависимости добавляйте в пакет потребителя. Обновляйте только корневой `pnpm-lock.yaml`. Для сборки установщиков см. [инструкцию приложения](apps/barteron/README.md). Команды выше ничего не публикуют.

Для веб-сборки Bastyon `glob` 11 должен использовать совместимый `minimatch` 10. Без точечного правила в `pnpm.overrides` общий диапазон допускал 11, и Workbox записывал пустой кеш. Сборка проверяет наличие стартовой страницы и WASM кошелька в кеше.

## Выкладка

Отправка изменений в этот репозиторий не обновляет сайты Barteron. Шаблоны выключены до отдельной передачи каждого сайта по [инструкции](apps/barteron/LAUNCH.md). Подробности, границы ответственности и контрольные суммы приведены в [отчете о переносе](docs/barteron/import-2026-12-20.md).

Выпуск Bastyon использует тег `vX.Y.Z` и GitHub Latest. Перед созданием черновика проверяются тег, версии и настройки приложения. В [release.yml](.github/workflows/release.yml) явно задан `VITE_BARTERON_MODE=iframe`. Для закрытой проверки передайте `VITE_BARTERON_MODE=embedded` в сборку нужного клиента. Встроенный интерфейс обновляется вместе с Bastyon. Для отката установленной версии соберите исправление с большим номером и прежним ключом, выбрав iframe. Не удаляйте пользовательские данные.

У отдельного Barteron своя версия и публикация на Яндекс Диске. Для его метки зарезервирован префикс `barteron-v`. Метка ничего не публикует. Проверка конкретного канала из корня выполняется командой `node scripts/check-release.mjs bastyon v0.47.0` или `node scripts/check-release.mjs barteron barteron-v2.0.2`. Подставляйте версию соответствующего приложения. [Пробный прогон и ограничения](docs/barteron/rehearsal.md).
