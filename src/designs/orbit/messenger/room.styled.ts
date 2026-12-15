import styled from 'vue3-styled-components'

export const SC_Room = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: radial-gradient(ellipse at top, var(--orbit-glow), transparent 72%), var(--ui-bg);
  border-left: 1px solid var(--ui-border);

  .heading {
    display: flex;
    padding: 10px 18px;
    background: var(--ui-bg-panel);
    border-block: 1px solid var(--ui-border);
  }

  .history,
  .start {
    flex: 1;
    position: relative;
    min-height: 0;
  }

  .viewport {
    position: absolute;
    inset: 0;
    overflow: auto;
    overscroll-behavior: contain;
    overflow-anchor: none;
  }

  .content {
    max-width: 52rem;
    padding: 12px 14px;
    margin: auto;
    min-height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 6px;
  }

  .start {
    overflow: auto;
    padding: 14px;
    display: flex;
  }

  .start > div {
    background: var(--ui-bg-panel);
    box-shadow: var(--orbit-shadow);
    border-radius: var(--ui-radius-lg);
    padding: 18px;
    margin: auto;
    width: min(100%, 22rem);
    overflow-wrap: anywhere;
  }

  dl {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    margin: 18px 0;
  }

  dt,
  .start p,
  .notice,
  .note,
  .day {
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
  }

  dd {
    margin: 3px 0;
    font-weight: 650;
  }

  .start p {
    margin: 0;
    line-height: 1.5;
  }

  .notice,
  .note {
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 10px;
    text-align: center;
    overflow-wrap: anywhere;
  }

  .notice {
    max-height: 30%;
    overflow: auto;
    background: var(--ui-bg-panel);
  }

  .note:only-child {
    margin: auto;
  }

  .day {
    margin: 6px auto;
    padding: 4px 10px;
    border-radius: var(--ui-radius-full);
    background: var(--ui-bg-panel);
  }

  .event {
    align-items: center;
    gap: 6px;
    touch-action: pan-y pinch-zoom;
    display: flex;
  }

  .event[data-mine='true'] {
    justify-content: flex-end;
  }

  .bubble {
    min-width: 0;
    max-width: min(87%, 36rem);
    padding: 9px 13px 7px;
    overflow-wrap: anywhere;
    line-height: 1.45;
    background: var(--ui-bg-panel);
    color: var(--ui-text);
    border-radius: var(--ui-radius-md) var(--ui-radius-md) var(--ui-radius-md)
      calc(var(--ui-radius-md) / 3);
    box-shadow: var(--orbit-shadow);
    user-select: text;
  }

  .bubble strong {
    display: block;
    font-size: var(--orbit-font-sm);
    color: var(--ui-primary);
  }

  .copy {
    white-space: pre-wrap;
  }

  .event[data-mine='true'] .bubble {
    border-radius: var(--ui-radius-md) var(--ui-radius-md) calc(var(--ui-radius-md) / 3);
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  .event[data-highlight='true'] .bubble {
    outline: 2px solid var(--ui-primary);
    outline-offset: 3px;
  }

  .meta {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.75rem;
    color: var(--ui-text-muted);
    float: right;
    margin: 1px 0 0 12px;
  }

  [data-mine='true'] .meta {
    color: inherit;
    opacity: 0.9;
  }

  [data-seen='true'] {
    font-weight: 750;
  }

  .failed {
    clear: both;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: var(--orbit-font-sm);
    padding-top: 5px;
  }

  .failed button {
    cursor: pointer;
    border: 0;
    padding: 5px;
    text-decoration: underline;
    color: inherit;
    background: transparent;
  }

  .latest {
    position: absolute;
    bottom: 12px;
    right: 16px;
    box-shadow: var(--orbit-floating-shadow);
  }

  .mentions {
    display: grid;
    max-height: 32%;
    overflow: auto;
    background: var(--ui-bg-panel);
  }

  .mentions button {
    font: inherit;
    color: inherit;
    background: none;
    text-align: start;
    padding: 10px 16px;
    border: 0;
    cursor: pointer;
    overflow-wrap: anywhere;
  }

  .mentions button[data-active='true'],
  .mentions button:hover {
    background: var(--orbit-soft);
  }

  .composer {
    display: flex;
    align-items: flex-end;
    padding: 10px 12px;
    gap: 8px;
    border-top: 1px solid var(--ui-border);
    background: var(--ui-bg-panel);
  }

  textarea {
    resize: none;
    min-width: 0;
    flex: 1;
    min-height: 44px;
    max-height: min(8rem, 24vh);
    padding: 10px 14px;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-lg);
    font-size: 1rem;
    line-height: 1.4;
    font-family: inherit;
    border: 1px solid transparent;
    color: var(--ui-text);
  }

  textarea:focus {
    outline: none;
    border-color: var(--ui-primary);
  }

  textarea:placeholder-shown,
  textarea::placeholder {
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  textarea::placeholder {
    color: var(--ui-text-muted);
  }

  .composer button,
  .latest {
    width: 44px;
    height: 44px;
    border-radius: 50%;
  }

  &[data-drag='true'] {
    outline: 2px dashed var(--ui-primary);
    outline-offset: -5px;
  }

  .copy a,
  .transaction a,
  .copy button {
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
    user-select: text;
    -webkit-user-drag: none;
  }

  .copy button,
  .more,
  .photo,
  .rate,
  .quote,
  .pills button {
    border: 0;
    cursor: pointer;
    color: inherit;
    background: transparent;
    padding: 0;
    font: inherit;
  }

  .more {
    display: grid;
    place-items: center;
    margin: -3px -6px -3px 0;
    width: 31px;
    height: 29px;
    border-radius: 50%;
  }

  .more:hover,
  .pills button,
  .quote {
    background: var(--orbit-soft);
  }

  [data-mine='true'] .more:hover,
  [data-mine='true'] .quote,
  [data-mine='true'] .pills button {
    background: var(--orbit-ring);
  }

  .pills {
    display: flex;
    align-items: center;
    gap: 5px;
    margin-top: 6px;
    flex-wrap: wrap;
  }

  .pills button {
    padding: 3px 8px;
    border-radius: var(--ui-radius-full);
    font-size: var(--orbit-font-sm);
  }

  .pills [aria-pressed='true'] {
    box-shadow: inset 0 0 0 1px currentcolor;
  }

  .quote {
    display: block;
    width: 100%;
    font-size: var(--orbit-font-sm);
    margin-bottom: 6px;
    text-align: left;
    border-left: 3px solid currentcolor;
    border-radius: var(--ui-radius-md);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    padding: 6px 9px;
  }

  .quote strong {
    color: inherit;
  }

  .check {
    margin-right: auto;
    border: 2px solid var(--ui-border);
    background: var(--ui-bg-panel);
    border-radius: 50%;
    width: 21px;
    flex: none;
    height: 21px;
  }

  .check[aria-checked='true'] {
    background: var(--ui-primary);
    border-color: var(--ui-primary);
    box-shadow: inset 0 0 0 3px var(--ui-bg-panel);
  }

  .event[data-selected='true'] {
    border-radius: var(--ui-radius-md);
    background: var(--orbit-soft);
  }

  .event.swiping {
    transform: translateX(var(--swipe-x, 0));
  }

  .event.swipe-settle {
    transition: transform var(--transition-fast);
  }

  .event.swipe-armed .bubble {
    outline: 2px solid var(--ui-primary);
  }

  .message-inline::highlight(chat-search) {
    background: var(--orbit-soft);
    color: var(--ui-text);
  }

  .message-inline::highlight(chat-search-current) {
    background: var(--ui-text);
    color: var(--ui-bg-panel);
  }

  .previews,
  .transaction,
  .embed {
    display: grid;
    gap: 5px;
    grid-template-columns: minmax(0, 1fr);
  }

  .previews {
    color: var(--ui-text);
    margin-top: 6px;
  }

  .embed,
  .voice-player,
  .file {
    padding: 9px;
    background: var(--ui-bg-control);
    color: var(--ui-text);
    border-radius: var(--ui-radius-md);
    font-size: var(--orbit-font-sm);
    text-align: left;
  }

  .embed {
    font-family: inherit;
    line-height: 1.4;
    cursor: pointer;
    border: 0;
    overflow-wrap: anywhere;
  }

  .photo,
  .photo img,
  .embed img,
  .bubble video {
    display: block;
    max-width: 100%;
    max-height: 40vh;
    border-radius: var(--ui-radius-md);
  }

  .photo {
    cursor: zoom-in;
  }

  .voice-player,
  .file {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .voice-player {
    width: min(17rem, 100%);
    min-width: min(17rem, 52vw);
  }

  .wave {
    height: 32px;
    min-width: 24px;
    flex: 1;
    cursor: pointer;
    overflow: hidden;
  }

  .wave canvas {
    display: block;
    max-width: 100%;
  }

  .mic {
    touch-action: none;
    user-select: none;
    transform: translate(var(--voice-dx, 0), var(--voice-dy, 0));
  }

  .timer,
  .slide {
    align-self: center;
    font-size: var(--orbit-font-sm);
  }

  .timer {
    flex: 1;
    font-variant-numeric: tabular-nums;
  }

  .timer[data-live='true'] {
    color: var(--orbit-danger);
  }

  .slide {
    color: var(--ui-text-muted);
  }
`
