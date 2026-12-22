import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Header = styled.section`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;

  .bar,
  .connection,
  .modes,
  nav,
  nav a,
  form,
  small,
  .entry {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .bar,
  nav,
  .modes,
  .entry {
    flex-wrap: wrap;
  }

  .bar {
    justify-content: space-between;
  }

  .modes,
  nav,
  form,
  .history {
    padding: 5px;
    background: var(--ui-bg-panel);
    border-radius: var(--ui-radius-lg);
    box-shadow: var(--orbit-shadow);
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .toolbar > .bar {
    flex: 1 1 auto;
    gap: 12px;
  }

  .toolbar nav {
    flex: 4 1 auto;
  }

  .modes button {
    flex: 1 0 auto;
    padding: 8px 10px;
    font-size: var(--orbit-font-sm);
  }

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    .modes button svg {
      display: none;
    }
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .toolbar nav {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .toolbar > .bar {
      gap: 4px;
    }

    .connection small {
      font-size: 0.75rem;
    }
  }

  .connection {
    margin-left: auto;
    gap: 12px;
  }

  small,
  .connection a {
    color: var(--ui-text-muted);
  }

  .online {
    color: var(--ui-primary);
  }

  nav a {
    justify-content: center;
    flex: 1 auto;
    min-height: var(--orbit-target);
    border-radius: var(--ui-radius-md);
    font-size: var(--orbit-font-sm);
    font-weight: 600;
    text-decoration: none;
    color: var(--orbit-ink);
    padding: 6px;
  }

  nav a:hover,
  nav a[aria-current='page'] {
    color: var(--ui-primary);
    background: var(--orbit-soft);
  }

  form {
    padding-left: 12px;
    color: var(--ui-text-muted);
  }

  form input {
    border: none;
    min-width: 0;
    flex: 1;
    background: transparent;
    color: var(--orbit-ink);
    font-size: 1rem;
    text-overflow: ellipsis;
  }

  form button {
    padding-inline: 12px;
  }

  .history {
    margin-top: 8px;
    padding: 10px;
    font-size: var(--orbit-font-sm);
  }

  .entry {
    border: 0;
    cursor: pointer;
    background: none;
    flex: 1;
    min-width: 0;
    text-align: left;
    gap: 10px;
    color: var(--orbit-ink);
    min-height: var(--orbit-target);
    overflow-wrap: anywhere;
  }

  .entry b,
  .entry:hover {
    color: var(--ui-primary);
  }
`
export const SC_Hash = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;

  a,
  code {
    min-width: 0;
    font-family: monospace;
    font-size: var(--orbit-font-sm);
  }

  a {
    color: var(--ui-primary);
  }

  button {
    display: inline-grid;
    place-items: center;
    flex: none;
    cursor: pointer;
    color: var(--ui-text-muted);
    background: none;
    border: 0;
    width: 30px;
    height: 32px;
    border-radius: var(--ui-radius-md);
  }

  button:hover {
    color: var(--ui-primary);
    background: var(--orbit-soft);
  }

  small {
    max-width: 38%;
  }
`
export const SC_Columns = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: var(--gap, 12px);
  align-items: start;

  .stack {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--gap, 12px);
  }
`
export const SC_Card = styled.section`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  padding: var(--orbit-space);
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;

  &.hero {
    position: relative;
    overflow: hidden;
    isolation: isolate;
    background:
      radial-gradient(ellipse at right, var(--orbit-soft), transparent 80%), var(--ui-bg-panel);
  }

  .lead {
    display: grid;
    justify-items: start;
    gap: 8px;
  }

  .lead strong {
    font-size: clamp(1.6rem, 4vw, 2.4rem);
    line-height: 1.12;
    letter-spacing: -0.03em;
  }

  .art {
    position: absolute;
    inset: 0 0 0 auto;
    width: 44%;
    z-index: -1;
    pointer-events: none;
  }

  .art svg {
    position: absolute;
    top: 12%;
    left: 22%;
    width: 56%;
    height: 76%;
    fill: var(--orbit-soft);
    color: var(--ui-primary);
  }

  .art svg:nth-child(2) {
    width: 22%;
    left: 0;
    opacity: 0.35;
    top: -8%;
  }

  .art svg:nth-child(3) {
    width: 28%;
    left: 70%;
    opacity: 0.45;
    top: 30%;
  }

  .art svg:nth-child(4) {
    width: 14%;
    left: 5%;
    opacity: 0.55;
    top: 45%;
  }

  .art svg:nth-child(5) {
    width: 18%;
    left: 75%;
    opacity: 0.7;
    top: -20%;
  }

  .between,
  .line,
  .entry,
  h2,
  .cta,
  .label {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .between,
  .line,
  .entry {
    flex-wrap: wrap;
  }

  .between,
  .entry {
    justify-content: space-between;
  }

  .entries {
    min-width: 0;
  }

  .entry {
    padding: 10px 0;
    min-height: var(--orbit-target);
    font-size: var(--orbit-font-sm);
  }

  .entry + .entry {
    border-top: 1px solid var(--ui-border);
  }

  .entry b {
    font-weight: 500;
  }

  h2 {
    margin: 0;
    font-size: 1.0625rem;
  }

  h2 svg,
  .line svg {
    flex: none;
    color: var(--ui-primary);
  }

  a {
    color: var(--ui-primary);
    text-decoration: none;
    font-weight: 600;
  }

  a:hover {
    text-decoration: underline;
  }

  .cta {
    background: var(--orbit-cta);
    color: var(--orbit-white);
    border-radius: var(--ui-radius-full);
    padding: 8px 16px;
    min-height: var(--orbit-target);
    margin-top: 5px;
  }

  .facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
    gap: 10px;
  }

  .field {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 5px;
    align-content: start;
  }

  .facts.totals {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (min-width: ${() => BREAKPOINTS.TABLET}) {
    .facts.totals {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .facts.totals.network {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .facts.totals .field {
    padding: 10px;
    align-content: space-between;
  }

  .facts.totals .field small {
    hyphens: auto;
  }

  .facts .field {
    padding: 12px;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
  }

  .label,
  small {
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
  }

  .label button {
    cursor: help;
    display: grid;
    place-items: center;
    min-width: 26px;
    min-height: 26px;
    border: 0;
    background: none;
    color: inherit;
  }

  summary {
    cursor: pointer;
    font-weight: 600;
  }

  pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    max-height: 26rem;
    overflow: auto;
    font-size: var(--orbit-font-sm);
  }
`
export const SC_Qr = styled.div`
  display: grid;
  justify-items: center;
  gap: 12px;

  img {
    width: min(100%, 320px);
    border-radius: var(--ui-radius-md);
  }
`
