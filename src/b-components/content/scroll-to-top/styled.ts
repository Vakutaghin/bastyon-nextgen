import styled from 'vue3-styled-components'
import { Z_INDEX } from '@/styles/design-tokens'

// У fixed-кнопки задан только bottom. По горизонтали браузер центрирует
// её в колонке постов даже при изменении ширины боковых панелей.
export const SC_Anchor = styled.div`
  display: flex;
  justify-content: center;
`

export const SC_ScrollToTop = styled.button`
  position: fixed;
  /* Над нижней панелью телефона: раньше она закрывала кнопку целиком. */
  bottom: calc(var(--bottom-nav-height-total) + 24px);
  z-index: ${() => Z_INDEX.LOCAL_DROPDOWN_HIGH};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 12px;
  font-size: 14px;
  font-weight: 500;
  color: var(--ui-text);
  background: rgb(var(--ui-bg-rgb) / 75%);
  backdrop-filter: blur(8px);
  border: 0;
  border-radius: var(--ui-radius-md);
  cursor: pointer;
  box-shadow:
    0 0 0 1px var(--ui-border-accented),
    var(--ui-shadow-lg);
  transition:
    background var(--transition-fast),
    transform var(--transition-fast),
    box-shadow var(--transition-fast);

  &:hover {
    background: var(--ui-bg-elevated);
    color: var(--ui-text);
    transform: translateY(-1px);
  }

  &:active {
    transform: translateY(0);
  }

  .anticon {
    font-size: 14px;
  }
`
