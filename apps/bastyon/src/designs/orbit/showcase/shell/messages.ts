import type { Locale } from '@/i18n'

// Подписи только для изолированной витрины, не входят в словарь клиента.
export const messages = {
  ru: {
    demo: 'Интерактивная витрина',
    pending: 'Раздел в разработке. В витрине доступны меню, поиск и настройки вида.',
  },
  en: {
    demo: 'Interactive preview',
    pending: 'This section is in development. Try the menus, search and display settings.',
  },
  de: {
    demo: 'Interaktive Vorschau',
    pending: 'Dieser Bereich ist in Arbeit. Menüs, Suche und Anzeigeoptionen sind verfügbar.',
  },
  fr: {
    demo: 'Aperçu interactif',
    pending:
      'Section en développement. Les menus, la recherche et les options d’affichage sont disponibles.',
  },
  es: {
    demo: 'Vista previa interactiva',
    pending: 'Sección en desarrollo. Prueba los menús, la búsqueda y los ajustes de pantalla.',
  },
  it: {
    demo: 'Anteprima interattiva',
    pending:
      'Sezione in fase di sviluppo. Prova i menu, la ricerca e le impostazioni dello schermo.',
  },
  sr: {
    demo: 'Интерактивни приказ',
    pending: 'Одељак је у развоју. Доступни су менији, претрага и подешавања приказа.',
  },
  kr: {
    demo: '대화형 미리보기',
    pending: '아직 개발 중인 섹션입니다. 메뉴, 검색 및 화면 설정을 사용할 수 있습니다.',
  },
  zh: { demo: '交互预览', pending: '此部分正在开发中。请试用菜单、搜索和显示设置。' },
} satisfies Record<Locale, { demo: string; pending: string }>
