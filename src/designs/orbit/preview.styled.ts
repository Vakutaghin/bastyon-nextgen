import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Preview = styled.div`
  max-width: 1100px;
  margin: auto;
  padding: var(--orbit-space);

  h1,
  h2 {
    margin: 0;
    font-weight: 650;
    letter-spacing: -0.04em;
    overflow-wrap: anywhere;
  }

  h1 {
    font-size: clamp(1.6rem, 4vw, 2.15rem);
    margin-inline-end: auto;
  }

  h1 span {
    color: var(--orbit-brand);
  }

  > header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 6px;
    margin-block: 6px var(--orbit-space);
  }

  > header > button {
    padding-inline: 9px;
  }

  main {
    display: grid;
    gap: 22px;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    align-items: start;
  }

  @media (max-width: ${() => BREAKPOINTS.TABLET}) {
    main {
      grid-template-columns: minmax(0, 1fr);
    }
  }
`

export const SC_Themes = styled.div`
  display: flex;
  border-radius: var(--ui-radius-full);
  background: var(--ui-bg-panel);
  box-shadow: var(--orbit-shadow);
  padding: 4px;
  min-width: 0;

  button {
    flex: 1 1 auto;
    padding-inline: 14px;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    width: 100%;

    button {
      flex: 1;
      padding-inline: 8px;
    }
  }
`

export const SC_Sample = styled.section`
  padding: var(--orbit-space);
  position: sticky;
  top: 22px;
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  background: var(--ui-bg-panel);

  > div:first-child {
    display: grid;
    place-items: center;
    margin-bottom: 26px;
    min-height: 285px;
    border-radius: var(--ui-radius-md);
    background: radial-gradient(circle, var(--orbit-soft), var(--ui-bg-control) 80%);
  }

  @media (max-width: ${() => BREAKPOINTS.TABLET}) {
    position: static;
    grid-row: 2;
  }
`

export const SC_Card = styled.section`
  background: var(--ui-bg-panel);
  padding: var(--orbit-space);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
`

export const SC_Toolbar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;

  h2 {
    margin-inline-end: auto;
    font-size: var(--orbit-font-title);
  }

  h2 span {
    display: inline-block;
    color: var(--ui-primary);
    background: var(--orbit-soft);
    border-radius: var(--ui-radius-full);
    min-width: 28px;
    text-align: center;
    padding: 3px 6px;
    font-size: var(--orbit-font-sm);
    vertical-align: middle;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    > button:last-of-type {
      padding: 8px;
    }

    > button:last-of-type span {
      display: none;
    }
  }
`

export const SC_Form = styled.form`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
`
