import type { UiPlacement } from '@/components/ui-core/floating'

/** Точка на экране (clientX / clientY): правая кнопка мыши. */
export interface MenuPoint {
  x: number
  y: number
}

/**
 * Просьба открыть меню сообщения. Открывают его «⋯» у сообщения, правая
 * кнопка мыши и долгое нажатие пальцем — меню одно и то же.
 */
export interface MessageMenuRequest {
  /**
   * Возле чего встать: «⋯» или пузырь сообщения (палец), точка — где нажали
   * правой кнопкой.
   */
  anchor: HTMLElement | MenuPoint
  placement?: UiPlacement
  /** Лента, в которой точка: меню едет вместе с ней при прокрутке. */
  container?: HTMLElement | null
  /** Открыли с клавиатуры: фокус сразу на первый пункт. */
  keyboard?: boolean
  /** Открыли пальцем: фокус не трогаем — иначе прячется клавиатура телефона. */
  touch?: boolean
  /** Нажали по ссылке — её и копировать. */
  link?: string | null
  /** Выделенный в этом сообщении кусок текста. */
  selectedText?: string
}
