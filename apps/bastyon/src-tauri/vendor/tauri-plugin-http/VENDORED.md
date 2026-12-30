# tauri-plugin-http 2.5.6

Источник - [tauri-plugin-http 2.5.6](https://crates.io/crates/tauri-plugin-http/2.5.6)
из crates.io, SHA-256 архива
`68bef611ccbfbce67c813959c11b23c1c084d201aa94222de9eba5f9edc3f897`.
Лицензии MIT и Apache-2.0 лежат рядом. Взяты исходники Rust, нормализованный
Cargo.toml, build.rs, permissions/default.toml, api-iife.js и документация.
JS-клиент по-прежнему устанавливается через pnpm.

## Изменения Bastyon

- Для прямого входа в Matrix, проверки имени и регистрации в Tauri 2
  `src/error.rs` вызывает `src/matrix_error.rs` до сериализации ошибки.
  Обычный Display теряет цепочку ошибок и включает URL.
- Формат IPC - `matrix-send:<cause>` с необязательным суффиксом `:<os_code>`.
  Передавать только статические категории и числовой код ОС, без исходных строк.
  Прямой зависимости rustls нужна та же версия, что у reqwest.
- Минимальная версия Rust повышена до 1.83 для типов ошибок
  `HostUnreachable` и `NetworkUnreachable`.
- Логика запросов, разрешения и маршрутизация не менялись.
  CEF-проект на Tauri 3 использует свой плагин и старую диагностику.

При обновлении сверить Cargo.toml, build.rs, разрешения и зависимости.
Проверить, что hyper-util сохраняет метки `dns error` и `tcp connect error`.
Список категорий принимается в
`apps/bastyon/src/features/messenger/services/matrix-service/login-transport.ts`.
Проверки - `cargo test --workspace --lib matrix_http_tests` из
`apps/bastyon/src-tauri` и `pnpm --filter bst exec vitest run matrix-service.desktop-login`
из корня проекта.
