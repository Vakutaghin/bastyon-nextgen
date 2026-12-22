import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_ProgressIcon = styled.span`
  display: grid;
  position: relative;
  justify-items: center;
  color: var(--ui-primary);

  progress {
    position: absolute;
    bottom: -6px;
    width: 24px;
    height: 4px;
    accent-color: var(--ui-primary);
  }
`
export const SC_Line = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-height: var(--orbit-target);
  padding: 4px 12px;
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-lg);
  font-size: var(--orbit-font-sm);
  color: var(--orbit-ink);

  > svg {
    color: var(--ui-primary);
  }

  > div,
  a {
    display: inline-flex;
    align-items: center;
  }

  a {
    color: var(--ui-primary);
    gap: 6px;
    min-height: var(--orbit-target);
    justify-content: center;
    min-width: 32px;
  }

  div,
  a:last-child {
    margin-inline-start: auto;
  }

  .remove {
    color: var(--orbit-error);
    padding-inline: 10px;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .remove span {
      display: none;
    }
  }
`
export const SC_Info = styled.div`
  font-size: var(--orbit-font-sm);
  color: var(--ui-text-muted);
  line-height: 1.5;
  overflow-wrap: anywhere;

  strong {
    color: var(--ui-text);
  }

  a {
    color: var(--ui-primary);
  }

  svg {
    vertical-align: middle;
  }

  div {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-block: 10px;
  }

  img {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    object-fit: cover;
  }

  p {
    white-space: pre-wrap;
    color: var(--orbit-ink);
    margin: 10px 0;
  }
`
export const SC_Card = styled.article`
  padding: var(--orbit-space);
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  font-size: var(--orbit-font-sm);
  overflow-wrap: anywhere;

  --cover-width: clamp(82px, 26%, 144px);
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding-block: 16px;

  &.compact {
    --cover-width: 56px;
    padding: 10px;
    gap: 8px;
    box-shadow: none;
  }

  .summary {
    display: flex;
    align-items: center;
    gap: 12px;
    flex: 1 1 22rem;
    min-width: 0;
    text-align: start;
    padding: 0;
    border: none;
    background: none;
    border-radius: var(--ui-radius-md);
  }

  button.summary {
    cursor: pointer;
  }

  button.summary:hover strong {
    color: var(--ui-primary);
  }

  .art {
    display: grid;
    place-items: center;
    position: relative;
    overflow: hidden;
    flex: none;
    width: var(--cover-width);
    aspect-ratio: 1.45;
    min-height: 56px;
    background: var(--orbit-soft);
    color: var(--ui-primary);
    border-radius: var(--ui-radius-md);
  }

  .art img {
    position: absolute;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .art i,
  time {
    position: absolute;
    color: var(--orbit-white);
    background: var(--orbit-shade);
    border-radius: var(--ui-radius-full);
  }

  .art i {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    background: var(--orbit-cta);
  }

  time {
    bottom: 3px;
    right: 4px;
    font-size: 0.7rem;
    padding: 1px 5px;
  }

  .info {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
    color: var(--ui-text-muted);
  }

  strong {
    color: var(--ui-text);
    font-size: 1rem;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .info b {
    display: inline-block;
    margin-inline-start: 6px;
    padding: 2px 6px;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control);
    color: var(--orbit-ink);
    font-size: 0.75rem;
  }

  progress {
    width: 100%;
    height: 7px;
    accent-color: var(--ui-primary);
  }

  .note,
  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    justify-content: flex-end;
    max-width: 100%;
    min-width: 0;
  }

  .note {
    order: 1;
    flex-basis: 100%;
    justify-content: flex-start;
  }

  .note,
  .warn {
    color: var(--ui-text-muted);
  }

  .actions button {
    padding-inline: 12px;
  }

  .actions {
    flex: 1 1 17rem;
  }

  &.compact .actions,
  &.compact .note {
    flex-basis: 100%;
  }

  @media (max-width: ${() => BREAKPOINTS.TABLET}) {
    .actions {
      justify-content: flex-start;
    }

    .remove {
      margin-inline-start: auto;
    }
  }

  &.compact .actions {
    justify-content: flex-start;
  }

  &.compact .remove {
    margin-inline-start: auto;
  }

  .error,
  .remove {
    color: var(--orbit-error);
  }

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    .summary {
      gap: 8px;
    }

    .art {
      aspect-ratio: 1;
    }
  }
`
