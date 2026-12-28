import { bastyonAppLink } from '@nextgen/barteron/identity'
import { describe, expect, it } from 'vitest'
import { resolveDeepLink } from './deep-link'

const TXID = 'a'.repeat(64)
const COMMENT = 'b'.repeat(64)

describe('resolveDeepLink — посты', () => {
  it('коллекция: bastyon://collection?c=<txid> и ссылка bastyon.com', () => {
    expect(resolveDeepLink(`bastyon://collection?c=${TXID}`)).toBe(`/collection/${TXID}`)
    expect(resolveDeepLink(`https://bastyon.com/collection?c=${TXID.toUpperCase()}`)).toBe(
      `/collection/${TXID}`
    )
    expect(resolveDeepLink('bastyon://collection?c=bad')).toBe('/')
    expect(resolveDeepLink('bastyon://video/playlists')).toBe('/video/playlists')
  })

  it('bastyon://post?s=<txid>', () => {
    expect(resolveDeepLink(`bastyon://post?s=${TXID}`)).toBe(`/post/${TXID}`)
  })

  it('комментарий доезжает параметром', () => {
    expect(resolveDeepLink(`bastyon://post?s=${TXID}&c=${COMMENT}`)).toBe(
      `/post/${TXID}?commentid=${COMMENT}`
    )
  })

  it('«Поделиться» комментарием из прежнего клиента: commentid и ветка parentid', () => {
    const parent = 'c'.repeat(64)
    expect(
      resolveDeepLink(`https://bastyon.com/post?s=${TXID}&commentid=${COMMENT}&parentid=${parent}`)
    ).toBe(`/post/${TXID}?commentid=${COMMENT}&parentid=${parent}`)
  })

  it('видео-ссылка index?v=', () => {
    expect(resolveDeepLink(`bastyon://index?v=${TXID}`)).toBe(`/post/${TXID}`)
  })

  it('битый txid ведёт в ленту, а не на страницу мусорного поста', () => {
    expect(resolveDeepLink('bastyon://post?s=not-a-txid')).toBe('/')
  })

  it('https-ссылка на bastyon.com разбирается так же', () => {
    expect(resolveDeepLink(`https://bastyon.com/post?s=${TXID}`)).toBe(`/post/${TXID}`)
  })
})

describe('resolveDeepLink — профили', () => {
  it('bastyon://<ник>', () => {
    expect(resolveDeepLink('bastyon://alice')).toBe('/alice')
  })

  it('profile?address=', () => {
    expect(resolveDeepLink('bastyon://profile?address=PR7srzZt4EfcNb3s27grgmiG8aB9vYNV82')).toBe(
      '/PR7srzZt4EfcNb3s27grgmiG8aB9vYNV82'
    )
  })

  it('author?address= — так на автора ссылается прежний клиент', () => {
    expect(
      resolveDeepLink('https://bastyon.com/author?address=PR7srzZt4EfcNb3s27grgmiG8aB9vYNV82')
    ).toBe('/PR7srzZt4EfcNb3s27grgmiG8aB9vYNV82')
  })

  it('pocketnet:// — историческая схема, тоже наша', () => {
    expect(resolveDeepLink('pocketnet://bob')).toBe('/bob')
  })

  it('web+bastyon:// — форма для PWA', () => {
    expect(resolveDeepLink('web+bastyon://bob')).toBe('/bob')
  })
})

describe('resolveDeepLink — мини-приложения', () => {
  it('application?id=', () => {
    expect(resolveDeepLink('bastyon://application?id=barteron.pocketnet.app')).toBe(
      '/app/barteron.pocketnet.app'
    )
  })

  it('вложенный путь приходит hex-кодированным (legacy)', () => {
    // hex('offers/42')
    const hex = Buffer.from('offers/42', 'utf8').toString('hex')
    expect(resolveDeepLink(`bastyon://application?id=demo.app&p=${hex}`)).toBe(
      '/app/demo.app/offers/42'
    )
  })

  it('битый hex не ломает переход', () => {
    expect(resolveDeepLink('bastyon://application?id=demo.app&p=zz')).toBe('/app/demo.app')
  })
})

describe('resolveDeepLink — перевод из чата прежнего клиента', () => {
  it('i?stx=<txid> открывает транзакцию в эксплорере', () => {
    const upper = TXID.toUpperCase()
    expect(resolveDeepLink(`bastyon://i?stx=${upper}&node=1.pocketnet.app:8899`)).toBe(
      `/explorer/tx/${TXID}`
    )
    expect(resolveDeepLink(`bastyon://transactionview?stx=${TXID}`)).toBe(`/explorer/tx/${TXID}`)
    expect(resolveDeepLink(`pocketnet://i?stx=${TXID}`)).toBe(`/explorer/tx/${TXID}`)
  })

  it('битый txid ведёт на главную', () => {
    expect(resolveDeepLink('bastyon://i?stx=zz')).toBe('/')
  })
})

describe('resolveDeepLink — разделы и мусор', () => {
  it('известный раздел отдаётся как есть', () => {
    expect(resolveDeepLink('bastyon://search?q=test')).toBe('/search?q=test')
    expect(resolveDeepLink('bastyon://wallets')).toBe('/wallets')
  })

  it('bastyon.com/monetization прежнего приложения — страница монетизации, а не профиль', () => {
    expect(resolveDeepLink('https://bastyon.com/monetization')).toBe('/monetization')
    expect(resolveDeepLink('bastyon://monetization')).toBe('/monetization')
  })

  it('справка и её статья', () => {
    expect(resolveDeepLink('bastyon://help')).toBe('/help')
    expect(resolveDeepLink('bastyon://help/faq')).toBe('/help/faq')
  })

  it('голая схема открывает главную', () => {
    expect(resolveDeepLink('bastyon://')).toBe('/')
  })

  it('чужая ссылка не наша забота', () => {
    expect(resolveDeepLink('https://example.com/post')).toBeNull()
    expect(resolveDeepLink('javascript:alert(1)')).toBeNull()
    expect(resolveDeepLink('')).toBeNull()
  })

  it('ник с недопустимыми символами отклоняется', () => {
    expect(resolveDeepLink('bastyon://a/b/c')).toBeNull()
  })
})

describe('Barteron links', () => {
  const base = '/app/barteron.pocketnet.app'
  it('opens paths from the old SDK with a Cyrillic search', () => {
    const p = '63617465676f72792f313030363f7365617263683de2e5ebeef1e8efe5e4'
    expect(resolveDeepLink('bastyon://application?id=barteron.pocketnet.app&p=' + p)).toBe(
      base + '/category/1006?search=велосипед'
    )
  })
  it('preserves a packed or direct path with hash, escapes and repeated parameters', () => {
    const path = '/category/search?search=велосипед&x=a%2Bb&x=2#ads'
    const encoded = path.replace('велосипед', encodeURIComponent('велосипед'))
    expect(resolveDeepLink(bastyonAppLink(path))).toBe(base + encoded)
    expect(resolveDeepLink('https://bastyon.com' + base + encoded)).toBe(base + encoded)
    expect(resolveDeepLink('bastyon:/' + base + '/barter/safedeal?id=a&fee=5')).toBe(
      base + '/barter/safedeal?id=a&fee=5'
    )
  })
  it.each(['xx', '2f2f6576696c', '2e2e2f68656c70', '68747470733a2f2f6576696c', '252f', '25'])(
    'rejects malformed and external paths %s',
    (p) => {
      expect(resolveDeepLink('bastyon://application?id=barteron.pocketnet.app&p=' + p)).toBe(
        base + '/404'
      )
    }
  )
})
