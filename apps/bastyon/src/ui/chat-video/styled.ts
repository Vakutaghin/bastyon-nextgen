import styled from 'vue3-styled-components'
export const SC_Review = styled.div`
  dialog:has(> &) {
    margin: auto;
    padding: 18px;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-panel, var(--ui-bg));
    color: var(--ui-text);
    max-height: 88dvh;
    overflow: auto;
  }
  box-sizing: border-box;
  width: min(430px, 76vw);
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;

  video {
    width: 100%;
    max-height: 48dvh;
    background: var(--ui-bg-muted);
  }

  div {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
  }

  button {
    font: inherit;
    border: 0;
    cursor: pointer;
    background: var(--ui-bg-control, var(--ui-bg-elevated));
    color: var(--ui-text);
    padding: 10px 14px;
    border-radius: var(--ui-radius-md);
  }

  button:disabled {
    opacity: 0.55;
    cursor: default;
  }

  div button:last-child {
    background: var(--ui-primary);
    color: var(--ui-bg-panel, var(--ui-bg));
  }
`
