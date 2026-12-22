import styled from 'vue3-styled-components'
export const SC_Settings = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  font-size: var(--orbit-font-sm);
  overflow-wrap: anywhere;

  h3,
  p {
    margin: 0;
  }

  p,
  small {
    color: var(--ui-text-muted);
  }

  .row,
  .options {
    display: flex;
    gap: 6px;
    align-items: center;
    min-width: 0;
  }

  .options {
    flex-wrap: wrap;
  }

  button.mentions-only[aria-pressed='true'] {
    background: var(--ui-primary);
    color: var(--ui-text-inverted);
  }

  .options button {
    flex: 1 auto;
    font-size: inherit;
    white-space: normal;
    line-height: 1.3;
  }

  .row {
    border-top: 1px solid var(--ui-border);
    padding-top: 10px;
  }

  .person {
    display: flex;
    flex: 1;
    min-width: 0;
    background: none;
    color: inherit;
    border: 0;
    padding: 0;
    text-align: start;
    cursor: pointer;
  }

  .person:disabled {
    cursor: default;
  }

  label {
    min-width: 0;
  }

  input:not([type='checkbox']),
  select {
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    color: inherit;
    padding: 10px;
    font: inherit;
    font-size: 1rem;
    min-width: 0;
    background: var(--ui-bg-control);
    width: 100%;
    box-sizing: border-box;
  }

  input[type='checkbox'] {
    accent-color: var(--ui-primary);
  }

  [role='alert'] {
    color: var(--orbit-error);
  }

  img.qr {
    width: 100%;
    max-width: 20rem;
    justify-self: center;
  }
`
export const SC_Post = styled.article`
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  padding: 14px;
  max-width: 38rem;
  box-sizing: border-box;
  width: 100%;
  margin: 5px auto;
  display: grid;
  gap: 8px;
  grid-template-columns: minmax(0, 1fr);
  color: var(--ui-text);

  button {
    border: none;
    background: none;
    padding: 0;
    color: inherit;
    cursor: pointer;
    font: inherit;
    min-width: 0;
  }

  img {
    width: 100%;
    max-height: 22rem;
    object-fit: contain;
    border-radius: var(--ui-radius-md);
  }

  .images {
    display: grid;
    gap: 5px;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  }

  .play {
    position: relative;
    min-height: 8rem;
    background: var(--orbit-cta);
    color: var(--orbit-white);
    border-radius: var(--ui-radius-md);
  }

  .play svg {
    position: absolute;
    inset: 0;
    margin: auto;
    filter: drop-shadow(0 1px 4px var(--ui-text));
  }

  .play small {
    position: absolute;
    bottom: 8px;
    left: 8px;
  }

  .bodyText {
    display: grid;
    text-align: start;
    gap: 8px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .stats {
    display: flex;
    gap: 5px;
    align-items: center;
    color: var(--ui-text-muted);
  }

  time {
    margin-left: auto;
  }
`
