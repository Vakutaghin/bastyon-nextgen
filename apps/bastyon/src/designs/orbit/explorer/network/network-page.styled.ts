import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_NetCountries = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
  gap: 20px;
  min-width: 0;

  @media (max-width: ${() => BREAKPOINTS.TABLET}) {
    grid-template-columns: 1fr;
    min-width: 0;
  }
`

export const SC_NetCardBody = styled.div`
  min-width: 0;
`

export const SC_NetCardLead = styled.p`
  margin: 0 0 14px;
  font-size: var(--orbit-font-sm);
  line-height: 1.5;
  color: var(--ui-text-muted);
`

export const SC_ShareList = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
`

export const SC_ShareRow = styled.li`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 4px 10px;
  padding: 6px 8px;
  border-radius: var(--ui-radius-md);
  font-size: var(--orbit-font-sm);
  color: var(--ui-text-highlighted);

  &.clickable {
    cursor: pointer;
  }

  &.clickable:hover,
  &.active {
    background: var(--ui-bg-elevated);
  }
`

export const SC_ShareName = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  & small {
    margin-left: 6px;
    color: var(--ui-text-dimmed);
  }
`

export const SC_ShareCount = styled.span`
  color: var(--ui-text-muted);
  font-variant-numeric: tabular-nums;
`

export const SC_ShareBar = styled('span', { share: Number, color: String })`
  grid-column: 1 / -1;
  height: 4px;
  border-radius: var(--ui-radius-xs);
  background: var(--ui-bg-elevated);
  overflow: hidden;

  &::after {
    content: '';
    display: block;
    width: ${(p) => Math.max(1, Math.round((p.share ?? 0) * 100))}%;
    height: 100%;
    background: ${(p) => p.color || 'var(--ui-primary)'};
  }
`

export const SC_ShareMore = styled.button`
  align-self: flex-start;
  margin-top: 6px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ui-primary);
  font-size: var(--orbit-font-sm);
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`

export const SC_SubTitle = styled.h3`
  display: flex;
  align-items: center;
  margin: 18px 0 8px;
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  color: var(--ui-text-muted);

  &:first-child {
    margin-top: 0;
  }
`

// --- Путь «вы → прокси → нода»

export const SC_Path = styled.ol`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin: 0 0 16px;
  padding: 0;
  list-style: none;

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    grid-template-columns: 1fr;
  }
`

export const SC_PathStep = styled.li`
  position: relative;
  padding: 10px 12px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-md);
  font-size: var(--orbit-font-sm);

  & b {
    display: flex;
    align-items: center;
    margin-bottom: 2px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    color: var(--ui-text-muted);
  }

  & span {
    display: block;
    color: var(--ui-text-highlighted);
    overflow-wrap: anywhere;
  }

  & small {
    display: block;
    margin-top: 2px;
    color: var(--ui-text-dimmed);
  }

  &.live span {
    color: var(--ui-primary);
  }
`

export const SC_ProxyRow = styled.li`
  display: grid;
  grid-template-columns: 12px minmax(0, 1fr);
  align-items: center;
  gap: 4px 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--ui-border);
  font-size: var(--orbit-font-sm);

  &:last-child {
    border-bottom: 0;
  }

  & small {
    grid-column: 2 / -1;
    color: var(--ui-text-dimmed);
  }
`

export const SC_Dot = styled('span', { color: String })`
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: ${(p) => p.color ?? ''};
`

export const SC_ProxyName = styled.span`
  color: var(--ui-text-highlighted);
  font-weight: 500;

  & em {
    margin-left: 6px;
    font-style: normal;
    font-size: 11px;
    color: var(--ui-primary);
  }
`

export const SC_ProxyMeta = styled.span`
  grid-column: 2;
  color: var(--ui-text-muted);
  font-variant-numeric: tabular-nums;
  text-align: left;
`

export const SC_PinList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

export const SC_PinOption = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: var(--orbit-target);
  padding: 6px 10px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-md);
  font-size: var(--orbit-font-sm);
  cursor: pointer;

  &.active {
    border-color: var(--ui-primary);
    color: var(--ui-primary);
  }

  & input {
    margin: 0;
  }
`

export const SC_NetEmpty = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 14px;
  overflow: auto;
  text-align: center;
  background: var(--ui-bg);

  & h3 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--ui-text-highlighted);
  }

  & p {
    max-width: 460px;
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--ui-text-muted);
  }
`
