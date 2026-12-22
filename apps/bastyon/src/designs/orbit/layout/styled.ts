import styled from 'vue3-styled-components'
import { LAYOUT, Z_INDEX } from '@/styles/design-tokens'

export const SC_Shell = styled.div`
  --bound: 100%;
  --gap: clamp(14px, 1.6vw, 22px);
  --gutter: clamp(12px, 2vw, 32px);
  --bar: var(--orbit-header-height);
  --rail: 0px;
  --bottom: 0px;
  --left: 236px;
  --right: clamp(270px, 22vw, 308px);
  --top: calc(var(--safe-top) + var(--bar));
  min-height: 100vh;

  /* Отдельный слой размером с окно. Фиксированный фон длинной страницы
     заставляет браузер перерисовывать ленту при каждом шаге прокрутки. */
  &::before {
    content: '';
    position: fixed;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background: radial-gradient(ellipse at 15% 5%, var(--orbit-glow), transparent 52%);
  }

  &[data-width='limited'] {
    --bound: 1300px;
  }

  &[data-mode='compact'] {
    --bottom: var(--orbit-nav-space);
  }

  &[data-mode='rail'] {
    --rail: ${() => LAYOUT.RAIL_WIDTH};
  }

  html[data-keyboard='open'] & {
    --bottom: 0px;
    --safe-bottom: 0px;
  }
`

export const SC_Skip = styled.a`
  position: fixed;
  top: var(--safe-top);
  left: var(--safe-left);
  padding: 12px;
  background: var(--ui-bg-panel);
  color: var(--ui-primary);
  z-index: ${() => Z_INDEX.STICKY + 1};
  transform: translateY(-200%);

  &:focus {
    transform: none;
  }
`

export const SC_Columns = styled.div`
  --first: var(--left);
  --last: var(--right);
  display: grid;
  grid-template-columns: var(--first) minmax(0, 1fr) var(--last);
  gap: var(--gap);
  align-items: start;
  max-width: calc(var(--bound) + 2 * var(--gutter) + var(--safe-left) + var(--safe-right));
  margin: auto;
  padding: var(--gap) calc(var(--gutter) + var(--safe-right))
    calc(80px + var(--orbit-player-space, 0px) + var(--bottom) + var(--safe-bottom))
    calc(var(--gutter) + var(--safe-left) + var(--rail));

  &[data-left='slim'] {
    --first: 74px;
  }

  &[data-left='off'] {
    grid-template-columns: minmax(0, 1fr) var(--last);
  }

  &[data-right='false'] {
    grid-template-columns: var(--first) minmax(0, 1fr);
  }

  &[data-left='off'][data-right='false'] {
    grid-template-columns: minmax(0, 1fr);
  }

  > aside {
    position: sticky;
    top: calc(var(--top) + var(--gap));
    max-height: calc(
      100vh - var(--top) - 2 * var(--gap) - var(--orbit-player-space, 0px) - var(--safe-bottom)
    );
    max-height: calc(
      100dvh - var(--top) - 2 * var(--gap) - var(--orbit-player-space, 0px) - var(--safe-bottom)
    );
    overflow: auto;
    scrollbar-width: none;
    border-radius: var(--ui-radius-lg);
  }

  > aside::-webkit-scrollbar {
    display: none;
  }

  > aside:first-child {
    padding: 12px;
    background: var(--ui-bg-panel);
    border: 1px solid var(--ui-border);
    box-shadow: var(--orbit-shadow);
  }

  main {
    min-width: 0;
    scroll-margin-top: var(--top);
    outline: none;
    overflow-wrap: anywhere;
  }

  .tools {
    display: flex;
    align-items: center;
    margin-bottom: var(--gap);
  }

  .space {
    flex: 1;
  }

  h1 {
    font-size: clamp(1.25rem, 2.3vw, 1.9rem);
    margin: 0 4px 0 0;
    letter-spacing: -0.04em;
    line-height: 1.15;
  }
`

export const SC_Top = styled.div`
  display: flex;
  justify-content: center;

  button {
    position: fixed;
    z-index: ${() => Z_INDEX.LOCAL_DROPDOWN_HIGH};
    bottom: calc(var(--safe-bottom) + var(--bottom) + var(--orbit-player-space, 0px) + 16px);
    box-shadow: var(--orbit-floating-shadow);
  }

  html[data-keyboard='open'] & {
    display: none;
  }
`
