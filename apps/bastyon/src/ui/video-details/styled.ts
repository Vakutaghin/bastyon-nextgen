import styled from 'vue3-styled-components'

export const SC_VideoDetails = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
  color: var(--ui-text-muted);

  &.post-video-details {
    margin-bottom: 12px;
  }

  span,
  button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  span {
    margin-inline-end: 6px;
  }

  button {
    min-height: 32px;
    padding: 4px 10px;
    border: none;
    border-radius: var(--ui-radius-md);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    color: var(--ui-primary);
    background: var(--ui-bg-control, var(--ui-bg-muted));
  }

  button:hover,
  button:focus-visible {
    background: var(--orbit-soft, var(--ui-bg-elevated));
  }

  button:disabled {
    cursor: wait;
    opacity: 0.6;
  }

  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
  }
`
