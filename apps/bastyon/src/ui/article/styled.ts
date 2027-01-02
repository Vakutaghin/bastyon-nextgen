import styled from 'vue3-styled-components'

export const SC_Workspace = styled.div`
  min-width: 0;
  overflow-wrap: anywhere;

  .article-heading {
    margin-bottom: 14px;
  }
`

export const SC_ArticleTools = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 4px 0 14px;

  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 40px;
    padding: 7px 10px;
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    gap: 6px;
    color: var(--ui-text);
    border: 0;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control, var(--ui-bg-muted));
    cursor: pointer;
  }

  .preview-toggle {
    margin-inline-start: auto;
    color: var(--ui-primary);
  }

  button:hover,
  button:focus-visible {
    color: var(--ui-primary);
    background: var(--orbit-soft, var(--ui-bg-elevated));
  }

  button:disabled {
    opacity: 0.6;
    cursor: wait;
  }
`

export const SC_Heading = styled.div`
  position: relative;
  isolation: isolate;
  min-width: 0;
  overflow-wrap: anywhere;

  &.post-cover {
    margin-bottom: 14px;
  }

  &.illustrated {
    display: flex;
    align-items: flex-end;
    min-height: 9rem;
    aspect-ratio: 16 / 9;
    padding: clamp(14px, 3vw, 28px);
    background: var(--orbit-video, var(--color-black));
    border-radius: var(--ui-radius-lg);
    overflow: hidden;
  }

  &.illustrated::before,
  > img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
    z-index: -2;
  }

  &.illustrated::before {
    content: '';
    z-index: -1;
    background: linear-gradient(transparent, var(--orbit-shade, rgb(var(--color-black-rgb) / 85%)));
  }

  && h2,
  && input.article-title {
    width: 100%;
    min-width: 0;
    padding: 0;
    margin: 0;
    background: transparent;
    border: 0;
    color: var(--ui-text-highlighted, var(--ui-text));
    font-size: clamp(1.25rem, 3vw, 1.8rem);
    line-height: 1.25;
    font-weight: 700;
    letter-spacing: -0.02em;
  }

  &.illustrated h2,
  &.illustrated input.article-title,
  &.illustrated input.article-title::placeholder {
    color: var(--orbit-white, var(--color-white));
    opacity: 1;
    text-shadow: 0 1px 4px var(--orbit-video, var(--color-black));
  }

  && h2 a {
    color: inherit;
    text-decoration: none;
  }

  h2 a::after {
    content: '';
    position: absolute;
    inset: 0;
  }

  h2 a:hover {
    text-decoration: underline;
  }
`
