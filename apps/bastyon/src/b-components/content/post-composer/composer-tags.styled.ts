import styled from 'vue3-styled-components'

import { FONT_SIZE, SPACING, Z_INDEX } from '@/styles/design-tokens'
import { COLORS } from '@/styles/theme-colors'

export const SC_TagsField = styled.div`
  position: relative;
`

/** Теги — строкой без рамки, как подпись под текстом; рамка — только в фокусе. */
export const SC_TagsRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${SPACING.XS};
  padding: ${SPACING.XS} ${SPACING.SM};
  border: 1px solid transparent;
  border-radius: var(--ui-radius-lg);
  background: var(--ui-bg-muted);
  transition: border-color var(--transition-fast);

  &:focus-within {
    border-color: var(--ui-border);
  }

  /* Как у полей ввода (nuxtField): идёт публикация — поле притушено. */
  &.disabled {
    cursor: not-allowed;
    opacity: 0.75;
  }
`

export const SC_TagChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${SPACING.XS};
  padding: 2px ${SPACING.SM};
  font-size: ${FONT_SIZE.SM};
  color: var(--color-primary);
  background: var(--color-primary-light);
  border-radius: var(--ui-radius-sm);
  max-width: 100%;
  overflow-wrap: anywhere;
`

export const SC_TagRemove = styled.button`
  display: inline-flex;
  padding: 0;
  border: none;
  background: none;
  color: var(--color-primary);
  cursor: pointer;
  font-size: ${FONT_SIZE.MD};
  line-height: 1;
  transition: color var(--transition-quick);

  &:hover:not(:disabled) {
    color: var(--ui-text-highlighted);
  }

  &:disabled {
    cursor: not-allowed;
  }
`

export const SC_TagInput = styled.input`
  flex: 1;
  min-width: 80px;
  padding: ${SPACING.XS} 0;
  border: none;
  outline: none;
  background: none;
  color: var(--color-text-primary);
  font-size: ${FONT_SIZE.MD};

  &::placeholder {
    color: var(--color-text-muted);
  }

  &:disabled {
    cursor: not-allowed;
  }
`

/** Подсказки тегов; место у поля ставит v-anchored. */
export const SC_Dropdown = styled.ul`
  position: absolute;
  box-sizing: border-box;
  z-index: ${Z_INDEX.LOCAL_DROPDOWN_HIGH};
  margin: 0;
  padding: ${SPACING.XS};
  list-style: none;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--ui-radius-lg);
  box-shadow: 0 6px 20px var(--color-overlay-12);
  max-height: min(320px, 50vh, var(--ui-floating-available-height, 320px));
  overflow-y: auto;
  /* Скролл выпадашки не уезжает в модалку: без этого колесо докручивало список
     до конца и продолжало листать саму модалку, унося подсказки с экрана. */
  overscroll-behavior: contain;
`

const itemProps = { active: Boolean }

export const SC_Suggestion = styled('li', itemProps)`
  padding: ${SPACING.XS} ${SPACING.SM};
  font-size: ${FONT_SIZE.MD};
  color: var(--color-text-primary);
  border-radius: var(--ui-radius-sm);
  cursor: pointer;
  background: ${(props) => (props.active ? COLORS.BG_HOVER : 'transparent')};

  &:hover {
    background: var(--color-bg-hover);
  }
`

/** Сколько тегов из скольких — справа в строке, когда теги уже есть. */
export const SC_TagCount = styled.span`
  margin-left: auto;
  font-size: ${FONT_SIZE.SM};
  color: var(--ui-text-muted);
  white-space: nowrap;
`

export const SC_CategorySelect = styled.select`
  border: 0;
  background: var(--ui-bg-muted);
  color: var(--ui-text-muted);
  font-size: ${() => FONT_SIZE.SM};
  cursor: pointer;
  width: 10.5em;
  max-width: 100%;
  min-height: 30px;
  text-overflow: ellipsis;

  &:disabled {
    opacity: 0.5;
  }
`
