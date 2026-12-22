import styled from 'vue3-styled-components'
import { Z_INDEX } from '@/styles/design-tokens'

export const SC_Catalog = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  overflow-wrap: anywhere;

  .intro,
  article {
    background: var(--ui-bg-panel);
    box-shadow: var(--orbit-shadow);
    border-radius: var(--ui-radius-lg);
  }

  .intro {
    padding: var(--orbit-space);
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
  }

  h2,
  p {
    margin: 0;
  }

  h2 {
    font-size: 1.15rem;
  }

  p,
  small {
    color: var(--ui-text-muted);
  }

  [role='alert'] {
    color: var(--ui-error);
  }

  .filters,
  .tools-row,
  .tools-row a {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .filters {
    overflow-x: auto;
    padding: 3px;
  }

  .filters button {
    flex: none;
  }

  .tools-row {
    flex-wrap: wrap;
  }

  .tools-row a {
    font-size: var(--orbit-font-sm);
    color: var(--ui-primary);
    min-height: var(--orbit-target);
    padding-inline: 12px;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
    gap: 12px;
  }

  article {
    position: relative;
  }

  .launch {
    border: none;
    border-radius: inherit;
    color: inherit;
    background: transparent;
    width: 100%;
    height: 100%;
    display: grid;
    align-content: start;
    text-align: start;
    gap: 9px;
    padding: 18px;
    cursor: pointer;
  }

  .launch:hover {
    background: var(--ui-bg-control);
  }

  img,
  b {
    width: 52px;
    height: 52px;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control);
    color: var(--ui-primary);
    display: grid;
    place-items: center;
    object-fit: contain;
  }

  article small {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .built-in {
    color: var(--ui-text-muted);
    font-size: 0.85rem;

    strong {
      color: var(--ui-primary);
      margin-inline-start: 8px;
    }
  }

  .buttons {
    position: absolute;
    top: 8px;
    right: 8px;
  }

  [aria-pressed='true'][data-icon] {
    color: var(--ui-primary);
  }

  .sentinel {
    height: 1px;
  }
`

export const SC_App = styled.main`
  position: fixed;
  inset: var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left);
  z-index: ${() => Z_INDEX.MINIAPP_FRAME};
  background: var(--ui-bg);

  iframe {
    display: block;
    border: 0;
    width: 100%;
    height: 100%;
  }

  > div {
    position: absolute;
    inset: 0;
    background: var(--ui-bg);
    display: grid;
    gap: 14px;
    justify-items: center;
    align-content: center;
    padding: var(--orbit-space);
    overflow-wrap: anywhere;
    text-align: center;
  }

  .exit {
    position: absolute;
    z-index: ${() => Z_INDEX.MINIAPP_PETAL};
    top: 12px;
    right: 12px;
    padding: 10px;
    box-shadow: var(--orbit-floating-shadow);

    span {
      display: none;
    }

    &.hint span,
    &:hover span,
    &:focus-visible span {
      display: inline;
    }
  }
`

export const SC_Content = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  overflow-wrap: anywhere;

  p {
    margin: 0;
  }

  .row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: space-between;
  }

  .total {
    background: var(--ui-bg-control);
    padding: 14px;
    border-radius: var(--ui-radius-md);
  }

  small {
    color: var(--ui-text-muted);
  }

  [role='alert'] {
    color: var(--ui-error);
  }

  .thumb {
    width: 80px;
    max-height: 60px;
    object-fit: cover;
  }

  progress {
    width: 100%;
    accent-color: var(--ui-primary);
  }
`
