import styled from 'vue3-styled-components'
export const SC_Viewer = styled.div`
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);

  small {
    color: var(--ui-text-muted);
  }

  pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  img,
  video,
  audio {
    max-width: 100%;
    max-height: 55vh;
    margin: auto;
  }

  button {
    display: flex;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    min-height: var(--orbit-target);
    border: 0;
    border-radius: var(--ui-radius-md);
    padding: 8px 12px;
    background: var(--ui-bg-control);
  }

  button:hover {
    background: var(--orbit-soft);
  }

  button span {
    flex: 1;
    min-width: 0;
    text-align: start;
    overflow-wrap: anywhere;
  }
`
