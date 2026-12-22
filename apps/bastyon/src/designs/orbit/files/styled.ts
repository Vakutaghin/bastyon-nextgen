import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Node = styled.section`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  padding: var(--orbit-space);
  gap: 18px;
  border-radius: var(--ui-radius-lg);
  background: linear-gradient(145deg, var(--ui-bg-control), var(--ui-bg-panel) 55%);
  box-shadow: var(--orbit-shadow);
  overflow-wrap: anywhere;

  .summary,
  .actions,
  .remote {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .summary,
  .actions {
    flex-wrap: wrap;
  }

  .cube {
    display: grid;
    place-items: center;
    background: var(--orbit-cta);
    color: var(--orbit-white);
    border-radius: var(--ui-radius-md);
    width: 54px;
    height: 54px;
  }

  .status {
    flex: 1 1 8rem;
    min-width: 0;
  }

  strong {
    font-size: var(--orbit-font-title);
  }

  strong span,
  p,
  small {
    color: var(--ui-text-muted);
  }

  p,
  small {
    display: block;
    margin: 0;
    font-size: var(--orbit-font-sm);
  }

  .online {
    color: var(--orbit-sky);
  }

  .remote {
    border-top: 1px solid var(--ui-border);
    padding-top: 16px;
    align-items: flex-start;
    color: var(--ui-primary);
  }

  .remote svg {
    flex: none;
  }

  .remote button {
    background: none;
    border: none;
    font-size: var(--orbit-font-sm);
    font-weight: 600;
    color: inherit;
    text-align: left;
    padding: 8px 0;
    cursor: pointer;
  }

  progress {
    width: 100%;
    accent-color: var(--ui-primary);
  }

  [role='alert'] {
    color: var(--orbit-error);
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .actions button {
      flex: 1 1 14rem;
    }
  }
`
export const SC_Tools = styled.div`
  padding: 8px;
  border-radius: var(--ui-radius-lg);
  background: var(--ui-bg-panel);

  input {
    text-overflow: ellipsis;
  }
`
export const SC_List = styled.section`
  min-width: 0;
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  padding: var(--orbit-space);
  overflow-wrap: anywhere;

  h2 {
    font-size: 1.12rem;
    margin: 0 0 6px;
  }

  h2 span {
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
    margin-left: 4px;
  }

  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 0;
    flex-wrap: wrap;
  }

  li + li {
    border-top: 1px solid var(--ui-border);
  }

  li:last-child {
    padding-bottom: 0;
  }

  .icon {
    display: grid;
    place-items: center;
    border-radius: var(--ui-radius-md);
    width: 44px;
    height: 44px;
    background: var(--ui-bg-control);
    color: var(--ui-primary);
  }

  .violet {
    color: var(--orbit-violet);
    background: var(--orbit-violet-bg);
  }

  .body {
    flex: 1 1 10rem;
    min-width: 0;
    display: flex;
    gap: 3px 10px;
    align-items: center;
    flex-wrap: wrap;
  }

  .body strong,
  .body button {
    flex-basis: 100%;
    text-align: left;
    padding: 0;
    border: none;
    background: none;
    font-weight: 620;
  }

  .body button {
    color: var(--ui-primary);
    cursor: pointer;
  }

  .controls {
    display: flex;
    margin-left: auto;
  }

  small {
    color: var(--ui-text-muted);
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  small svg {
    flex: none;
  }

  .failed {
    color: var(--orbit-error);
  }

  .pinned {
    color: var(--orbit-sky);
  }
`
export const SC_Form = styled.div`
  &,
  form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }

  p {
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
    margin: 0;
  }

  p[role='alert'] {
    color: var(--orbit-error);
  }

  img {
    justify-self: center;
    max-width: 100%;
    height: auto;
  }

  .line {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  input,
  select,
  .recent {
    width: 100%;
    min-width: 0;
    padding: 8px 12px;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control);
    border: 1px solid var(--ui-border);
    min-height: var(--orbit-target);
    color: var(--orbit-ink);
    text-overflow: ellipsis;
    font-size: var(--orbit-font-sm);
  }

  .recent {
    white-space: nowrap;
    overflow: hidden;
    color: var(--ui-primary);
    cursor: pointer;
  }
`
