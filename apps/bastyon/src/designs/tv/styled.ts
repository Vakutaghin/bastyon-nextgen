import styled from 'vue3-styled-components'
import { COLORS } from '@/styles/theme-colors'
import { columns } from './use-tv'

export const SC_Tv = styled.div`
  --ui-radius-full: 2em;
  --ui-radius-sm: 0.36em;
  --ui-radius-lg: 0.9vw;
  --ui-radius-xl: 1.4vw;
  --transition-fast: 0.2s ease;
  position: fixed;
  inset: 0;
  background: ${() => COLORS.DARK_BG};
  color: ${() => COLORS.WHITE};
  font:
    500 1.45vw/1.3 'Geist Variable',
    sans-serif;
  display: flex;
  flex-direction: column;

  * {
    box-sizing: border-box;
  }

  button,
  input {
    font: inherit;
    color: inherit;
    background: ${() => COLORS.WHITE_20};
    border: none;
    border-radius: var(--ui-radius-full);
    padding: 0.62em 1.05em;
    display: flex;
    align-items: center;
    gap: 0.55em;
    cursor: pointer;
    white-space: nowrap;
  }

  button:focus,
  input:focus {
    outline: 0.21vw solid ${() => COLORS.WHITE};
    outline-offset: 0.31vw;
  }

  button:hover {
    background: ${() => COLORS.PRIMARY_HOVER};
  }

  button.primary,
  button[aria-pressed='true'] {
    background: ${() => COLORS.PRIMARY};
  }

  svg {
    width: 1.2em;
    height: 1.2em;
  }

  header,
  .brand,
  nav,
  .heading,
  form,
  .actions,
  .status,
  .bar {
    display: flex;
    align-items: center;
    gap: 1.2vw;
  }

  header {
    justify-content: space-between;
    padding: 2.6vw 4.5vw 1.65vw;
  }

  .brand {
    gap: 0.7vw;
  }

  .brand img {
    width: 14vw;
  }

  .brand b {
    font-size: 1.32vw;
    background: ${() => COLORS.PRIMARY};
    padding: 0.1em 0.4em;
    border-radius: var(--ui-radius-sm);
  }

  nav {
    font-size: 1.32vw;
    gap: 0.9vw;
  }

  nav button {
    background: transparent;
    color: ${() => COLORS.WHITE_75};
    padding: 0.7em 0.85em;
  }

  nav button[aria-current] {
    background: ${() => COLORS.PRIMARY_LIGHT_30};
    color: ${() => COLORS.WHITE};
  }

  .catalog {
    overflow-y: auto;
    scrollbar-width: none;
    flex: 1;
    padding: 1vw 4.5vw 4vw;
  }

  .catalog::-webkit-scrollbar {
    display: none;
  }

  .hero,
  .art {
    position: relative;
    overflow: hidden;
    border-radius: var(--ui-radius-xl);
  }

  .hero {
    height: 24vw;
    display: flex;
    align-items: center;
    background: ${() => COLORS.BLACK};
  }

  .art {
    display: grid;
    place-items: center;
    background: linear-gradient(130deg, ${() => COLORS.PRIMARY_LIGHT_50}, ${() => COLORS.DARK_BG});
  }

  .art > svg {
    font-size: 3vw;
    opacity: 0.48;
  }

  .art img {
    position: absolute;
    width: 100%;
    height: 100%;
    inset: 0;
    object-fit: cover;
  }

  .hero .art {
    position: absolute;
    inset: 0 0 0 37%;
    border-radius: 0;
  }

  .hero .art::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, ${() => COLORS.BLACK}, transparent 62%);
  }

  .summary {
    position: relative;
    padding: 2vw 3vw;
    width: 57%;
  }

  .metadata,
  small,
  .bar strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .metadata,
  small,
  .status {
    color: ${() => COLORS.WHITE_75};
  }

  h1,
  strong {
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }

  h1 {
    font-size: 3.2vw;
    letter-spacing: -0.025em;
    line-height: 1.12;
    margin: 0.34em 0 0.8em;
    text-shadow: 0 0.1em 0.4em ${() => COLORS.BLACK};
  }

  .actions button + button,
  .bar button:not(.primary) {
    padding: 0.65em;
  }

  .heading {
    justify-content: space-between;
    margin: 1.8vw 0 1.2vw;
  }

  h2 {
    font-size: 2vw;
    letter-spacing: -0.02em;
    margin: 0;
  }

  .grid {
    align-items: start;
    display: grid;
    grid-template-columns: repeat(${() => columns}, minmax(0, 1fr));
    gap: 2vw 1.6vw;
  }

  .card {
    display: block;
    text-align: left;
    padding: 0;
    background: none;
    border-radius: var(--ui-radius-lg);
    white-space: normal;
    scroll-margin: 1.6vw;
  }

  .card:hover {
    background: ${() => COLORS.PRIMARY_LIGHT};
  }

  .card .art {
    aspect-ratio: 16/9;
    border-radius: var(--ui-radius-lg);
  }

  .duration,
  .flag {
    position: absolute;
    padding: 0.22em 0.5em;
    border-radius: var(--ui-radius-sm);
    display: flex;
  }

  .duration {
    bottom: 0.6vw;
    right: 0.6vw;
    background: ${() => COLORS.OVERLAY_80};
    font-size: 1.12vw;
  }

  .flag {
    top: 0.6vw;
    left: 0.6vw;
    background: ${() => COLORS.PRIMARY};
    padding: 0.24em;
  }

  .card strong {
    font-size: 1.4vw;
    margin-top: 0.65vw;
    font-weight: 600;
  }

  small {
    display: block;
    margin-top: 0.25vw;
    font-size: 1.2vw;
  }

  form {
    margin: 1vw 0;
  }

  input {
    flex: 1;
    min-width: 0;
    cursor: text;
  }

  input::placeholder {
    color: ${() => COLORS.WHITE_75};
  }

  .status {
    justify-content: center;
    padding-top: 3vw;
  }

  .player,
  video,
  .controls,
  .notice {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .player {
    background: ${() => COLORS.BLACK};
  }

  .notice {
    display: grid;
    place-items: center;
    pointer-events: none;
  }

  .controls {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 3vw 4.5vw;
    background: linear-gradient(
      ${() => COLORS.OVERLAY_85},
      transparent 30%,
      transparent 70%,
      ${() => COLORS.OVERLAY_85}
    );
    transition: opacity var(--transition-fast);
    pointer-events: none;
  }

  .controls.faded {
    opacity: 0;
  }

  .bar {
    gap: 2vw;
    pointer-events: auto;
    font-variant-numeric: tabular-nums;
  }

  .bar strong {
    display: block;
    flex: 1;
    font-size: 2vw;
  }

  progress {
    flex: 1;
    height: 0.75vw;
    accent-color: ${() => COLORS.PRIMARY};
  }
`
