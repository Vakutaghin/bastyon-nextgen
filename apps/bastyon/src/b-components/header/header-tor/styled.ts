import styled from 'vue3-styled-components'
import { nuxtField } from '@/styles/field-styles'

export const SC_TorWrapper = styled('div', { variant: String })`
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 6px;
  border-radius: var(--ui-radius-md);
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
  color: ${(p) => {
    switch (p.variant) {
      case 'ready':
        return 'var(--ui-success)'
      case 'busy':
        return 'var(--ui-info)'
      case 'failed':
        return 'var(--ui-error)'
      default:
        return 'var(--ui-text-dimmed)'
    }
  }};

  &:hover {
    background-color: var(--ui-bg-elevated);
  }
`

export const SC_TorMenu = styled.div`
  background: var(--ui-bg);
  border-radius: var(--ui-radius-md);
  box-shadow:
    0 0 0 1px var(--ui-border),
    var(--ui-shadow-lg);
  padding: 12px;
  min-width: min(320px, calc(100vw - 16px));
  box-sizing: border-box;
  max-width: min(380px, calc(100vw - 16px));
  overflow-wrap: anywhere;

  > * {
    flex-shrink: 0;
    min-width: 0;
  }
  /* Подключение, Tor и мосты не помещаются на телефоне — меню прокручивается. */
  max-height: var(--ui-floating-available-height, calc(100dvh - 72px));
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
`

export const SC_TorRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

export const SC_TorTitle = styled.div`
  font-weight: 600;
  font-size: 14px;
  color: var(--ui-text-highlighted);
`

export const SC_TorBridgeTitle = styled(SC_TorTitle)`
  font-size: 12px;
`

export const SC_TorStatusLine = styled.div`
  font-size: 12px;
  color: var(--color-text-secondary);
`

export const SC_TorProgressOuter = styled.div`
  width: 100%;
  height: 4px;
  background: var(--color-overlay-6);
  border-radius: var(--ui-radius-xs);
  overflow: hidden;
`

export const SC_TorProgressInner = styled('div', { pct: Number })`
  height: 100%;
  width: ${(p) => Math.max(0, Math.min(100, p.pct ?? 0))}%;
  background: var(--ui-primary);
  transition: width var(--transition-normal);
`

export const SC_TorBridgeBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--color-bg-hover);
`

export const SC_TorTextarea = styled.textarea`
  ${nuxtField}
  min-height: 80px;
  resize: vertical;
  font-family: var(--font-family-mono);
  font-size: 12px;
  line-height: 18px;
`

export const SC_TorActions = styled.div`
  display: flex;
  gap: 8px;
  justify-content: flex-end;
`

export const SC_TorHint = styled.div`
  font-size: 12px;
  color: var(--ui-text-dimmed);
`

/** Варианты мостов столбиком: шесть в строку не помещаются. */
export const SC_TorRadioColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`

export const SC_TorInlineActions = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
`

export const SC_TorWarning = styled.div`
  font-size: 12px;
  color: var(--ui-warning);
`

export const SC_NetBlock = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
`

export const SC_TorDivider = styled.div`
  height: 1px;
  background: var(--ui-border);
`
