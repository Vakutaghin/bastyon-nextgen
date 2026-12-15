import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useUIStore, type AppLanguage } from '@/stores/ui-store'
import { LOCALE_NAMES, SUPPORTED_LOCALES } from '@/i18n'
import { useAppPreferencesStore, type AppPreferencesState } from '@/stores/app-preferences-store'
import { useTheme, type ThemeMode } from '@/composables/use-theme'
import { usePageWidth, type PageWidth } from '@/composables/use-page-width'
import { useViewport } from '@/composables/use-viewport'
import { useHeaderLayoutStore } from '@/stores/header-layout-store'
import { usageStatsEnabled } from '@/helpers/usage-stats/usage-stats-config'
export function useGeneralTab() {
  const uiStore = useUIStore()
  const { language: appLanguage } = storeToRefs(uiStore)
  const supportedLanguages: readonly AppLanguage[] = SUPPORTED_LOCALES

  const { t } = useI18n()
  // Реактивно следует за активной локалью i18n.
  const languageLabel = computed(() => t('language.label'))

  async function onSetLanguage(language: AppLanguage): Promise<void> {
    await uiStore.setLanguage(language)
  }

  const { mode: themeMode, setMode: setTheme } = useTheme()
  const themeOptions: { value: ThemeMode; labelKey: string }[] = [
    { value: 'auto', labelKey: 'settings.general.themeAuto' },
    { value: 'light', labelKey: 'settings.general.themeLight' },
    { value: 'dark', labelKey: 'settings.general.themeDark' },
  ]

  // Ширина страницы и кнопка для неё в шапке. Кнопка — пункт раскладки шапки:
  // тот же, что в «Шапке и меню».
  const { width: pageWidth, setWidth: setPageWidth } = usePageWidth()
  const { isMobileOrTablet: mobile } = useViewport()
  const pageWidthOptions: { value: PageWidth; labelKey: string }[] = [
    { value: 'limited', labelKey: 'settings.general.pageWidthLimited' },
    { value: 'full', labelKey: 'settings.general.pageWidthFull' },
  ]
  const headerLayout = useHeaderLayoutStore()
  void headerLayout.ensureLoaded()
  const widthButtonShown = computed(
    () => headerLayout.headerLayout.find((e) => e.id === 'pageWidth')?.visible ?? true
  )

  // Настройки содержимого — те, что в старом клиенте жили в группах «посты»,
  // «видео» и «интерфейс».
  const prefs = useAppPreferencesStore()
  const usageStatsShown = usageStatsEnabled()

  const COMMENTS_ORDER_OPTIONS: {
    value: AppPreferencesState['commentsOrder']
    labelKey: string
  }[] = [
    { value: 'interesting', labelKey: 'comments.sortInteresting' },
    { value: 'newest', labelKey: 'comments.sortNewest' },
    { value: 'oldest', labelKey: 'comments.sortOldest' },
  ]

  /** Настройки-тумблеры: перечислены явно, чтобы не приводить типы силой. */
  type BooleanPreferenceKey =
    | 'embeddedVideo'
    | 'videoAutoplay'
    | 'allowMobileVideoUpload'
    | 'linkPreviews'
    | 'chatButton'
    | 'highContrast'
    | 'usageStats'

  function setFlag(key: BooleanPreferenceKey, checked: boolean): void {
    void prefs.set(key, Boolean(checked))
  }

  function onWidthButton(checked: boolean): void {
    void headerLayout.setVisible('header', 'pageWidth', Boolean(checked))
  }

  function setOrder(value: AppPreferencesState['commentsOrder']): void {
    void prefs.set('commentsOrder', value)
  }
  return {
    appLanguage,
    supportedLanguages,
    t,
    languageLabel,
    onSetLanguage,
    themeMode,
    setTheme,
    themeOptions,
    pageWidth,
    setPageWidth,
    mobile,
    pageWidthOptions,
    widthButtonShown,
    prefs,
    usageStatsShown,
    COMMENTS_ORDER_OPTIONS,
    setFlag,
    onWidthButton,
    setOrder,
    LOCALE_NAMES,
  }
}
