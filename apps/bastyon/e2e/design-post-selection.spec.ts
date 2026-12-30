import { expect, test } from '@playwright/test'
import { designs, prepareDesign } from './support/designs'

const txid = 'f'.repeat(64)
const address = 'PTestReader11111111111111111111111'

for (const design of designs) {
  for (const type of ['share', 'article'] as const) {
    test(design + ' - выделение до конца ' + type, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 850 })
      const message =
        type === 'share'
          ? 'Перед началом. Отсюда читаем до конца.'
          : JSON.stringify({
              blocks: [
                { type: 'paragraph', data: { text: 'Перед началом. <b>Отсюда</b> читаем' } },
                { type: 'paragraph', data: { text: 'до конца.' } },
              ],
            })
      const { visit } = await prepareDesign(page, design, {
        profiles: [{ address, name: 'Тестовый читатель' }],
        posts: [{ txid, address, type, message, tags: ['пример'] }],
        comments: [{ id: 'one', postid: txid, address, message: 'За пределами поста' }],
      })
      await visit('/post/' + txid)
      const body = page.locator('[data-post-selection]').filter({ hasText: 'Отсюда' }).first()
      await expect(body).toBeVisible({ timeout: 30000 })
      const result = await body.evaluate(async (el) => {
        const { postSelectionAction } = await import('/src-mobile/post-selection.ts')
        const selection = window.getSelection()!
        selection.removeAllRanges()
        const empty = postSelectionAction(false, 'action')
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        let node = walker.nextNode()
        while (node && !node.textContent?.includes('Отсюда')) node = walker.nextNode()
        const offset = node!.textContent!.indexOf('Отсюда')
        selection.setBaseAndExtent(node!, offset + 6, node!, offset)
        const menu = postSelectionAction(false, 'action')
        const before = selection.toString()
        postSelectionAction(true, 'action')
        const after = selection.toString().replace(/\s+/g, ' ').trim()
        selection.extend(document.body, document.body.childNodes.length)
        const outside = postSelectionAction(true, 'action')
        return { empty, menu, before, after, outside }
      })
      expect(result).toEqual({
        empty: null,
        menu: 'action',
        before: 'Отсюда',
        after: 'Отсюда читаем до конца.',
        outside: null,
      })
    })
  }
}
