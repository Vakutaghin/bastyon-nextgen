import { BREAKPOINTS, VIEWPORT_HEIGHTS } from '@/styles/design-tokens'
import styled from 'vue3-styled-components'
export const SC_MessageInputArea = styled.div`
  @media (max-height: ${() => VIEWPORT_HEIGHTS.KEYBOARD_OPEN}) {
    html[data-keyboard='open'] & {
      padding-block: 3px;
    }
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    &[data-lxmf='true'] {
      flex-wrap: wrap;
      gap: 4px;
      padding: 6px 8px;
    }

    &[data-lxmf='true'] > textarea {
      flex-basis: calc(100% - 94px);
      order: 1;
    }

    &[data-lxmf='true'] > button:last-child {
      order: 2;
    }
  }
  padding: 12px;
  background-color: var(--ui-bg);
  border-top: 1px solid var(--ui-border);
  display: flex;
  align-items: center;
  gap: 8px;
  position: relative;
`

/**
 * Панель ввода обычного чата. Кнопки прижаты к низу: поле растёт вверх, а
 * отправка остаётся у последней строки, как в Telegram. Раньше они висели
 * посередине многострочного поля.
 */
export const SC_ChatInputBar = styled.div`
  @media (max-height: ${() => VIEWPORT_HEIGHTS.KEYBOARD_OPEN}) {
    html[data-keyboard='open'] & {
      padding-block: 3px;
    }
  }
  padding: 8px 12px;
  background-color: var(--ui-bg);
  border-top: 1px solid var(--ui-border);
  display: flex;
  align-items: flex-end;
  gap: 6px;
  position: relative;
`

/** Ячейка высотой с однострочное поле: маленькие кнопки стоят по его центру. */
export const SC_InputSlot = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  height: 40px;
  flex-shrink: 0;

  /* Голосового ввода нет (не приложение для компьютера) — ячейка не занимает места. */
  &:empty {
    display: none;
  }
`

export const SC_MessageInput = styled.textarea`
  min-width: 0;
  flex: 1;
  box-sizing: border-box;
  border: 1px solid var(--ui-border-accented);
  border-radius: var(--ui-radius-3xl);
  padding: 8px 16px;
  font-size: 14px;
  color: var(--ui-text-highlighted);
  background: var(--ui-bg);
  outline: none;
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);
  resize: none;
  overflow-y: auto;
  /* Одна строка — 40px, вровень с кнопками. Окно чата на компьютере задаёт
     предел по своей высоте (messenger-window): растянули окно — поле растёт выше. */
  min-height: 40px;
  max-height: var(--chat-input-max-height, 125px);
  line-height: 22px;
  font-family: inherit;

  &::placeholder {
    color: var(--ui-text-dimmed);
  }

  &:focus {
    border-color: var(--ui-primary);
    box-shadow: 0 0 0 3px rgb(var(--ui-primary-rgb) / 25%);
  }

  &::-webkit-scrollbar {
    width: 4px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: var(--ui-border-accented);
    border-radius: var(--ui-radius-xs);
  }
`

/**
 * Поле ввода с кнопками внутри (смайлик, голосовой ввод): рамка — у всего
 * поля, а не у textarea, так кнопки не отнимают ширину снаружи. На телефоне
 * справа от поля остаётся одна кнопка — отправить или голосовое.
 */
export const SC_InputField = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: flex-end;
  box-sizing: border-box;
  border: 1px solid var(--ui-border-accented);
  border-radius: var(--ui-radius-3xl);
  background: var(--ui-bg);
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);

  &:focus-within {
    border-color: var(--ui-primary);
    box-shadow: 0 0 0 3px rgb(var(--ui-primary-rgb) / 25%);
  }
`

/** Текст в поле: без своей рамки — она у SC_InputField. */
export const SC_FieldInput = styled.textarea`
  flex: 1;
  min-width: 0;
  box-sizing: border-box;
  border: none;
  border-radius: var(--ui-radius-3xl);
  padding: 8px 4px 8px 16px;
  font-size: 14px;
  color: var(--ui-text-highlighted);
  background: transparent;
  outline: none;
  resize: none;
  overflow-y: auto;
  /* Одна строка — 38px (поле с рамкой — 40px), вровень с кнопками. Окно чата на
     компьютере задаёт предел по своей высоте (messenger-window). */
  min-height: 38px;
  max-height: calc(var(--chat-input-max-height, 125px) - 2px);
  line-height: 22px;
  font-family: inherit;

  &::placeholder {
    color: var(--ui-text-dimmed);
  }

  &::-webkit-scrollbar {
    width: 4px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: var(--ui-border-accented);
    border-radius: var(--ui-radius-xs);
  }
`

/** Кнопки внутри поля — у нижнего края, вровень с последней строкой. */
export const SC_FieldTools = styled.div`
  display: flex;
  align-items: center;
  flex-shrink: 0;
  height: 38px;
  padding-right: 4px;

  & > :empty {
    display: none;
  }
`

export const SC_SendButton = styled.button`
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: none;
  background-color: var(--ui-primary);
  color: var(--ui-text-inverted);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color var(--transition-fast);
  flex-shrink: 0;

  &:disabled {
    background-color: var(--ui-bg-elevated);
    color: var(--ui-text-dimmed);
    cursor: not-allowed;
  }

  &:not(:disabled):hover {
    background-color: rgb(var(--ui-primary-rgb) / 75%);
    color: var(--ui-text-inverted);
  }

  /* Иконки Lucide — контурные: заливка превратила бы их в сплошные пятна. */
  svg {
    width: 20px;
    height: 20px;
  }
`

