/**
 * Константы для хранилища
 */

/**
 * Ключ для хранения мнемоники в localStorage/sessionStorage
 */
export const MNEMONIC_STORAGE_KEY = 'BST_MNEMONIC'

/**
 * Ключ для хранения адреса пользователя
 */
export const USER_ADDRESS_STORAGE_KEY = 'BST_USER_ADDRESS'

/**
 * Ключ для флага "был авторизован"
 */
export const WAS_LOGGED_KEY = 'BST_WAS_LOGGED'

/**
 * Ключ для device fingerprint
 */
export const DEVICE_FINGERPRINT_KEY = 'BST_DEVICE_FINGERPRINT'

/**
 * Конверт сейфа (P0-1): обёрнутый секрет S + метаданные режима (device/passphrase).
 * Хранится открытым — шифротекст бесполезен без device-ключа (IndexedDB) или passphrase.
 * См. src/blockchain/storage/vault/crypto-vault.ts.
 */
export const VAULT_ENVELOPE_KEY = 'BST_VAULT'
/** Байт-в-байт зеркало BST_VAULT — фолбэк при повреждении первичного конверта. */
export const VAULT_ENVELOPE_BACKUP_KEY = 'BST_VAULT_BACKUP'
/** Транзиентный маркер незавершённой миграции/enable/disable passphrase (crash-safety). */
export const VAULT_MIGRATION_KEY = 'BST_VAULT_MIGRATION'
/** Транзиентный счётчик неверных попыток passphrase (троттлинг; не секрет). */
export const VAULT_ATTEMPTS_KEY = 'BST_VAULT_ATTEMPTS'

/**
 * Замок приложения: вид кода (пин-код или графический ключ), проверочная
 * подпись кода под секретом сейфа и время до автоблокировки. Сам код нигде не
 * хранится. См. src/helpers/app-lock/app-lock-config.ts.
 */
export const APP_LOCK_KEY = 'BST_APP_LOCK'
/** Счётчик неверных попыток кода замка и пауза после них (не секрет). */
export const APP_LOCK_ATTEMPTS_KEY = 'BST_APP_LOCK_ATTEMPTS'

/** Префикс пинов ключей собеседников мессенджера (TOFU): `BST_MSG_KEYPINS_<ownAddress>`. */
export { KEY_PINS_PREFIX as MESSENGER_KEY_PINS_PREFIX } from '@nextgen/messenger/key-pinning'
/** Список диалогов с прошлого запуска (с превью сообщений): `BST_MSG_DIALOGS_<ownAddress>`. */
export const MESSENGER_DIALOGS_PREFIX = 'BST_MSG_DIALOGS_'
/** Каналы в мессенджере и последние посты в них: `BST_MSG_CHANNELS_<ownAddress>`. */
export const MESSENGER_CHANNELS_PREFIX = 'BST_MSG_CHANNELS_'
/** Фильтр входящих: правила и спрятанные люди, только на устройстве: `BST_MSG_SCREEN_<ownAddress>`. */
export const MESSENGER_SCREEN_PREFIX = 'BST_MSG_SCREEN_'
/** Личные списки видео и аудио — копия данных аккаунта Matrix: `BST_MEDIA_LIBRARY_<ownAddress>`. */
export const MEDIA_LIBRARY_PREFIX = 'BST_MEDIA_LIBRARY_'
/** Коллекции, отправленные и ещё не подтверждённые сетью: `BST_PENDING_COLLECTIONS_<ownAddress>`. */
export const PENDING_COLLECTIONS_PREFIX = 'BST_PENDING_COLLECTIONS_'
/** Личные отметки в записи, ключ включает аккаунт и идентификатор записи. */
export const AUDIO_BOOKMARKS_PREFIX = 'BST_AUDIO_BOOKMARKS_'
/** Где остановились в аудио (аудиокниги): `BST_AUDIO_POSITIONS_<ownAddress>`. */
export const AUDIO_POSITIONS_PREFIX = 'BST_AUDIO_POSITIONS_'
/** Оценки постов, ждущие отправки (несколько секунд на «передумать»): `BST_HELD_RATINGS_<ownAddress>`. */
export const HELD_RATINGS_PREFIX = 'BST_HELD_RATINGS_'
export const MESH_VIEW_PREFIX = 'BST_MESH_VIEW_'
/** Последнее подключённое mesh-радио (порт, адрес, BLE-id): `BST_MESH_DEVICE_<ownAddress>`. */
export const MESH_LAST_DEVICE_PREFIX = 'BST_MESH_DEVICE_'
/** Настройки Reticulum аккаунта (хабы, LAN, RNode, узел доставки): `BST_RNS_<ownAddress>`. */
export const RNS_CONFIG_PREFIX = 'BST_RNS_'
/**
 * Mesh-маршруты к собеседникам (проверенные записи связки «адрес Bastyon →
 * адрес LXMF»): `BST_MESH_ROUTES_<ownAddress>`.
 */
export const MESH_ROUTES_PREFIX = 'BST_MESH_ROUTES_'

/** Зашифрованные входящие радио до записи в историю. */
export const MESH_INBOX_PREFIX = 'BST_MESH_INBOX_'
/**
 * Постоянные ссылки аккаунта — свои имена IPNS (номер, куда ведёт, номер
 * записи; ключей нет): `BST_IPNS_NAMES_<ownAddress>`.
 */
