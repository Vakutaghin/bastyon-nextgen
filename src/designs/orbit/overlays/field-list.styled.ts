import { Z_INDEX } from '@/styles/design-tokens'

export const fieldListStyles = `
  position: fixed;
  z-index: ${Z_INDEX.LOCAL_DROPDOWN_HIGH};
  background: var(--ui-bg-panel);
  box-shadow: var(--orbit-floating-shadow);
  overscroll-behavior: contain;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 3px;
  padding: 5px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-md);
  max-height: min(14rem, var(--ui-floating-available-height, 14rem));
  overflow: auto;
`