export const SC_EmojiToggleButton = styled.button`
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: none;
  background-color: transparent;
  color: var(--ui-text-dimmed);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    color var(--transition-fast),
    background-color var(--transition-fast);
  flex-shrink: 0;

  &:hover {
    color: var(--ui-text-highlighted);
    background-color: var(--ui-bg-elevated);
  }

  svg {
    width: 20px;
    height: 20px;
  }
`

export const SC_VoiceButton = styled.button`
  /* Голосовое — на месте кнопки отправки и выглядит так же (solid-акцент);
     красной кнопка становится только во время записи. */
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: none;
  background-color: var(--ui-primary);
  color: var(--ui-text-inverted);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    transform 0.05s;
  flex-shrink: 0;
  z-index: 10;
  user-select: none;
  -webkit-user-select: none;
  /* Жест целиком наш: без прокрутки, масштаба и меню долгого нажатия —
     иначе система забирала касание посреди записи. */
  touch-action: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;

  &:hover {
    background-color: rgb(var(--ui-primary-rgb) / 75%);
    color: var(--ui-text-inverted);
  }

  /* Кнопка едет за пальцем без задержки: transform без перехода. */
  &.recording,
  &.recording:hover {
    background-color: var(--ui-error);
    transform: translate(var(--voice-dx, 0), var(--voice-dy, 0)) scale(1.15);
    transition: background-color var(--transition-fast);
  }

  svg {
    width: 20px;
    height: 20px;
  }
`

export const SC_RecordingTimer = styled.div`
  align-self: center;
  font-family: var(--font-family-mono);
  color: var(--color-red-dark);
  font-size: 16px;
  font-weight: 500;
  margin-right: auto;
  padding-left: 8px;
  display: flex;
  align-items: center;
  gap: 8px;

  /* Точка мигает, когда микрофон уже пишет; до этого — бледная. */
  &::before {
    content: '';
    display: block;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background-color: var(--color-red-dark);
    opacity: 0.35;
  }

  &.live::before {
    opacity: 1;
    animation: pulse 1s infinite;
  }

  @keyframes pulse {
    0% {
      opacity: 1;
    }

    50% {
      opacity: 0.5;
    }

    100% {
      opacity: 1;
    }
  }
`

/** «Влево — отмена»: едет за пальцем и бледнеет к порогу отмены. */
export const SC_SwipeHint = styled.div`
  align-self: center;
  color: var(--ui-text-dimmed);
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 4px;
  user-select: none;
  -webkit-user-select: none;
  transform: translateX(var(--voice-dx, 0));
  opacity: calc(1 - 0.7 * var(--voice-cancel, 0));

  svg {
    width: 16px;
    height: 16px;
    animation: slideLeft 1.5s infinite;
  }

  @keyframes slideLeft {
    0% {
      transform: translateX(0);
      opacity: 1;
    }

    50% {
      transform: translateX(-5px);
      opacity: 0.8;
    }

    100% {
      transform: translateX(0);
      opacity: 1;
    }
  }
`

/**
 * Замок над кнопкой записи: вверх до него — пишется без пальца. Стоит так,
 * что кнопка, едущая за пальцем, доходит до него ровно на пороге замка
 * (LOCK_DISTANCE_PX), и ярче по мере того, как подходит.
 */
export const SC_LockHint = styled.div`
  position: absolute;
  right: 12px;
  bottom: calc(100% + 24px);
  width: 40px;
  padding: 10px 0 6px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  border-radius: var(--ui-radius-3xl);
  border: 1px solid var(--ui-border);
  background-color: var(--ui-bg);
  box-shadow: var(--ui-shadow-md);
  color: var(--ui-text-muted);
  pointer-events: none;
  z-index: 11;
  opacity: calc(0.75 + 0.25 * var(--voice-lock, 0));

  svg {
    width: 18px;
    height: 18px;
  }

  svg + svg {
    width: 14px;
    height: 14px;
    animation: lockNudge 1.2s infinite;
  }

  @keyframes lockNudge {
    0%,
    100% {
      transform: translateY(0);
    }

    50% {
      transform: translateY(-3px);
    }
  }
`

/** Нажали и сразу отпустили: подсказка над кнопкой записи. */
export const SC_HoldHint = styled.div`
  position: absolute;
  right: 8px;
  bottom: calc(100% + 8px);
  max-width: calc(100% - 16px);
  padding: 6px 10px;
  border-radius: var(--ui-radius-md);
  background-color: var(--ui-bg-inverted);
  color: var(--ui-text-inverted);
  font-size: 12px;
  line-height: calc(1.35 * var(--leading-scale));
  box-shadow: var(--ui-shadow-md);
  pointer-events: none;
  z-index: 11;
`

export const SC_CancelButton = styled.button`
  align-self: center;
  color: var(--color-red-ant);
  background: none;
  border: none;
  font-weight: 500;
  cursor: pointer;
  padding: 8px;

  &:hover {
    text-decoration: underline;
  }
`

/** Новый чат: собеседник увидит его, когда уйдёт первое сообщение. */
/** Чат-приглашение до первого сообщения: занимает место переписки. */
