import styled from 'vue3-styled-components'

export const SC_Map = styled.div`
  canvas {
    width: 100%;
    height: clamp(260px, 44vh, 460px);
    display: block;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
    cursor: grab;
    touch-action: none;
  }

  canvas:active {
    cursor: grabbing;
  }

  .row label {
    display: flex;
    align-items: center;
  }

  .scroll button {
    text-align: left;
  }

  .scroll {
    max-height: 180px;
  }

  code {
    user-select: text;
  }

  .selection {
    border-left: 3px solid var(--ui-primary);
  }

  button[aria-pressed='true'] {
    border-color: var(--ui-primary);
  }
`
