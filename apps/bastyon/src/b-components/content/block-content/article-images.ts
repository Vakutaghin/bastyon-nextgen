// Картинки статьи (Editor.js) открываются в просмотрщике приложения — все
// картинки статьи по порядку, с той, на которую нажали. Своего увеличения у
// них не было, а пункт «Увеличить изображение (Ctrl + двойной щелчок)» из
// контекстного меню WebView2 на Windows в приложении не работает.

import type { InjectionKey } from 'vue'

export { articleImageUrl, type ArticleImageData } from '@/helpers/content/editorjs-blocks'

/** Открыть картинку статьи в просмотрщике (block-content даёт, block-image зовёт). */
export const OPEN_ARTICLE_IMAGE: InjectionKey<(url: string) => void> = Symbol('openArticleImage')
