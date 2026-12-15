import { BREAKPOINTS } from '@/styles/design-tokens'
import styled from 'vue3-styled-components'

export const SC_Period = styled.div`
  display: grid;
  gap: 8px;
  font-size: var(--orbit-font-sm);

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .line.presets {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }

    .presets button {
      padding-inline: 4px;
    }
  }

  button,
  input {
    min-height: var(--orbit-target);
    padding: 5px 10px;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control);
    color: var(--orbit-ink);
    border: 0;
    cursor: pointer;
  }

  button[aria-pressed='true'] {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  small button {
    flex: none;
    max-width: 50%;
  }

  small {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    min-height: var(--orbit-target);
  }
`
export const SC_Chart = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;

  .plot {
    position: relative;
    overflow: hidden;
  }

  .values {
    position: absolute;
    top: 0;
    left: 0;
    max-width: 100%;
    padding: 10px;
    background: var(--ui-bg-panel);
    border-radius: var(--ui-radius-md);
    box-shadow: var(--orbit-shadow);
    pointer-events: none;
    font-size: var(--orbit-font-sm);
  }

  .values div,
  .line button {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .values div b {
    margin-left: auto;
  }

  .line button {
    padding: 4px;
    min-height: 32px;
    background: none;
    color: var(--orbit-ink);
    font-size: var(--orbit-font-sm);
    border: none;
    cursor: pointer;
  }

  .line button[aria-pressed='false'] {
    text-decoration: line-through;
    color: var(--ui-text-muted);
  }

  .table {
    overflow: auto;
    max-height: 400px;
  }

  table {
    font-size: var(--orbit-font-sm);
    white-space: nowrap;
    width: 100%;
    text-align: right;
  }

  th,
  td {
    padding: 7px;
    border-bottom: 1px solid var(--ui-border);
  }

  th {
    position: sticky;
    top: 0;
    background: var(--ui-bg-panel);
  }
`
export const SC_Key = styled('span', { color: String })`
  width: 10px;
  height: 10px;
  border-radius: var(--ui-radius-full);
  flex: none;
  background: ${(p: { color?: string }) => p.color ?? 'currentColor'};
`
export const SC_Heat = styled.div`
  overflow: auto;
  padding: 4px;
  font-size: var(--orbit-font-sm);

  .hours {
    display: grid;
    grid-template-columns: 3.5rem repeat(24, minmax(18px, 1fr));
    gap: 3px;
    margin-bottom: 3px;
  }

  button {
    height: 24px;
    cursor: pointer;
    border: none;
    border-radius: var(--ui-radius-xs);
    background: var(--ui-primary);
  }

  .l0 {
    background: var(--ui-bg-control);
  }

  .l1 {
    opacity: 0.12;
  }

  .l2 {
    opacity: 0.22;
  }

  .l3 {
    opacity: 0.32;
  }

  .l4 {
    opacity: 0.45;
  }

  .l5 {
    opacity: 0.58;
  }

  .l6 {
    opacity: 0.72;
  }

  .l7 {
    opacity: 0.86;
  }

  button:focus-visible {
    outline: 2px solid var(--ui-text);
    opacity: 1;
  }
`
