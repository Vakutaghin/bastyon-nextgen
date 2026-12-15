import styled from 'vue3-styled-components'

export const SC_Composer = styled.form`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  margin: 6px 0;
  scroll-margin-top: calc(var(--top, 0px) + 12px);
  scroll-margin-bottom: calc(var(--bottom, 0px) + var(--safe-bottom) + 16px);
  padding: 8px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-md);
  background: var(--ui-bg-control);
  color: var(--ui-text);

  &:focus-within {
    border-color: var(--ui-primary);
    box-shadow: 0 0 0 3px var(--orbit-soft);
  }

  textarea {
    font: inherit;
    color: inherit;
    font-size: 1rem;
    line-height: 1.45;
    background: transparent;
    border: 0;
    width: 100%;
    padding: 6px 8px;
    outline: none;
    resize: none;
    min-height: 3.5rem;
    max-height: min(35vh, 14rem);
  }

  textarea::placeholder {
    color: var(--ui-text-muted);
  }

  small {
    padding-inline: 8px;
    color: var(--ui-text-muted);
  }

  small[data-over='true'] {
    color: var(--orbit-error);
  }

  .replying,
  .tools,
  .attachments {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .replying {
    padding-left: 8px;
    color: var(--ui-primary);
    border-bottom: 1px solid var(--ui-border);
  }

  .replying button,
  .tools button:last-child {
    margin-left: auto;
  }

  .tools {
    flex-wrap: wrap;
  }

  .mentions {
    display: grid;
    max-height: min(30vh, 12rem);
    overflow: auto;
    overscroll-behavior: contain;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-panel);
  }

  .mentions button {
    font: inherit;
    background: transparent;
    color: inherit;
    border: none;
    text-align: start;
    padding: 8px 14px;
    min-height: var(--orbit-target);
    cursor: pointer;
    overflow-wrap: anywhere;
  }

  .mentions button:hover,
  .mentions button[data-current='true'] {
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }

  .attachments {
    flex-wrap: wrap;
  }

  .attachments div {
    position: relative;
    width: 78px;
    height: 78px;
  }

  .attachments img {
    width: 100%;
    height: 100%;
    border-radius: var(--ui-radius-md);
    object-fit: cover;
  }

  .attachments button {
    position: absolute;
    top: 0;
    right: 0;
    background: var(--ui-bg-panel);
  }
`
