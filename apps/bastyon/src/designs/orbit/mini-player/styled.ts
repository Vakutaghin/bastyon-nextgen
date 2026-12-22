import styled from 'vue3-styled-components'
import { BREAKPOINTS, LAYOUT, Z_INDEX } from '@/styles/design-tokens'

export const SC_Dock = styled.div`
  --nav: 0px;
  --rail: 0px;
  position: fixed;
  z-index: ${() => Z_INDEX.DROPDOWN - 2};
  bottom: calc(var(--safe-bottom) + var(--nav) + 8px);
  left: calc(var(--safe-left) + var(--rail) + 6px);
  right: calc(var(--safe-right) + 6px);
  margin-inline: auto;
  max-width: 42rem;
  max-height: calc(100vh - var(--nav) - var(--safe-top) - var(--safe-bottom) - 16px);
  overflow: auto;
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  border: 1px solid var(--ui-border);
  box-shadow: var(--orbit-floating-shadow);
  padding: 0 12px 10px;

  &[data-mode='compact'] {
    --nav: var(--orbit-nav-space);
  }

  &[data-mode='rail'] {
    --rail: ${() => LAYOUT.RAIL_WIDTH};
  }

  html[data-keyboard='open'] & {
    display: none;
  }

  .controls,
  .info,
  small {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: 6px;
  }

  .info {
    flex: 1;
    gap: 12px;
    border: 0;
    padding: 0;
    text-align: start;
    background: transparent;
    cursor: pointer;
    min-height: var(--orbit-target);
  }

  .art {
    display: grid;
    flex: none;
    place-items: center;
    width: 44px;
    height: 44px;
    background: var(--orbit-soft);
    color: var(--ui-primary);
    border-radius: var(--ui-radius-md);
    overflow: hidden;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .track,
  strong,
  small span,
  small[role='alert'] {
    min-width: 0;
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  small {
    color: var(--ui-text-muted);
  }

  small[role='alert'] {
    color: var(--orbit-error);
  }

  time {
    flex: none;
    font-variant-numeric: tabular-nums;
    font-size: 0.75rem;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    padding-inline: 6px;
    border-radius: var(--ui-radius-md);

    .controls {
      gap: 0;
    }

    .info {
      padding-left: 5px;
      font-size: var(--orbit-font-sm);
    }

    .art,
    small span {
      display: none;
    }

    time {
      flex: 0 1 auto;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
`

export const SC_Seek = styled.div`
  position: relative;
  display: grid;
  align-items: center;
  height: 24px;
  margin-inline: 5px;

  progress {
    display: block;
    border: 0;
    width: 100%;
    min-width: 0;
    height: 4px;
    appearance: none;
    background: var(--orbit-soft);
    border-radius: var(--ui-radius-full);
    overflow: hidden;
  }

  progress::-webkit-progress-bar {
    background: var(--orbit-soft);
  }

  progress::-webkit-progress-value {
    background: var(--orbit-cta);
  }

  progress::-moz-progress-bar {
    background: var(--orbit-cta);
  }

  input {
    position: absolute;
    left: -5px;
    width: calc(100% + 10px);
    height: 100%;
    background: transparent;
    appearance: none;
    cursor: pointer;
    margin: 0;
  }

  input::-webkit-slider-thumb {
    appearance: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--ui-primary);
  }
`

export const SC_Queue = styled.div`
  .head {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 8px;
  }

  .head > :first-child {
    min-width: 0;
    flex: 1;
    text-align: start;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .head > button:first-child {
    background: transparent;
    cursor: pointer;
    color: var(--ui-primary);
    font-weight: 600;
    min-height: var(--orbit-target);
    border: 0;
  }
`

export const SC_Tracks = styled.div`
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  button {
    background: transparent;
    border: 0;
    cursor: pointer;
    text-align: start;
    display: grid;
    width: 100%;
    grid-template-columns: 24px minmax(0, 1fr) auto;
    gap: 8px;
    align-items: center;
    border-radius: var(--ui-radius-md);
    padding: 8px 12px;
    min-height: var(--orbit-target);
    font-size: var(--orbit-font-sm);
    scroll-margin-block: 8px;
  }

  button:hover {
    background: var(--ui-bg-control);
  }

  button[aria-current] {
    background: var(--orbit-soft);
    color: var(--ui-primary);
    font-weight: 600;
  }

  .track,
  small {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  small,
  time,
  button > span:first-child {
    color: var(--ui-text-muted);
    font-variant-numeric: tabular-nums;
    font-size: 0.8125rem;
  }
`

export const SC_Album = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  padding: 6px;
  gap: 6px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-lg);

  .summary {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px;
    background: linear-gradient(115deg, var(--ui-bg-control), var(--orbit-violet-bg));
    border-radius: var(--ui-radius-md);
  }

  .art {
    position: relative;
    overflow: hidden;
    flex: none;
    display: grid;
    place-items: center;
    width: 60px;
    height: 60px;
    border: none;
    border-radius: var(--ui-radius-md);
    color: var(--orbit-white);
    background: var(--orbit-cta);
    cursor: pointer;
  }

  img {
    position: absolute;
    width: 100%;
    height: 100%;
    object-fit: cover;
    filter: brightness(0.55);
  }

  svg {
    position: relative;
  }

  .loading {
    animation: orbit-revolve 1s linear infinite;
  }

  .details {
    flex: 1;
    min-width: 0;
  }

  strong {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  small {
    display: block;
    color: var(--ui-text-muted);
    font-variant-numeric: tabular-nums;
  }

  small[role='alert'] {
    color: var(--orbit-error);
  }
`

export const SC_Consent = styled.div`
  display: grid;
  gap: 10px;
  padding: 12px;
  font-size: var(--orbit-font-sm);
  overflow-wrap: anywhere;
`
