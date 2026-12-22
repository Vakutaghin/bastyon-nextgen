import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Stream = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--gap, 12px);

  .sentinel {
    height: 1px;
  }
`

export const SC_Notice = styled.div`
  display: grid;
  text-align: center;
  justify-items: center;
  gap: 12px;
  color: var(--ui-text-muted);
  padding: var(--orbit-space);
  border-radius: var(--ui-radius-lg);
  background: var(--ui-bg-panel);
`

export const SC_Filters = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  border: 1px solid var(--ui-border);
  padding: 5px;
  border-radius: var(--ui-radius-lg);
  background: var(--ui-bg-panel);

  button {
    display: flex;
    gap: 6px;
    align-items: center;
    justify-content: center;
    padding: 6px 12px;
    min-height: var(--orbit-target);
    border: 0;
    background: none;
    color: var(--orbit-ink);
    border-radius: var(--ui-radius-full);
    font-size: var(--orbit-font-sm);
    font-weight: 600;
    cursor: pointer;
  }

  button:last-child {
    margin-left: auto;
    color: var(--ui-primary);
    background: var(--ui-bg-control);
  }

  svg {
    flex: none;
  }

  button:hover {
    color: var(--ui-primary);
    background: var(--orbit-soft);
  }

  b {
    color: var(--ui-primary);
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    button {
      padding: 5px;
      gap: 4px;
    }
  }
`

export const SC_Chips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;

  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 36px;
    max-width: 100%;
    padding: 5px 11px;
    border-radius: var(--ui-radius-md);
    border: 0;
    background: var(--ui-bg-control);
    color: var(--ui-primary);
    font-size: var(--orbit-font-sm);
    line-height: 1.3;
    font-weight: 550;
    overflow-wrap: anywhere;
    cursor: pointer;
  }

  button:hover {
    background: var(--orbit-soft);
  }

  button[aria-pressed='true'] {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  button[data-excluded='true'] {
    color: var(--orbit-error);
  }

  button > span {
    width: 22px;
    height: 22px;
    background: none;
  }

  svg {
    flex: none;
    max-width: 100%;
    max-height: 100%;
  }

  small {
    color: var(--ui-text-muted);
  }
`

export const SC_Row = styled.div`
  display: flex;
  margin-left: auto;
  align-items: center;

  button[aria-pressed='true'] {
    color: var(--orbit-error);
    background: var(--ui-bg-control);
  }
`

export const SC_Category = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--ui-border);

  label {
    flex: 1 1 220px;
    min-width: 0;
    gap: 8px;
  }

  &[data-excluded='true'] label {
    color: var(--orbit-error);
    text-decoration: line-through;
  }
`

export const SC_Form = styled.form`
  display: grid;
  gap: 18px;
  grid-template-columns: minmax(0, 1fr);
`

export const SC_Settings = styled.div`
  h3 {
    margin: 22px 0 4px;
    font-size: 1rem;
  }

  p {
    margin: 0 0 12px;
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
  }

  label:last-child {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 14px;
  }

  input[type='number'] {
    width: 8rem;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    padding: 8px 12px;
    background: var(--ui-bg-control);
  }
`
