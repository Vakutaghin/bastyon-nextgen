export const roomComposerStyles = `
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
