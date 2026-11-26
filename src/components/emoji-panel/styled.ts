import styled from 'vue3-styled-components'

/** Заполняет то, во что вложена: окно над полем чата или панель у формы комментария. */
export const SC_EmojiPanel = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  height: 100%;
`

export const SC_EmojiTabs = styled.div`
  display: flex;
  flex-shrink: 0;
  gap: 2px;
  padding: 4px 6px;
  overflow-x: auto;
  border-bottom: 1px solid var(--ui-border);
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
`

export const SC_EmojiTab = styled.button`
  flex: 1 0 28px;
  height: 30px;
  padding: 0;
  border: none;
  border-radius: var(--ui-radius-md);
  background: none;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  opacity: 0.6;
  transition:
    opacity var(--transition-fast),
    background-color var(--transition-fast);

  &:hover,
  &:focus-visible {
    opacity: 1;
    background: var(--color-bg-hover);
  }

  &[aria-selected='true'] {
    opacity: 1;
    background: var(--color-primary-light-15);
  }
`

export const SC_EmojiSectionTitle = styled.div`
  flex-shrink: 0;
  padding: 6px 10px 2px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ui-text-muted);
`

export const SC_EmojiGrid = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 6px 6px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(34px, 1fr));
  grid-auto-rows: 34px;
  gap: 2px;
  overscroll-behavior: contain;

  &::-webkit-scrollbar {
    width: 4px;
  }

  &::-webkit-scrollbar-thumb {
    background: var(--ui-border-accented);
    border-radius: var(--ui-radius-xs);
  }
`

export const SC_EmojiCell = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: var(--ui-radius-sm);
  background: none;
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
  transition: background var(--transition-fast);

  &:hover,
  &:focus-visible {
    background: var(--color-bg-hover);
    outline: 0;
  }
`
