import styled from 'vue3-styled-components'

/**
 * Меню сообщения: реакции сверху, под ними пункты (components/menu). Одна
 * карточка: у вложенного меню своя рамка и тень сняты.
 */
export const SC_MessageMenu = styled.div`
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  min-width: 200px;
  max-width: min(280px, var(--ui-floating-available-width, calc(100vw - 16px)));
  max-height: var(--ui-floating-available-height, none);
  overflow-y: auto;
  border-radius: var(--ui-radius-lg);
  background: var(--ui-bg);
  box-shadow:
    0 0 0 1px var(--ui-border),
    var(--ui-shadow-lg);
  color: var(--ui-text);
  -webkit-touch-callout: none;
  user-select: none;
  -webkit-user-select: none;

  &:focus {
    outline: 0;
  }

  .ui-menu {
    box-shadow: none;
    background: none;
    border-radius: 0;
    overflow: visible;
  }

  /* На телефоне пункты — под палец. */
  @media (pointer: coarse) {
    .ui-menu__item {
      padding-top: 10px;
      padding-bottom: 10px;
      font-size: 15px;
    }
  }
`

export const SC_MenuReactions = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 2px;
  padding: 6px 6px 4px;
  border-bottom: 1px solid var(--ui-border);
`

export const SC_MenuReaction = styled.button`
  flex: 1 1 0;
  min-width: 32px;
  height: 36px;
  padding: 0;
  border: none;
  border-radius: var(--ui-radius-md);
  background: none;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    transform var(--transition-fast);

  &:hover,
  &:focus-visible {
    background: var(--color-overlay-6);
    transform: scale(1.15);
    outline: 0;
  }

  /* Эта реакция уже стоит. */
  &.mine {
    background: var(--color-primary-light-15);
  }
`
