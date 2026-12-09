import styled from 'vue3-styled-components'
import { Z_INDEX } from '@/styles/design-tokens'

export const SC_CallPanel = styled.section`
  position: fixed;
  z-index: ${() => String(Z_INDEX.MESSENGER_FULLSCREEN + 1)};
  inset-inline-end: max(12px, env(safe-area-inset-right));
  top: max(12px, env(safe-area-inset-top));
  width: min(360px, calc(100vw - 24px));
  max-height: 85vh;
  overflow: auto;
  box-sizing: border-box;
  padding: 16px;
  border: 1px solid var(--ui-border-accented);
  border-radius: var(--ui-radius-xl);
  background: var(--ui-bg);
  color: var(--ui-text);
  box-shadow: 0 4px 18px var(--ui-border-accented);
  overflow-wrap: anywhere;

  p {
    margin: 6px 0;
  }

  summary {
    cursor: pointer;
  }
`
export const SC_CallActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;

  button {
    cursor: pointer;
    border: 1px solid var(--ui-border-accented);
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-elevated);
    color: var(--ui-text-highlighted);
    padding: 5px 10px;
    min-height: 32px;
  }

  button:disabled {
    cursor: default;
    opacity: 0.6;
  }
`
