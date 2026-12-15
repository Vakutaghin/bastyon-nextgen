import styled from 'vue3-styled-components'

export const SC_Timeline = styled.div`
  position: absolute;
  bottom: 36px;
  left: 16px;
  right: 16px;
  height: 24px;
  touch-action: none;
  cursor: pointer;
  display: none;

  &.visible,
  &.mini,
  &.dragging {
    display: block;
  }

  &.mini {
    bottom: -11px;
    left: 0;
    right: 0;
    pointer-events: none;
  }

  .track,
  b,
  span {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    border-radius: var(--ui-radius-full);
    background: var(--orbit-track);
  }

  .track {
    width: 100%;
    height: 5px;
    overflow: hidden;
  }

  &.mini .track {
    height: 2px;
  }

  i,
  svg {
    position: absolute;
    inset: 0;
    fill: var(--orbit-video);
    background: var(--orbit-track);
  }

  svg {
    background: transparent;
  }

  .buffer {
    width: var(--progress-loaded);
  }

  .hover {
    width: var(--progress-hover);
  }

  .played {
    background: var(--orbit-progress);
    width: var(--progress-played);
  }

  b {
    left: var(--progress-played);
    width: 12px;
    height: 12px;
    transform: translate(-50%, -50%);
    background: var(--orbit-white);
    box-shadow: 0 0 0 2px var(--orbit-progress);
  }

  &.mini b {
    display: none;
  }

  span {
    top: auto;
    bottom: 22px;
    left: var(--progress-tip);
    transform: translateX(-50%);
    padding: 6px 12px;
    background: var(--orbit-shade);
    width: max-content;
    max-width: 95%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
  }
`
