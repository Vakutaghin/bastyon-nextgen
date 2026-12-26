import styled from 'vue3-styled-components'
import { CLOSE_PETAL, Z_INDEX } from '@/styles/design-tokens'

export const SC_Market = styled.section`
  /* Подпись выезжает поверх страницы. Отступ шапки всегда один и тот же. */
  --host-corner: ${() => CLOSE_PETAL.VISIBLE + 8}px;
  --host-button-bottom: ${() => CLOSE_PETAL.TOP + CLOSE_PETAL.HEIGHT + 4}px;
  position: fixed;
  inset: var(--safe-top, env(safe-area-inset-top, 0))
    var(--safe-right, env(safe-area-inset-right, 0)) var(--keyboard-height, 0)
    var(--safe-left, env(safe-area-inset-left, 0));
  isolation: isolate;
  z-index: ${() => Z_INDEX.MINIAPP_FRAME};
  overflow: auto;
  overscroll-behavior: contain;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);

  &:focus {
    outline: none;
  }

  .shell__tabbar {
    bottom: var(--keyboard-height, 0);
  }

  .market-status {
    display: grid;
    align-content: center;
    justify-items: center;
    text-align: center;
    padding: 24px;
    min-height: 100%;
    gap: 16px;
  }

  .market-status p {
    max-width: 32em;
    overflow-wrap: anywhere;
  }

  .market-status button {
    border: 0;
    border-radius: var(--ui-radius-xl);
    padding: 12px 20px;
    color: var(--on-primary, var(--color-white));
    background: var(--primary, var(--color-primary));
  }
`
