/**
 * Цели внешнего шаринга (legacy `socialshare2`). Стандартные web-intent URL —
 * открываются в новой вкладке.
 */

export interface ShareTarget {
  key: 'telegram' | 'twitter' | 'facebook' | 'reddit' | 'whatsapp'
  /** Человекочитаемое имя (бренды не переводим). */
  label: string
  /** Строит URL шаринга по ссылке на пост и тексту. */
  buildUrl: (url: string, text: string) => string
}

const enc = encodeURIComponent

export const SHARE_TARGETS: ShareTarget[] = [
  {
    key: 'telegram',
    label: 'Telegram',
    buildUrl: (url, text) => `https://t.me/share/url?url=${enc(url)}&text=${enc(text)}`,
  },
  {
    key: 'twitter',
    label: 'X / Twitter',
    buildUrl: (url, text) => `https://twitter.com/intent/tweet?url=${enc(url)}&text=${enc(text)}`,
  },
  {
    key: 'facebook',
    label: 'Facebook',
    buildUrl: (url) => `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`,
  },
  {
    key: 'reddit',
    label: 'Reddit',
    buildUrl: (url, text) => `https://www.reddit.com/submit?url=${enc(url)}&title=${enc(text)}`,
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    buildUrl: (url, text) => `https://api.whatsapp.com/send?text=${enc(`${text} ${url}`)}`,
  },
]
