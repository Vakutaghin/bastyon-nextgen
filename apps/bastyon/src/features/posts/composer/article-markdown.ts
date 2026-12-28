import MarkdownIt from 'markdown-it'

// Не загружаем внешние картинки при вставке, оставляем подпись и адрес.
// HTML и таблицы, которые редактор не поддерживает, сохраняем текстом.
const md = new MarkdownIt({ html: false, breaks: true }).disable('table')
md.renderer.rules.image = (tokens, index) => {
  const image = tokens[index]!
  return md.utils.escapeHtml([image.content, image.attrGet('src')].filter(Boolean).join(' '))
}

export function renderArticleMarkdown(source: string) {
  return md.render(source).trim()
}
