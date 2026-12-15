import styled from 'vue3-styled-components'
export const SC_Links = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;

  > button {
    justify-self: start;
  }

  iframe {
    width: 100%;
    aspect-ratio: 16/9;
    border: 0;
    border-radius: var(--ui-radius-md);
  }
`
export const SC_Preview = styled.div`
  display: flex;
  align-items: stretch;
  border-radius: var(--ui-radius-md);
  background: var(--ui-bg-control);

  button {
    position: relative;
    flex: none;
    padding: 0;
    border: 0;
    border-radius: inherit;
    width: clamp(72px, 22%, 144px);
    background: var(--orbit-soft);
    cursor: zoom-in;
  }

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: inherit;
  }

  button svg {
    position: absolute;
    right: 5px;
    bottom: 5px;
    color: var(--orbit-white);
    background: var(--orbit-scrim);
    border-radius: 50%;
  }

  a {
    flex: 1;
    display: grid;
    gap: 4px;
    align-content: center;
    padding: 14px;
    min-width: 0;
    user-select: text;
    -webkit-user-drag: none;
  }

  small {
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--ui-primary);
    font-weight: 600;
  }

  small svg {
    flex: none;
  }

  strong,
  span {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  span {
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
  }
`
