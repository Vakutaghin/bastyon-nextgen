import styled from 'vue3-styled-components'

export const SC_Editor = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 15px;

  .avatar,
  summary,
  li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .portrait {
    width: clamp(52px, 16vw, 68px);
    aspect-ratio: 1;
    border-radius: 50%;
    display: grid;
    place-items: center;
    flex: none;
    background: var(--orbit-cta);
    color: var(--orbit-white);
    font-size: 1.55rem;
    font-weight: 650;
    position: relative;
  }

  .portrait img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: inherit;
    position: absolute;
    inset: 0;
  }

  .avatar button {
    font-size: var(--orbit-font-sm);
    padding-inline: 10px;
  }

  .avatar [data-icon],
  li button,
  [role='alert'] {
    color: var(--orbit-error);
  }

  .field,
  .wallets {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 7px;
    font-weight: 560;
  }

  textarea,
  select {
    width: 100%;
    min-width: 0;
    min-height: var(--orbit-target);
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control);
    border: 1px solid var(--ui-border);
    padding: 10px 14px;
    font-size: 1rem;
    font-weight: 450;
  }

  textarea {
    line-height: 1.45;
    resize: vertical;
  }

  textarea:focus,
  select:focus {
    border-color: var(--ui-primary);
    box-shadow: 0 0 0 3px var(--orbit-ring);
    outline: none;
  }

  textarea[aria-invalid='true'] {
    border-color: var(--orbit-error);
  }

  textarea::placeholder,
  small {
    color: var(--ui-text-muted);
    opacity: 1;
  }

  small,
  li {
    font-size: var(--orbit-font-sm);
    font-weight: 440;
    line-height: 1.45;
  }

  summary {
    list-style: none;
    cursor: pointer;
    min-height: var(--orbit-target);
    color: var(--ui-primary);
    font-weight: 590;
    font-size: var(--orbit-font-sm);
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary b {
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-full);
    padding: 2px 7px;
  }

  summary svg {
    flex: none;
  }

  summary svg:last-child {
    margin-left: auto;
  }

  details[open] summary svg:last-child {
    transform: rotate(180deg);
  }

  .wallets {
    gap: 12px;
    padding-block: 4px;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    border-bottom: 1px solid var(--ui-border);
    padding-block: 8px;
    justify-content: space-between;
  }

  li span {
    display: block;
    color: var(--ui-text-muted);
  }
`
