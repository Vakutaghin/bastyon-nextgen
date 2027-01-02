import styled from 'vue3-styled-components'

export const SC_Discussion = styled.section`
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  padding-top: 14px;
  border-top: 1px solid var(--ui-border);
  scroll-margin-top: calc(var(--top, 0px) + 12px);
  color: var(--ui-text-muted);
  font-size: var(--orbit-font-sm);

  .discussion-bar,
  h3 {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  h3 {
    margin: 0 auto 0 0;
    font-size: 1.08rem;
    color: var(--ui-text);
    letter-spacing: -0.02em;
  }

  .discussion-sort {
    max-width: calc(100% - 52px);
    min-width: 0;
  }

  .discussion-sort > button {
    max-width: 100%;
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }

  .discussion-sort span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .branch + .branch {
    border-top: 1px solid var(--ui-border);
    padding-top: 8px;
  }

  .replies {
    margin-left: clamp(6px, 2vw, 20px);
    padding-left: clamp(8px, 2vw, 20px);
    border-left: 2px solid var(--orbit-soft);
  }
`
export const SC_Comment = styled.div`
  padding: 6px 0;
  scroll-margin-top: calc(var(--top, 0px) + 12px);

  &[data-highlighted='true'] {
    border-radius: var(--ui-radius-md);
    background: var(--orbit-soft);
    box-shadow: 0 0 0 6px var(--orbit-soft);
  }

  .byline,
  .byline a,
  .scores {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .byline a {
    min-width: 0;
    color: var(--ui-text);
  }

  strong {
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
  }

  time {
    flex: none;
    font-size: 0.78rem;
    margin-right: auto;
  }

  b {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    color: var(--ui-primary);
    background: var(--ui-bg-control);
    border-radius: 50%;
    overflow: hidden;
  }

  b img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  p {
    margin: 4px 0 8px;
    font-size: 1rem;
  }

  .scores button {
    padding-inline: 10px;
    gap: 6px;
  }

  .scores button:disabled {
    opacity: 1;
    color: var(--ui-text-muted);
  }

  .scores button[aria-pressed='true'] {
    color: var(--ui-primary);
  }

  .scores {
    font-size: var(--orbit-font-sm);
    flex-wrap: wrap;
    gap: 2px;
  }
`

export const SC_Poll = styled.section`
  display: grid;
  gap: 12px;
  padding: 16px;
  background: var(--ui-bg-control);
  border-radius: var(--ui-radius-md);

  h3 {
    margin: 0;
  }

  div {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 4px;
  }

  progress {
    grid-column: 1/-1;
    width: 100%;
    height: 10px;
    appearance: none;
    overflow: hidden;
    border: none;
    border-radius: var(--ui-radius-full);
    background: var(--ui-border);
  }

  progress::-webkit-progress-bar {
    background: var(--ui-border);
  }

  progress::-webkit-progress-value {
    background: var(--orbit-cta);
    border-radius: var(--ui-radius-full);
  }

  progress::-moz-progress-bar {
    background: var(--orbit-cta);
    border-radius: var(--ui-radius-full);
  }

  > span {
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
  }
`

export const SC_Share = styled.div`
  display: grid;
  gap: 4px;

  button,
  a {
    justify-content: flex-start;
    text-align: left;
  }

  a {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: var(--orbit-target);
    color: var(--orbit-ink);
    padding: 6px 18px;
    text-decoration: none;
    border-radius: var(--ui-radius-md);
    font-weight: 550;
  }

  a:hover {
    background: var(--ui-bg-control);
  }

  a:last-child {
    color: var(--ui-primary);
  }

  a:not(:last-child) svg {
    margin-left: auto;
  }

  span {
    color: var(--ui-primary);
    padding: 8px 18px;
  }
`
