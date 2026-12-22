import styled from 'vue3-styled-components'

export const SC_Tabs = styled.nav`
  display: flex;
  flex-wrap: wrap;
  padding: 5px;
  gap: 4px;
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);

  a {
    display: flex;
    flex: 1 auto;
    justify-content: center;
    align-items: center;
    gap: 7px;
    padding: 6px 10px;
    min-height: var(--orbit-target);
    color: var(--orbit-ink);
    font-weight: 600;
    font-size: var(--orbit-font-sm);
    border-radius: var(--ui-radius-full);
    text-decoration: none;
    overflow-wrap: anywhere;
  }

  a:hover {
    background: var(--ui-bg-control);
  }

  a[aria-current='page'] {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }
`

export const SC_Panel = styled.section`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  padding: var(--orbit-space);
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;

  &.embedded {
    box-shadow: none;
    padding: 0;
  }

  &.overview {
    background:
      radial-gradient(ellipse at top right, var(--orbit-soft), transparent 75%), var(--ui-bg-panel);
  }

  h2,
  .heading,
  .row,
  .address,
  .venue,
  .chip,
  .risk,
  .periods {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .heading,
  .venue {
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: 1.0625rem;
  }

  svg {
    flex: none;
  }

  h2 svg,
  a,
  strong {
    color: var(--ui-primary);
  }

  &.overview .split {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  &.overview .row {
    gap: 6px;
  }

  &.overview .row > * {
    font-size: var(--orbit-font-sm);
    padding-inline: 10px;
  }

  .total {
    font-size: clamp(1.6rem, 4vw, 2.25rem);
    line-height: 1.2;
    letter-spacing: -0.03em;
  }

  .price {
    flex: none;
    max-width: 55%;
    font-size: var(--orbit-font-title);
  }

  a {
    text-decoration: none;
  }

  a:hover {
    text-decoration: underline;
  }

  p {
    margin: 0;
  }

  small {
    display: block;
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
  }

  .heading > div {
    min-width: 0;
  }

  .heading > strong {
    text-align: right;
  }

  .item {
    display: grid;
    gap: 6px;
    padding-top: 14px;
    border-top: 1px solid var(--ui-border);
  }

  .heading.item {
    display: flex;
    flex-wrap: wrap;
  }

  .address {
    min-height: var(--orbit-target);
    font-size: var(--orbit-font-sm);
  }

  .row,
  .periods {
    flex-wrap: wrap;
  }

  .periods {
    gap: 4px;
  }

  .periods button,
  .chip {
    justify-content: center;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-full);
    padding: 8px 14px;
    font-size: var(--orbit-font-sm);
    font-weight: 600;
    min-height: var(--orbit-target);
  }

  .periods button {
    flex: auto;
    color: var(--orbit-ink);
    border: 0;
    padding-inline: 8px;
    cursor: pointer;
  }

  .periods button:hover,
  .periods [aria-pressed='true'] {
    color: var(--ui-primary);
    background: var(--orbit-soft);
  }

  .split {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
    gap: 12px;
  }

  .payout {
    display: grid;
    align-content: center;
    gap: 6px;
    padding: 14px;
    border: none;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control);
    color: inherit;
    font: inherit;
    text-align: start;
    overflow-wrap: anywhere;
  }

  .payout strong {
    font-size: var(--orbit-font-title);
  }

  button.payout {
    background: var(--orbit-soft);
    color: var(--ui-primary);
    cursor: pointer;
  }

  button.payout:hover strong {
    text-decoration: underline;
  }

  .stats {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 7.5rem), 1fr));
  }

  .split b {
    display: block;
    margin-top: 4px;
  }

  .venue,
  .risk {
    background: var(--ui-bg-control);
    padding: 14px;
    border-radius: var(--ui-radius-md);
  }

  .venue small {
    margin-top: 4px;
  }

  .venue:hover {
    text-decoration: none;
    background: var(--orbit-soft);
  }

  .risk {
    align-items: flex-start;
    background: var(--orbit-violet-bg);
    font-size: var(--orbit-font-sm);
  }

  .risk svg {
    color: var(--orbit-violet);
  }

  .risk b {
    display: block;
    margin-bottom: 6px;
  }

  .loss,
  [role='alert'] {
    color: var(--orbit-error);
  }

  .activity {
    align-items: center;
    grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr);
    gap: 10px;
    color: var(--ui-text);
  }

  .activity > div:last-child {
    text-align: right;
  }

  .activity strong {
    word-break: normal;
  }

  .activity svg {
    color: var(--ui-primary);
  }

  .activity[data-direction='out'] strong,
  .activity[data-direction='out'] svg {
    color: var(--orbit-violet);
  }
`

export const SC_Receive = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: center;
  gap: 16px;

  img {
    width: min(164px, 100%);
    border-radius: var(--ui-radius-md);
    border: 1px solid var(--ui-border);
  }

  > div {
    display: grid;
    min-width: 0;
    flex: 1 1 13rem;
    gap: 12px;
    justify-items: start;
  }

  code {
    overflow-wrap: anywhere;
    user-select: all;
  }

  small {
    color: var(--orbit-error);
  }
`

export const SC_Chart = styled.div`
  display: grid;
  gap: 8px;
  cursor: crosshair;
  touch-action: pan-y;
  color: var(--ui-primary);

  svg {
    width: 100%;
    height: 156px;
    overflow: visible;
    background: repeating-linear-gradient(transparent 0 38px, var(--ui-border) 38px 39px);
  }

  .dates {
    display: flex;
    justify-content: space-between;
    gap: 6px;
  }

  .dates small {
    font-size: 0.75rem;
  }

  output {
    text-align: center;
    color: var(--orbit-ink);
    font-size: var(--orbit-font-sm);
  }
`

export const SC_Details = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
  gap: 10px;

  a {
    color: var(--ui-primary);
  }
`
