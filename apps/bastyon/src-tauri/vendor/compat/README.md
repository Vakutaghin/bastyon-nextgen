# Совместимость Reticulum и LXMF

20.12.2026. Рабочая копия 0.45.0 поверх `ac16880f`, macOS 15.5 arm64, Rust 1.100.1, Python 3.12.13, RNS 1.5.4, LXMF 1.1.1. Только локальный TCP и временные профили.

**Решение - оставить текущие версии и обе подмены в [Cargo.toml](../../Cargo.toml).** Обновление ломает сборку Windows, подтверждение доставки и прием сообщений по ссылке. Ограничение распаковки ответа тоже отличается.

| Зависимость | [Сборка приложения](../../crates/bastyon-rns/Cargo.toml) | Кандидат с crates.io |
|---|---|---|
| lxmf-rs и lxmf-core | 0.1.7, [e84fe34](https://github.com/lelloman/lxmf-rs/tree/e84fe344719c4b47aea2f300747b8c943fa1bbd0) | [0.3.1](https://crates.io/crates/lxmf-rs/0.3.1/dependencies) |
| rns-net | [0.5.10 с правками](../rns-net/VENDORED.md) | [0.13.0](https://github.com/lelloman/rns-rs/tree/9aa6de76b6bc5a67042f892af4481f6d8572d554/rns-net) |
| rns-core | 0.1.13 | 0.8.0 |
| rns-crypto | [0.1.8 с правкой](../rns-crypto/VENDORED.md) | [0.2.2](https://github.com/lelloman/rns-rs/tree/32f697056661fbf7cf3f71db907cc313b69a677d/rns-crypto) |

Обе версии lxmf-rs требуют точного совпадения версий RNS. В [основной ветке lxmf-rs на дату проверки](https://github.com/lelloman/lxmf-rs/blob/2b95634f1f8b205d309f644c6c12788c9213df70/Cargo.toml) те же ограничения, что у 0.3.1. Более свежий rns-net 0.16.0 с этой связкой не разрешается напрямую. Для него сверяли только исходники. В копии workspace Cargo разрешил комплект 0.3.1 без дублирования RNS.

## Результаты

| Проверка | Текущая сборка | Кандидат |
|---|---|---|
| Тесты bastyon-rns | 12/12, еще два с Python отдельно | Сразу 12 ошибок компиляции. После адаптации API 12/12 |
| Windows x86_64 GNU с macOS | Прошли проверка bastyon-rns и сборка bastyon-mesh.exe, PE32+ x86-64 | 189 ошибок компиляции в rns-net, в том числе импорты std::os::fd, std::os::unix и termios |
| Файлы NomadNet от Python | 2/2 | 2/2 после адаптации API. Маленький файл, 200000 байт с прогрессом, прежний формат и отказ страницей |
| Обмен LXMF с Python | 2/2. Вложения, lxm://, узел доставки, страницы и форма NomadNet, отправка после перезапуска. До подтверждения хранения на узле одна копия, после следующей синхронизации ноль | 0/2. Python получил прямое сообщение, Rust не показал доставку за 40 секунд. С отдельным обработчиком подтверждений 0/2 уже на приеме lxm:// от Python, ошибка rns_paper_not_ours. До этого прошли прямой обмен и файлы по 60000 байт в обе стороны. Узел доставки, страницы и перезапуск кандидата в этом тесте не достигнуты |
| Лимиты ответа | Перед созданием приемника проверяются размеры и число частей. Общий потолок 64 МиБ, включая метаданные. При объявленных 16 байтах лимит распаковки 16 | Базовые тесты bzip2 и отказ выше заданного максимума проходят. Даже при явном лимите запроса 4118 байт и ответе ровно 4118 поле max_decompressed_size равно 67108864. Это проверка настройки приемника, фактический объем выделенной памяти не измерялся |
| rns-net на macOS | Дважды по 686/686 отдельно от workspace | После исправления сборки тестов дважды по 29/32 выбранных проверок. Прошли лимиты клиентов TCP, keepalive протокола RNS и подтверждение ресурса. Три сбоя в проверках флагов сокета и скорости порта |
| rns-crypto | Дважды по 49/49 | 114/114. Неверный открытый ключ возвращает ошибку, тест test_ed25519_invalid_public_key_bytes_return_error прошел |

Запуска на Windows и проверки MSVC в этой сверке не было. В 0.13.0 bzip2-sys и встроенная SQLite требуют проверки C-сборки на целевых платформах. Результаты на macOS не подтверждают сборку Android.

## Что передать авторам

1. **rns-rs, Windows.** Отделить Unix-интерфейсы, добавить переносимый TCP и перечисление адаптеров AutoInterface. В 0.13.0 Unix-дескрипторы используются уже в listen и цикле событий. Переноса только изменений serial.rs недостаточно. Минимальная проверка - cargo check под Windows с обычными возможностями rns-net.
2. **rns-rs, ответы на запросы.** [Проверка лимита](budget.patch) дополняет штатный тест корректного ответа. Ограничить распаковку остатком объема для всех сегментов, учесть метаданные, проверять размер до выделения таблицы частей. Сохранить понятный отказ и возможность следующего запроса. При переходе в Bastyon использовать send_request_with_max_response_size и обрабатывать RequestFailure::ResponseTooLarge. У обычного send_request предел запроса отключен.
3. **rns-rs, macOS.** Проверять логическое значение TCP_NODELAY и SO_KEEPALIVE, на Darwin вернулись 4 и 8. Ожидать 460800 и 921600 только там, где их поддерживает реализация. В [0.16.0](https://github.com/lelloman/rns-rs/tree/cfd7b111bda49adc0a9bf6064cb5e8db0625d182/rns-net/src) уже исправлены импорт Backbone, имя port и освобождение дескриптора через OwnedFd. Не предлагать эти исправления повторно.
4. **rns-rs, публикация тестов.** В пакетах 0.13.0 и 0.2.2 include_str! ссылается на файлы за пределами архива. Включать документацию и фикстуру в соответствующий пакет либо перенести зависимые проверки на уровень репозитория.
5. **lxmf-rs, пример миграции.** Описать переход на delivery_callback и failed_callback. В 0.3.1 process_outbound_with удаляет завершенные записи до нашего poll_outbound. Это несовместимость адаптера Bastyon. При миграции отдельно проверить очистку tracked, повтор и отказ. Для lxm:// приложить сценарий из python_peer и сначала локализовать причину в интеграции. Ошибка библиотеки пока не доказана.

Исправления подтверждения ресурса, keepalive RNS и обработки некорректного ключа уже есть в проверенном комплекте. Внешних публикаций не было.

## Повторение проверки

Файлы patch предназначены только для одноразовых копий. В частности, callback.patch проверяет гипотезу о пропавшем статусе, без полной обработки ошибок и очистки очереди. Команды ниже выполнять из корня проекта в одной оболочке. Первичная установка требует доступа к реестрам. Для повторных запусков использовать подготовленный кеш и cargo --offline. Проверки кандидата с ожидаемыми ошибками выполнять отдельно, без set -e.

```sh
D="$PWD/src-tauri/vendor/compat"
T=$(mktemp -d)
export CARGO_TARGET_DIR="$T/target" TMPDIR="$T"
uv venv --python 3.12 "$T/py"
export RNS_PYTHON="$T/py/bin/python"
uv pip install --python "$RNS_PYTHON" rns==1.5.4 lxmf==1.1.1
export RNS_PEER_PY="$PWD/src-tauri/crates/bastyon-rns/tests/peer.py"
"$RNS_PYTHON" -c 'import RNS, LXMF'
test -f "$RNS_PEER_PY"
mesh_peer_pair() (
  cd "$1" || exit 1
  export RNS_TEST_DIR="$(mktemp -d "$T/peer.XXXXXXXX")"
  cargo test --offline --locked -p bastyon-rns --lib \
    --config 'profile.test.package.lxmf-core.opt-level=2' \
    --config 'profile.test.package.lxmf-rs.opt-level=2' \
    --config 'profile.test.package.sha2.opt-level=2' \
    --config 'profile.test.package.digest.opt-level=2' \
    python_ -- --ignored --nocapture --test-threads=1
)
(cd src-tauri && cargo test --locked -p bastyon-rns --lib)
(cd src-tauri && cargo build --locked -p bastyon-mesh --target x86_64-pc-windows-gnu)
mesh_peer_pair src-tauri
mesh_peer_pair src-tauri
```

Нужны установленная цель Windows GNU и MinGW. Убедиться, что в каждом прогоне реально стартовали два теста с Python. Вывод skipped означает пропуск. Оставлять логи с данными временных профилей только внутри стенда.

```sh
cp -R src-tauri/crates/bastyon-rns "$T/node"
cp src-tauri/Cargo.lock "$T/node/"
(cd "$T/node" && git apply "$D/versions.patch")
(cd "$T/node" && cargo test --lib --no-run)
(cd "$T/node" && cargo check --lib --target x86_64-pc-windows-gnu)
(cd "$T/node" && git apply "$D/api.patch" && cargo test --locked --lib)
mesh_peer_pair "$T/node"
mesh_peer_pair "$T/node"
(cd "$T/node" && git apply "$D/callback.patch" && cargo test --locked --lib)
mesh_peer_pair "$T/node"
mesh_peer_pair "$T/node"
```

Для проверки самого rns-net использовать распакованный Cargo исходник после сборки кандидата и недостающий файл из того же коммита. Сначала прогнать выборку, затем добавить только проверку поля приемника.

```sh
cp -R "${CARGO_HOME:-$HOME/.cargo}"/registry/src/index.crates.io-*/rns-net-0.13.0 "$T/net"
mkdir -p "$T/docs"
curl -fsS https://raw.githubusercontent.com/lelloman/rns-rs/9aa6de76b6bc5a67042f892af4481f6d8572d554/docs/interface-discovery.md -o "$T/docs/interface-discovery.md"
(cd "$T/net" && git apply "$D/macos-tests.patch")
(cd "$T/net" && cargo test --locked --lib -- response_resource compressor:: \
  test_corrupt_compressed max_connections config_baud_rates accepted_sockets_get_keepalive \
  multiple_clients keepalive responder_acknowledges_ff_probe test_resource_proof_is_raw_proof_packet \
  interface::tcp::tests::socket_options --test-threads=1)
(cd "$T/net" && git apply "$D/budget.patch" && cargo test --locked --lib response_resource_at_exact_declared_size_limit_is_accepted)
```

Для rns-crypto 0.2.2 аналогично скопировать пакет в `$T/crypto`, положить [тестовую фикстуру](https://raw.githubusercontent.com/lelloman/rns-rs/32f697056661fbf7cf3f71db907cc313b69a677d/tests/fixtures/crypto/local_ratchet_1_5_6.json) в `$T/tests/fixtures/crypto/local_ratchet_1_5_6.json` и запустить `cargo test --locked --lib` из копии. После проверки удалить созданный временный каталог и вернуть прежние переменные окружения.
