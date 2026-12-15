// Проверенные аккаунты Bastyon — галочка у аватара. Список перенесён из
// старого приложения (pocketnet.gui, js/satolist.js, `self.real`; сверено
// 22.10.2026): узел признака проверки не отдаёт — в `badges` у него только
// `shark`/`moderator`, а `flags` — счётчики жалоб.

import first from './verified-p8-pk.json'
import second from './verified-pl-px.json'

export const VERIFIED_ADDRESSES: ReadonlySet<string> = new Set([...first, ...second])