export const IPNS_NAMES_PREFIX = 'BST_IPNS_NAMES_'
/** Чужие постоянные ссылки, за которыми следит аккаунт: `BST_IPNS_FOLLOW_<ownAddress>`. */
export const IPNS_FOLLOW_PREFIX = 'BST_IPNS_FOLLOW_'

/** Отметка «бэкап 12 слов проверен»: `BST_BACKUP_VERIFIED_<address>` = timestamp (мс). */
export const BACKUP_VERIFIED_PREFIX = 'BST_BACKUP_VERIFIED_'
/** Когда в последний раз показывали напоминание о бэкапе (timestamp, мс). */
export const BACKUP_NUDGED_AT_KEY = 'BST_BACKUP_NUDGED_AT'

/**
 * Пользовательские данные вне `BST_*`, которые тоже обязаны уходить при
 * выходе (аудит V14): OAuth-токены PeerTube `token_<address>_<host>`
 * (access+refresh — доступ к каналу пользователя), resume-состояние загрузок
 * `resumable_<host>_<address>_<key>`, черновик поста `bastyon_post_draft` и
 * черновики комментариев `bastyon_comment_draft:<postId>` (текст следующему
 * аккаунту на устройстве не принадлежит).
 */
export const PEERTUBE_TOKEN_PREFIX = 'token_'
export const PEERTUBE_RESUME_PREFIX = 'resumable_'
export const POST_DRAFT_KEY = 'bastyon_post_draft'
/**
 * Остальной черновик поста — в IndexedDB (settings), `<ключ>:<address>`: поля
 * (теги, опрос, видимость…) и картинки отдельно. Стираются при выходе по
 * префиксу `POST_DRAFT_KEY`, при удалении аккаунта — его ключи.
 */
export const POST_DRAFT_FIELDS_KEY = `${POST_DRAFT_KEY}_fields`
export const POST_DRAFT_IMAGES_KEY = `${POST_DRAFT_KEY}_images`
export const RECENT_POST_TAGS_PREFIX = 'bastyon_recent_post_tags:'
export const COMMENT_DRAFT_PREFIX = 'bastyon_comment_draft:'

/**
 * Ключ для громкости видео плеера
 */
export const VIDEO_PLAYER_VOLUME_KEY = 'BST_VIDEO_PLAYER_VOLUME'
/** Скорость воспроизведения — одна на все плееры приложения. */
export const PLAYBACK_RATE_KEY = 'BST_PLAYBACK_RATE'
/** Качество видео — одно на все плееры; нет ключа — «Авто». */
export const VIDEO_QUALITY_KEY = 'BST_VIDEO_QUALITY'
/** Скорость голосовых сообщений — своя, не общая с видео. */
export const VOICE_PLAYBACK_RATE_KEY = 'BST_VOICE_PLAYBACK_RATE'

/**
 * Префикс ключа для флага показа сид-фразы
 */
export const NEED_SHOW_KEY_PREFIX = 'BST_NEED_SHOW_KEY_'

/**
 * Ключ для капчи
 */
export const CAPTCHA_STORAGE_KEY = 'BST_CAPTCHA'

/**
 * Префикс ключа для хранения данных аккаунта
 */
export const ACCOUNT_STORAGE_PREFIX = 'BST_ACCOUNT_'

/**
 * Префикс ключа для хранения позиции скролла
 */
export const SCROLL_POSITION_PREFIX = 'BST_SCROLL_POSITION_'

/**
 * Ключ для хранения позиции скролла модального окна поста
 */
export const POST_MODAL_SCROLL_POSITION_KEY = 'BST_POST_MODAL_SCROLL_POSITION'

/** Префикс ключа для списка адресов кошелька (как в старом приложении: wallets2) */
export const WALLET_ADDRESSES_PREFIX = 'BST_WALLET_ADDRS_'

/** Ключ для списка дополнительных кошельков (адреса от индекса 1 и далее). Значение: JSON Record<address, string[]> */
export const ADDITIONAL_WALLETS_LIST_KEY = 'BST_ADDITIONAL_WALLETS_LIST'

/**
 * Адреса кошелька, которые 0.3.0–0.13.4 выводили из зерна мнемоники, а не из
 * приватного ключа, как прежнее приложение (wallet-addresses.ts). Баланс
 * показывает их, только если на них что-то есть. Значение: JSON Record<address, string[]>
 */
export const LEGACY_WALLETS_LIST_KEY = 'BST_LEGACY_WALLETS_LIST'

/**
 * Локальные ярлыки кошельков (только косметика). Значение: JSON
 * Record<accountAddress, Record<walletAddress, label>>. Ярлыки хранятся отдельно
 * от derivation-критичного списка адресов — на восстановление по мнемонике не
 * влияют (адреса детерминированы, ярлыки локальны и при recovery теряются).
 */
export const WALLET_LABELS_KEY = 'BST_WALLET_LABELS'

/**
 * Незавершённая регистрация: `{ nickname, address, step, timestamp }` и
 * дублирующий ник для быстрого чтения. Чистятся в clearAllUserData и при
 * удалении своего аккаунта (аудит V8/X10).
 */
export const PENDING_REGISTRATION_KEY = 'pending_registration'
export const PENDING_NICKNAME_KEY = 'pending_nickname'
