import { tauriInvoke, type IpfsPickedFile, type IpfsShare, type RemotePinStatus } from './bridge'

export const fileState = () => ({
  shares: [] as IpfsShare[],
  sharesAccount: '',
  remoteStatus: {} as Record<string, RemotePinStatus>,
  pinServiceConfigured: false,
  _listRevision: 0,
  _pinRevision: 0,
  _statusRevision: 0,
})

interface FileContext extends ReturnType<typeof fileState> {
  available: boolean
  torActive: boolean
  message: string | null
  showDesktopOnly(): void
  showTorBlocked(): void
  setConsent(value: 'accepted'): void
  ensureRunning(): Promise<number | null>
  pinRemote(cid: string): Promise<boolean>
  refreshPinService(): Promise<void>
  _remember(account: string, share: IpfsShare): void
}

function defineFileActions<T>(actions: T & ThisType<FileContext>) {
  return actions
}

export const fileActions = defineFileActions({
  /**
   * Выбор файлов для публикации в НАТИВНОМ диалоге на стороне Rust: пути в
   * webview не попадают (иначе XSS публиковал бы любой файл), публикуется по
   * токенам. Пусто — диалог закрыли.
   */
  async pickFiles(): Promise<IpfsPickedFile[]> {
    if (!this.available) {
      this.showDesktopOnly()
      return []
    }
    try {
      return await tauriInvoke<IpfsPickedFile[]>('ipfs_pick_files')
    } catch (e) {
      this.message = String(e)
      return []
    }
  },

  /**
   * Публикация выбранного файла в «Мои файлы» аккаунта: публично (ссылка с
   * именем) или приватно (шифртекст, ключ во фрагменте ссылки). null —
   * ошибка (см. message) или нода не поднялась.
   */
  async publish(
    account: string,
    picked: IpfsPickedFile,
    access: 'public' | 'private'
  ): Promise<IpfsShare | null> {
    // Явная публикация = согласие на локальную ноду.
    this.setConsent('accepted')
    const port = await this.ensureRunning()
    if (!port || this.torActive) return null
    try {
      const share = await tauriInvoke<IpfsShare>('ipfs_publish', {
        account,
        token: picked.token,
        private: access === 'private',
      })
      this._remember(account, share)
      if (this.pinServiceConfigured) {
        void this.pinRemote(share.cid).then((ok) => {
          if (
            this.sharesAccount !== account ||
            !this.pinServiceConfigured ||
            !this.shares.some((s) => s.cid === share.cid)
          )
            return
          this._statusRevision++
          this.remoteStatus[share.cid] = ok ? 'queued' : 'failed'
        })
      }
      return share
    } catch (e) {
      this.message = String(e)
      return null
    }
  },

  /**
   * «Раздавать дальше»: закрепить у себя чужой файл из чата — этот компьютер
   * тоже становится его источником. null — ошибка (см. message).
   */
  async seed(
    account: string,
    file: { cid: string; name: string; size: number; key?: string }
  ): Promise<IpfsShare | null> {
    this.setConsent('accepted')
    const port = await this.ensureRunning()
    if (!port || this.torActive) return null
    try {
      const share = await tauriInvoke<IpfsShare>('ipfs_seed', {
        account,
        cid: file.cid,
        name: file.name,
        size: file.size,
        key: file.key ?? null,
      })
      this._remember(account, share)
      return share
    } catch (e) {
      this.message = String(e)
      return null
    }
  },

  _remember(account: string, share: IpfsShare): void {
    if (this.sharesAccount !== account) return
    this.shares = [share, ...this.shares.filter((s) => s.cid !== share.cid)]
  },

  /** «Мои файлы» аккаунта — из реестра в Rust. */
  async loadShares(account: string): Promise<void> {
    if (!this.available || !account) return
    const revision = ++this._listRevision
    if (this.sharesAccount !== account) {
      this.shares = []
      this.sharesAccount = account
      this.remoteStatus = {}
      this._statusRevision++
    }
    const shares = await tauriInvoke<IpfsShare[]>('ipfs_shares', { account })
    if (revision === this._listRevision) this.shares = shares
  },

  /** Перестать раздавать: pin снимается у себя и на сервисе (если файл не раздаёт другой аккаунт). */
  async unshare(account: string, cid: string): Promise<void> {
    await tauriInvoke('ipfs_unshare', { account, cid })
    if (this.sharesAccount !== account) return
    this._statusRevision++
    this.shares = this.shares.filter((s) => s.cid !== cid)
    const rest = { ...this.remoteStatus }
    delete rest[cid]
    this.remoteStatus = rest
  },

  /** Где копии на удалённом сервисе. Без сервиса — пусто. */
  async refreshShareStatus(account: string): Promise<void> {
    if (!this.available || !account) return
    try {
      if (this.sharesAccount !== account || this.torActive) return
      const revision = ++this._statusRevision
      const status = await tauriInvoke<Record<string, RemotePinStatus>>('ipfs_share_status', {
        account,
      })
      if (revision === this._statusRevision) this.remoteStatus = status
    } catch {
      // сервис недоступен — статусы просто не обновились
    }
  },

  /** Аккаунт удалён с устройства: его файлы больше не раздаются. */
  async forgetAccount(account: string): Promise<void> {
    if (!this.available || !account) return
    try {
      await tauriInvoke('ipfs_forget_account', { account })
    } catch {
      // модуль не установлен — раздавать и нечего
    }
    if (this.sharesAccount === account) {
      this.shares = []
      this.sharesAccount = ''
      this._listRevision++
      this._statusRevision++
      this.remoteStatus = {}
    }
  },

  // --- удалённый pin (Ф5c, durability) ---
  async refreshPinService(): Promise<void> {
    if (!this.available) return
    const revision = ++this._pinRevision
    try {
      const configured = await tauriInvoke<boolean>('ipfs_pin_service_status')
      if (revision !== this._pinRevision) return
      this.pinServiceConfigured = configured
      if (!configured) {
        this._statusRevision++
        this.remoteStatus = {}
      }
    } catch {
      // Временный сбой не означает, что сервис отключили.
    }
  },

  /** Настроить удалённый pinning-сервис (endpoint + токен). Нужна поднятая нода. */
  async setPinService(endpoint: string, key: string): Promise<boolean> {
    if (!this.available) {
      this.showDesktopOnly()
      return false
    }
    const port = await this.ensureRunning()
    if (!port || this.torActive) return false
    try {
      await tauriInvoke('ipfs_pin_service_set', { endpoint, key })
      this._statusRevision++
      this.remoteStatus = {}
      await this.refreshPinService()

      return this.pinServiceConfigured
    } catch (e) {
      this.message = String(e)
      return false
    }
  },

  async clearPinService(): Promise<boolean> {
    if (!this.available) return false
    try {
      await tauriInvoke('ipfs_pin_service_clear')
    } catch {
      return false
    }
    this._pinRevision++
    this._statusRevision++
    this.remoteStatus = {}
    this.pinServiceConfigured = false
    return true
  },

  /** Запинить CID на удалённом сервисе (best-effort, фоном). */
  async pinRemote(cid: string): Promise<boolean> {
    if (this.torActive) return false
    try {
      await tauriInvoke('ipfs_pin_remote', { cid })
      return true
    } catch {
      return false
    }
  },
})
