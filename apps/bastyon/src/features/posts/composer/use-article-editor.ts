import { useTemplateRef, computed, nextTick, onBeforeUnmount, ref, toRaw, watch } from 'vue'
import { appToast } from '@/services/toast/app-toast'
import { useI18n } from 'vue-i18n'
import { useEditor } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import { NodeSelection } from '@tiptap/pm/state'
import type { ChainedCommands, Editor, Extensions } from '@tiptap/core'
import type { ArticleContent } from '@/blockchain/core/actions/post-action'
import { useArticleImages } from '@/features/posts/composer/use-article-images'
import { imageFiles } from '@/features/posts/composer/use-composer-files'
import { markdownSource, readMarkdown } from './markdown-input'
import { renderArticleMarkdown } from './article-markdown'
import { articleToDoc, docToArticle } from '@/features/posts/composer/article-doc'
export interface ArticleEditorProps {
  caption: string
  cover: string
  modelValue?: ArticleContent | null
  /** Идёт публикация поста: статья только для чтения. */
  disabled?: boolean
}
export interface ArticleEditorEvents {
  (e: 'update:caption', value: string): void
  (e: 'update:cover', value: string): void
  (e: 'processing', active: boolean): void
  (e: 'update:modelValue', value: ArticleContent): void
  /** Загрузка картинок или импорт Markdown еще не завершились. */
  (e: 'uploading', active: boolean): void
}
export function useArticleEditor(
  props: ArticleEditorProps,
  emit: ArticleEditorEvents,
  extensions: Extensions
) {
  const { t } = useI18n()

  /** Последнее, что ушло наружу: своё же значение в редактор обратно не кладём. */
  let lastEmitted: ArticleContent | null | undefined = props.modelValue
  const linkInputRef = useTemplateRef<HTMLInputElement>('linkInputRef')
  const linkEditing = ref(false)
  const linkDraft = ref('')
  const blockMenuOpen = ref(false)
  /** Абзац из одного «/» — меню блоков открыто само. */
  const slashActive = ref(false)
  /** «/» закрыли Escape — не открывать снова, пока абзац тот же. */
  const slashDismissed = ref(false)
  const blockIndex = ref(0)
  const blockListRef = useTemplateRef<HTMLElement | { $el?: HTMLElement }>('blockListRef')
  // Список, которому не хватило высоты, прокручивается — выбранный стрелками виден.
  watch(blockIndex, (index) => {
    void nextTick(() => {
      const list = blockListRef.value
      const el = list instanceof HTMLElement ? list : list?.$el
      el?.children[index]?.scrollIntoView?.({ block: 'nearest' })
    })
  })

  const editor = useEditor({
    editable: !props.disabled,
    content: articleToDoc(props.modelValue),
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        link: { openOnClick: false, autolink: true, linkOnPaste: true },
      }),
      Placeholder.configure({
        placeholder: ({ node }) =>
          node.type.name === 'heading'
            ? t('articleEditor.headingPlaceholder')
            : t('postComposer.articlePlaceholder'),
      }),
      ...extensions,
    ],
    editorProps: {
      attributes: { 'aria-label': t('postComposer.articlePlaceholder'), 'aria-multiline': 'true' },
      handleKeyDown: (_view, event) => onEditorKeydown(event),
      handlePaste: (_view, event) => {
        if (props.disabled) return false
        const source = markdownSource(event.clipboardData, !editor.value?.isActive('codeBlock'))
        if (source) {
          void insertMarkdown(source)
          return true
        }
        const files = imageFiles(event.clipboardData)
        if (!files.length) return false
        void insertImages(files)
        return true
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false
        const source = markdownSource(event.dataTransfer)
        const files = imageFiles(event.dataTransfer)
        if (props.disabled || (!source && !files.length)) return false
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
        if (source) {
          void insertMarkdown(source, at)
          return true
        }
        void insertImages(files, at)
        return true
      },
    },
    onUpdate: ({ editor: current }) => {
      syncSlash(current)
      const value = docToArticle(current.getJSON())
      lastEmitted = value
      emit('update:modelValue', value)
    },
    onSelectionUpdate: ({ editor: current }) => syncSlash(current),
  })

  function convertSelection() {
    const current = editor.value
    if (!current || props.disabled) return
    const {
      doc,
      selection: { from, to },
    } = current.state
    if (from === to) {
      appToast.info({ message: t('articleEditor.selectMarkdown') })
      return
    }
    // Нельзя заменять картинки и блоки старого клиента их текстовым представлением.
    let hasMedia = false
    doc.nodesBetween(from, to, (node) => {
      if (node.isLeaf && !node.isText && node.type.name !== 'hardBreak') hasMedia = true
    })
    if (hasMedia) {
      appToast.info({ message: t('articleEditor.selectMarkdown') })
      return
    }
    void insertMarkdown(doc.textBetween(from, to, '\n', '\n'))
  }

  async function insertMarkdown(source: File | string, at?: number) {
    const current = editor.value
    if (!current || props.disabled || importing.value) return
    const { doc, selection } = current.state
    importing.value = typeof source !== 'string'
    const text = await readMarkdown(source)
    importing.value = false
    if (!text || props.disabled || current.isDestroyed || current.state.doc !== doc) return
    const html = renderArticleMarkdown(text)
    if (html)
      current
        .chain()
        .focus()
        .insertContentAt(at ?? { from: selection.from, to: selection.to }, html)
        .run()
  }

  const { imageInputRef, uploading, insertImages, onImagesPicked } = useArticleImages(
    () => editor.value
  )
  const importing = ref(false)
  const busy = computed(() => uploading.value > 0 || importing.value)
  watch(busy, (active) => emit('uploading', active), { flush: 'sync' })
  onBeforeUnmount(() => {
    if (busy.value) emit('uploading', false)
  })
  // Черновик приходит уже после открытия окна, «Очистить» сбрасывает статью.
  // Своё же значение возвращается через ref окна поста прокси — сравниваем
  // исходники, иначе каждое нажатие перезаливало бы документ (и пустая строка
  // после Enter пропадала).
  watch(
    () => props.modelValue,
    (value) => {
      if (toRaw(value) === toRaw(lastEmitted)) return
      lastEmitted = value
      editor.value?.commands.setContent(articleToDoc(value), { emitUpdate: false })
    }
  )

  watch(
    () => props.disabled,
    (disabled) => {
      editor.value?.setEditable(!disabled, false)
      if (disabled) {
        blockMenuOpen.value = false
        linkEditing.value = false
      }
    }
  )

  // ── Панель над выделением ──────────────────────────────────────────────

  interface MenuItem {
    key: string

    label: string
  }

  interface InlineItem extends MenuItem {
    active: () => boolean
    run: () => void
  }

  const chain = (): ChainedCommands => editor.value!.chain().focus()
  const isActive = (name: string, attrs?: Record<string, unknown>): boolean =>
    !!editor.value?.isActive(name, attrs)

  const inlineItems: InlineItem[] = [
    {
      key: 'bold',
      label: 'articleEditor.bold',
      active: () => isActive('bold'),
      run: () => chain().toggleBold().run(),
    },
    {
      key: 'italic',
      label: 'articleEditor.italic',
      active: () => isActive('italic'),
      run: () => chain().toggleItalic().run(),
    },
    {
      key: 'link',
      label: 'articleEditor.link',
      active: () => isActive('link'),
      run: () => startLink(),
    },
    {
      key: 'h2',
      label: 'articleEditor.heading',
      active: () => isActive('heading', { level: 2 }),
      run: () => chain().toggleHeading({ level: 2 }).run(),
    },
    {
      key: 'h3',
      label: 'articleEditor.subheading',
      active: () => isActive('heading', { level: 3 }),
      run: () => chain().toggleHeading({ level: 3 }).run(),
    },
    {
      key: 'quote',
      label: 'articleEditor.quote',
      active: () => isActive('blockquote'),
      run: () => chain().toggleBlockquote().run(),
    },
    {
      key: 'code',
      label: 'articleEditor.inlineCode',
      active: () => isActive('code'),
      run: () => chain().toggleCode().run(),
    },
    {
      key: 'markdown',
      label: 'articleEditor.convertMarkdown',
      active: () => false,
      run: convertSelection,
    },
  ]

  function showBubble({ editor: current, from, to }: { editor: Editor; from: number; to: number }) {
    if (!current.isEditable) return false
    if (linkEditing.value) return true
    if (from === to || !current.view.hasFocus()) return false
    if (current.state.selection instanceof NodeSelection) return false
    return !current.isActive('codeBlock')
  }

  function startLink(): void {
    linkDraft.value = String(editor.value?.getAttributes('link').href ?? '')
    linkEditing.value = true
    void nextTick(() => linkInputRef.value?.focus())
  }

  /** Адрес без схемы — https://; свои схемы (bastyon:, mailto:) — как есть. */
  function normalizeHref(raw: string): string {
    const href = raw.trim()
    if (!href) return ''
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return href
    return `https://${href.replace(/^\/+/, '')}`
  }

  function applyLink(): void {
    if (!linkEditing.value) return
    linkEditing.value = false
    const href = normalizeHref(linkDraft.value)
    const current = chain().extendMarkRange('link')
    if (href) current.setLink({ href }).run()
    else current.unsetLink().run()
  }

  function cancelLink(): void {
    linkEditing.value = false
    editor.value?.commands.focus()
  }

  // ── Меню блоков: «+» и «/» на пустой строке ────────────────────────────

  interface BlockItem extends MenuItem {
    run: (commands: ChainedCommands) => ChainedCommands | 'image'
  }

  const blockItems: BlockItem[] = [
    {
      key: 'h2',
      label: 'articleEditor.heading',
      run: (c) => c.toggleHeading({ level: 2 }),
    },
    {
      key: 'h3',
      label: 'articleEditor.subheading',
      run: (c) => c.toggleHeading({ level: 3 }),
    },
    {
      key: 'ul',
      label: 'articleEditor.bulletList',
      run: (c) => c.toggleBulletList(),
    },
    {
      key: 'ol',
      label: 'articleEditor.orderedList',
      run: (c) => c.toggleOrderedList(),
    },
    { key: 'quote', label: 'articleEditor.quote', run: (c) => c.toggleBlockquote() },
    {
      key: 'code',
      label: 'articleEditor.codeBlock',
      run: (c) => c.toggleCodeBlock(),
    },
    {
      key: 'hr',
      label: 'articleEditor.divider',
      run: (c) => c.setHorizontalRule(),
    },
    { key: 'image', label: 'articleEditor.image', run: () => 'image' },
  ]

  const blockListOpen = computed(
    () => blockMenuOpen.value || (slashActive.value && !slashDismissed.value)
  )

  /** Пустой абзац верхнего уровня (или с одним «/») под курсором. */
  function emptyLine(current: Editor): { text: string; from: number; to: number } | null {
    const { selection } = current.state
    if (!selection.empty) return null
    const { $from } = selection
    if ($from.depth !== 1 || $from.parent.type.name !== 'paragraph') return null
    const text = $from.parent.textContent
    if (text !== '' && text !== '/') return null
    return { text, from: $from.start(), to: $from.end() }
  }

  function showFloating({ editor: current }: { editor: Editor }): boolean {
    return current.isEditable && current.view.hasFocus() && emptyLine(current) !== null
  }

  function syncSlash(current: Editor): void {
    const line = emptyLine(current)
    const slash = line?.text === '/'
    if (!slash) slashDismissed.value = false
    if (slash && !slashActive.value) blockIndex.value = 0
    slashActive.value = slash
    if (!line) blockMenuOpen.value = false
  }

  function runBlock(item: BlockItem): void {
    const current = editor.value
    if (!current) return
    const line = emptyLine(current)
    let commands = current.chain().focus()
    if (line?.text === '/') commands = commands.deleteRange({ from: line.from, to: line.to })
    const result = item.run(commands)
    if (result === 'image') {
      commands.run()
      imageInputRef.value?.click()
    } else {
      result.run()
    }
    blockMenuOpen.value = false
    slashActive.value = false
  }

  function closeBlockList() {
    blockMenuOpen.value = false
    slashDismissed.value = slashActive.value
  }

  /** Стрелки и Enter по открытому меню блоков, Escape — закрыть его. */
  function onEditorKeydown(event: KeyboardEvent): boolean {
    if (!blockListOpen.value) return false
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1
      blockIndex.value = (blockIndex.value + step + blockItems.length) % blockItems.length
      return true
    }
    if (event.key === 'Enter') {
      runBlock(blockItems[blockIndex.value]!)
      return true
    }
    if (event.key === 'Escape') {
      // Закрываем меню, а не окно поста вокруг.
      event.stopPropagation()
      closeBlockList()
      return true
    }
    return false
  }

  return {
    editor,
    insertMarkdown,
    busy,
    linkEditing,
    inlineItems,
    linkDraft,
    applyLink,
    cancelLink,
    showBubble,
    showFloating,
    blockListOpen,
    closeBlockList,
    blockMenuOpen,
    blockItems,
    blockIndex,
    runBlock,
    onImagesPicked,
    uploading,
  }
}
