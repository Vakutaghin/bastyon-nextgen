import styled from 'vue3-styled-components'
export const SC_Gallery = styled.div`
  position: fixed;
  inset: 0;
  background: var(--orbit-scrim);
  touch-action: none;
  overscroll-behavior: contain;

  > [role='dialog'] {
    position: absolute;
    inset: 0;
  }

  .vel-modal {
    position: absolute;
    background: var(--orbit-scrim);
    z-index: auto;
  }

  .vel-img {
    max-width: 96vw;
    max-height: 78vh;
    border-radius: var(--ui-radius-md);
  }

  header,
  .prev,
  .next {
    position: absolute;
    display: flex;
    align-items: center;
    box-shadow: var(--orbit-floating-shadow);
  }

  header,
  footer,
  strong,
  small {
    padding: 5px;
    border-radius: var(--ui-radius-full);
    background: var(--ui-bg-panel);
    color: var(--ui-text);
  }

  header {
    top: max(10px, var(--safe-top));
    right: max(10px, var(--safe-right));
    padding-left: 16px;
    gap: 16px;
    font-variant-numeric: tabular-nums;
  }

  .gallery-actions,
  strong {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
  }

  .gallery-actions {
    bottom: max(10px, var(--safe-bottom));
    display: grid;
    justify-items: center;
    gap: 10px;
  }

  footer {
    display: flex;
    align-items: center;
    box-shadow: var(--orbit-floating-shadow);
  }

  small,
  strong {
    width: max-content;
    max-width: 90vw;
    padding: 10px 16px;
  }

  small {
    max-height: 30vh;
    overflow: auto;
  }

  strong {
    bottom: 50%;
  }

  .prev,
  .next {
    top: 50%;
    transform: translateY(-50%);
  }

  .prev {
    left: max(8px, var(--safe-left));
  }

  .next {
    right: max(8px, var(--safe-right));
  }
`
export const SC_Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  border-radius: var(--ui-radius-md);
  overflow: hidden;

  button {
    display: grid;
    position: relative;
    place-items: center;
    padding: 0;
    border: 0;
    background: var(--ui-bg-control);
    cursor: zoom-in;
    aspect-ratio: 4 / 3;
    width: 100%;
  }

  button:focus-visible {
    outline-offset: -4px;
  }

  button:first-child:nth-last-child(3) {
    grid-row: span 2;
    aspect-ratio: auto;
  }

  img {
    position: absolute;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  button:only-child {
    grid-column: span 2;
    aspect-ratio: auto;
    min-height: var(--orbit-target);
  }

  button:only-child img {
    position: static;
    height: auto;
    max-height: 60vh;
    object-fit: contain;
  }

  span {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-weight: 650;
    color: var(--orbit-white);
    font-size: var(--orbit-font-title);
    background: var(--orbit-scrim);
  }
`
