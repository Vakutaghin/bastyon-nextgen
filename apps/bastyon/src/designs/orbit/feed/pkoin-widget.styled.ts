import styled from 'vue3-styled-components'

export const SC_Quote = styled.button`
  display: block;
  width: 100%;
  border: 0;
  padding: 0;
  font: inherit;
  font-variant-numeric: tabular-nums;
  color: inherit;
  text-align: start;
  background: transparent;
  cursor: pointer;
  overflow-wrap: anywhere;

  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 1.125rem;
    font-weight: 700;
    line-height: 1.18;
    letter-spacing: -0.03em;
  }

  .heading svg {
    flex: none;
    color: var(--ui-text-muted);
  }

  &:hover .heading,
  &:hover .heading svg {
    color: var(--ui-primary);
  }

  small span {
    color: var(--ui-text-muted);
  }

  .quote {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 12px;
    align-items: center;
    color: var(--ui-primary);
    margin-top: 12px;
  }

  .gain {
    color: var(--ui-success);
  }

  .loss {
    color: var(--orbit-error);
  }

  .quote svg {
    width: 100%;
    height: 46px;
  }

  strong {
    color: var(--ui-text);
    font-size: 1.5rem;
    letter-spacing: -0.035em;
  }

  small {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 0.8125rem;
    margin-top: 3px;
  }

  b {
    color: color-mix(in srgb, currentColor 80%, var(--ui-text));
  }
`
