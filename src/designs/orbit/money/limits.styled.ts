import styled from 'vue3-styled-components'

export const SC_Limits = styled.div`
  display: grid;
  gap: 14px;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;

  .stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  .stats > div,
  section {
    background: var(--ui-bg-panel);
    border-radius: var(--ui-radius-lg);
    padding: var(--orbit-space);
    box-shadow: var(--orbit-shadow);
  }

  .stats > div {
    display: grid;
    gap: 4px;
    background:
      radial-gradient(ellipse at top right, var(--orbit-soft), transparent 80%), var(--ui-bg-panel);
  }

  .stats strong {
    font-size: var(--orbit-font-title);
  }

  h2 {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font-size: 1.0625rem;
  }

  svg,
  strong {
    color: var(--ui-primary);
    flex: none;
  }

  ul {
    padding: 0;
    margin: 8px 0 0;
  }

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px 14px;
    padding-block: 14px;
  }

  li:last-child {
    padding-bottom: 0;
  }

  .value,
  small,
  p {
    color: var(--ui-text-muted);
  }

  [data-reached='true'] strong {
    color: var(--orbit-error);
  }

  progress {
    grid-column: 1/-1;
    appearance: none;
    width: 100%;
    height: 6px;
    border: 0;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-full);
    overflow: hidden;
  }

  progress::-webkit-progress-bar {
    background: var(--ui-bg-control);
  }

  progress::-webkit-progress-value {
    background: var(--orbit-cta);
    border-radius: var(--ui-radius-full);
  }

  progress::-moz-progress-bar {
    background: var(--orbit-cta);
  }
`
