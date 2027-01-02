import styled from 'vue3-styled-components'
import { TRANSITIONS, Z_INDEX } from '@/styles/design-tokens'

export const SC_Player = styled.div`
  position: relative;
  width: 100%;
  max-width: min(100%, calc((78vh - var(--controls-height, 0px)) * var(--video-aspect, 1.7778)));
  margin: auto;
  aspect-ratio: var(--video-aspect, 1.7778);
  background: var(--orbit-video);
  color: var(--orbit-white);
  border-radius: var(--ui-radius-md);
  user-select: none;
  touch-action: pan-y pinch-zoom;
  isolation: isolate;
  overflow: hidden;
  cursor: pointer;
  font-size: var(--orbit-font-sm);
  -webkit-tap-highlight-color: transparent;
  -webkit-touch-callout: none;

  /* Сохраняем пропорции кадра, под панель отводим отдельное место. */
  &.controls-pinned {
    --controls-height: 68px;
    box-sizing: content-box;
    padding-bottom: var(--controls-height);
  }

  &.controls-pinned video,
  &.controls-pinned img,
  &.controls-pinned .wave,
  &.controls-pinned .loading {
    height: calc(100% - var(--controls-height));
  }

  &.controls-pinned .panel {
    background: transparent;
  }

  &.controls-pinned .panel button.start {
    top: calc((100% - var(--controls-height)) / 2);
  }

  &.wide {
    position: fixed;
    inset: 0;
    z-index: ${() => Z_INDEX.MODAL};
    max-width: none;
    width: 100%;
    height: 100%;
    border-radius: 0;
    touch-action: none;
  }

  &.pointer:focus,
  &.pointer button:focus {
    outline: none;
  }

  &.quiet {
    cursor: none;
  }

  video,
  img,
  .wave,
  .pending,
  .panel,
  .message,
  .loading {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
  }

  .wave {
    background: var(--orbit-scrim);
  }

  img.haze {
    filter: blur(18px);
    transform: scale(1.15);
    object-fit: cover;
    opacity: 0.5;
  }

  .pending {
    background: var(--ui-bg-control);
    animation: orbit-shimmer 1.4s linear infinite;
  }

  .loading {
    display: grid;
    place-content: center;
    background: var(--orbit-scrim);

    --orbit-brand: var(--orbit-white);
    --orbit-ring: var(--orbit-track);
  }

  .loading > * {
    transform: scale(0.42);
  }

  .panel {
    background: linear-gradient(transparent 50%, var(--orbit-shade));
    transition: opacity ${() => TRANSITIONS.QUICK};
    opacity: 0;
    visibility: hidden;
  }

  .panel.visible,
  .panel:focus-within {
    opacity: 1;
    visibility: visible;
  }

  .panel button,
  > button.start,
  .message button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 0;
    border-radius: var(--ui-radius-full);
    color: inherit;
    background: transparent;
    border: 0;
    cursor: pointer;
    pointer-events: auto;
    flex: none;
    min-width: 38px;
    height: 38px;
  }

  &.touch .panel button {
    min-width: var(--orbit-target);
    height: var(--orbit-target);
  }

  .panel button:hover,
  .panel button[aria-expanded='true'] {
    background: var(--orbit-track);
  }

  & .panel button.start,
  > button.start,
  .feedback {
    display: grid;
    place-items: center;
    width: clamp(48px, 11%, 68px);
    height: auto;
    aspect-ratio: 1;
    border-radius: 50%;
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    backdrop-filter: blur(12px);
    background: var(--orbit-shade);
    box-shadow: 0 0 0 1px var(--orbit-track);
    transition: background ${() => TRANSITIONS.FAST};
  }

  > button.start:hover,
  > button.start:focus-visible {
    background: var(--orbit-cta);
  }

  .panel button.source,
  .pill,
  .skip {
    position: absolute;
    top: 10px;
    left: 12px;
    max-width: 65%;
    border-radius: var(--ui-radius-full);
    padding: 6px 12px;
    background: var(--orbit-shade);
    backdrop-filter: blur(12px);
    height: auto;
    font-size: 0.8rem;
  }

  .panel button.source:hover {
    background: var(--orbit-cta);
  }

  .source span,
  .chapter {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .source svg {
    flex: none;
  }

  .pill,
  .skip,
  .feedback {
    pointer-events: none;
    z-index: 1;
  }

  .pill {
    left: 50%;
    transform: translateX(-50%);
  }

  .skip {
    top: 50%;
    transform: translateY(-50%);
  }

  .skip.right {
    left: auto;
    right: 12px;
  }

  .row {
    position: absolute;
    bottom: 4px;
    right: 8px;
    left: 8px;
    display: flex;
    align-items: center;
    pointer-events: auto;
    cursor: default;
  }

  .row input {
    width: 14%;
    max-width: 96px;
    margin: 0 6px;
    accent-color: var(--orbit-progress);
    cursor: pointer;
  }

  time {
    button.jump-time {
      width: auto;
      height: auto;
      display: inline;
      padding: 0;
      font: inherit;
      color: inherit;
      background: transparent;
      border: none;
      text-decoration: underline;
      text-underline-offset: 3px;
      cursor: pointer;
    }
    white-space: nowrap;
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    padding: 0 6px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .chapter {
    flex: 1;
    min-width: 0;
    padding-left: 6px;
  }

  .message {
    padding: 14px;
    text-align: center;
    overflow-y: auto;
    overscroll-behavior: contain;
    background: var(--orbit-shade);
    pointer-events: auto;
    cursor: default;
  }

  .message > * {
    display: block;
    margin: 0 auto 10px;
  }

  .message button {
    background: var(--orbit-cta);
    padding: 0 14px;
    margin: 4px;
  }

  .message code {
    user-select: text;
  }

  .help {
    text-align: left;
  }

  .help button {
    float: right;
    position: sticky;
    top: 0;
  }

  kbd {
    display: inline-block;
    min-width: 20%;
  }

  &.compact {
    .row input,
    .chapter {
      display: none;
    }

    time {
      flex: 1;
      padding: 0 3px;
      font-size: 0.75rem;
    }

    .row {
      left: 3px;
      right: 3px;
      bottom: 0;
    }

    &:not(.touch) .panel .row button {
      min-width: 32px;
    }

    .panel button.source {
      left: 8px;
      top: 5px;
      font-size: 0.75rem;
      padding: 4px 9px;
    }

    &.touch .panel button.source {
      height: 36px;
    }
  }
`
