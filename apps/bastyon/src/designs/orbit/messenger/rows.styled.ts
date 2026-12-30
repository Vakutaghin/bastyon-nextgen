import styled from 'vue3-styled-components'

export const SC_Row = styled.div`
  --summary-size: 44px;
  --summary-gap: 10px;
  display: flex;
  align-items: center;
  border-radius: var(--ui-radius-md);

  &[data-selected='true'] {
    box-shadow: inset 3px 0 var(--ui-primary);
  }

  &[data-selected='true'],
  &:hover,
  &:focus-within {
    background: var(--ui-bg-control);
  }

  .main {
    display: flex;
    flex: 1;
    min-width: 0;
    padding: 12px 0 12px 10px;
    align-items: center;
    gap: 5px;
    border-radius: inherit;
    text-align: start;
    border: 0;
    background: transparent;
  }

  button.main {
    cursor: pointer;
  }

  .main small {
    display: block;
    white-space: nowrap;
    text-overflow: ellipsis;
    margin-top: 3px;
  }

  .main strong svg {
    flex: none;
    color: var(--ui-text-muted);
  }

  &[data-channel] .symbol {
    color: var(--orbit-violet);
    background: var(--orbit-violet-bg);
  }

  &[data-group='true'] .symbol {
    color: var(--orbit-sky);
    background: var(--orbit-sky-bg);
  }

  time {
    margin-left: auto;
    color: var(--ui-text-muted);
    font-weight: 450;
    font-size: 0.75rem;
    white-space: nowrap;
    flex: none;
  }

  .main small [data-seen] {
    margin-inline-end: 0.3em;
  }

  .main .invite,
  .main .call,
  .main small [data-seen='true'] {
    color: var(--ui-primary);
  }

  .main .call {
    display: flex;
    gap: 5px;
    align-items: center;
  }

  .failed {
    color: var(--orbit-error);
  }

  &[data-preview='false'] .main {
    position: relative;
  }

  &[data-preview='false'][data-unread='true'] .main small {
    padding-right: 38px;
  }

  &[data-preview='false'] .main b {
    position: absolute;
    right: 0;
    bottom: 11px;
  }

  .main.hit {
    padding-right: 10px;
  }

  .mention {
    border: 0;
    background: transparent;
    cursor: pointer;
    padding: 8px 0;
  }

  .mention b,
  .main b {
    display: inline-flex;
    flex: none;
    justify-content: center;
    gap: 3px;
    white-space: nowrap;
  }

  b.muted {
    background: var(--ui-text-muted);
    color: var(--ui-bg-panel);
  }

  b.dot {
    padding: 0;
    width: 8px;
    height: 8px;
    min-width: 0;
  }

  mark {
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }

  &[data-preview='true'] {
    max-width: 32rem;
    width: 100%;
    background: var(--ui-bg-panel);
    padding: 14px;
    box-shadow: var(--orbit-shadow);
    flex-wrap: wrap;

    .main {
      padding: 0;
    }

    .main small {
      white-space: normal;
      overflow-wrap: anywhere;
    }

    .main strong {
      flex-wrap: wrap;
    }

    .main strong > span:first-child {
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }
`

export const SC_Invite = styled.div`
  --summary-size: 64px;
  max-width: 25rem;
  width: 100%;
  padding: var(--orbit-space);
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  text-align: center;
  overflow-wrap: anywhere;

  > span {
    justify-content: center;
  }

  .text {
    display: none;
  }

  h3 {
    margin: 16px 0 8px;
  }

  p {
    margin: 0 0 20px;
    color: var(--ui-text-muted);
  }

  [role='alert'] {
    color: var(--orbit-error);
  }

  > div {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }

  > div button {
    flex: auto;
  }
`

export const SC_Block = styled.div`
  display: grid;
  gap: 8px;

  label {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: var(--orbit-target);
    cursor: pointer;
  }

  input {
    accent-color: var(--ui-primary);
    height: 19px;
    width: 19px;
    flex: none;
  }

  p {
    color: var(--ui-text-muted);
    margin: 0;
  }
`
