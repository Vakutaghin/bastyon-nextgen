import styled, { css } from 'vue3-styled-components'

const selectedProps = {
  selected: Boolean,
}

const excludedProps = {
  excluded: Boolean,
}

export const SC_Categories = styled.div`
  margin-bottom: 23px;
`

export const SC_CategoriesHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 11px;
  cursor: pointer;
`

export const SC_CategoriesTitle = styled.h3`
  font-size: 12px;
  font-weight: 600;
  color: var(--ui-text-highlighted);
  margin: 0;
`

export const SC_CategoriesToggle = styled.button`
  background: none;
  border: none;
  color: var(--color-text-primary);
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  transition: all var(--transition-normal);

  &:hover {
    opacity: 0.7;
  }
`

export const SC_CategoriesControls = styled.div`
  display: flex;
  gap: 8px;
  margin-left: auto;
  margin-right: 8px;
`

export const SC_ControlBtn = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-secondary);
  transition: all var(--transition-fast);
  border-radius: var(--ui-radius-sm);

  &:hover {
    color: var(--color-text-primary);
    background: var(--color-overlay-5);
  }
`

export const SC_CategoriesList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
`

/** Категория — пункт навигации в оформлении Nuxt UI, как SC_TabsItem. */
export const SC_CategoriesItem = styled('button', selectedProps)`
  min-width: 0;
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: var(--ui-radius-md);
  background: none;
  border: none;
  cursor: pointer;
  transition:
    background-color var(--transition-quick),
    color var(--transition-quick);
  color: var(--ui-text-muted);
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
  text-align: left;
  position: relative;
  opacity: 1;

  &:hover {
    background: rgb(var(--ui-bg-elevated-rgb) / 50%);
    color: var(--ui-text-highlighted);
  }

  ${(props) =>
    props.selected &&
    css`
      background: var(--ui-bg-elevated);
      color: var(--ui-primary);

      &:hover {
        background: var(--ui-bg-elevated);
        color: var(--ui-primary);
      }
    `}
`

export const SC_CategoriesIcon = styled('span', selectedProps)`
  font-size: 16px;
  width: 18px;
  text-align: center;
  flex-shrink: 0;
`

export const SC_CategoriesName = styled('span', selectedProps)`
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

export const SC_CategoryRow = styled('div', excludedProps)`
  display: flex;
  align-items: center;

  > button:not(:first-child) {
    min-height: 32px;
    min-width: 26px;
  }

  ${(props) =>
    props.excluded &&
    css`
      > button:first-child {
        text-decoration: line-through;
        opacity: 0.72;
      }

      > button[aria-pressed='true'] {
        color: var(--ui-error);
      }
    `}
`

export const SC_Fields = styled.div`
  display: grid;
  gap: 14px;

  label {
    display: grid;
    gap: 6px;
    min-width: 0;
  }

  small {
    color: var(--ui-text-muted);
    overflow-wrap: anywhere;
  }

  [role='alert'] {
    color: var(--ui-error);
  }
`

export const SC_DeleteConfirmRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
`
