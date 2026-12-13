import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'
import Menu from '@/components/menu'

export const SC_RoomTools = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  vertical-align: middle;

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    gap: 0;
  }
`

export const SC_ToolButton = styled.button`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 36px;
  height: 36px;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--ui-radius-full);
  color: var(--ui-text-muted);
  font-size: 19px;
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);

  @media (pointer: coarse) {
    width: 40px;
    height: 40px;
  }

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    width: 36px;
  }

  &:hover:not(:disabled) {
    color: var(--ui-text-highlighted);
    background: var(--ui-bg-elevated);
  }

  &:focus-visible {
    outline: 2px solid var(--ui-primary);
    outline-offset: 1px;
  }

  &[aria-expanded='true'],
  &.dial,
  &.allow {
    color: var(--ui-primary);
    background: rgb(var(--ui-primary-rgb) / 11%);
  }

  &.dial:hover:not(:disabled),
  &.allow:hover:not(:disabled) {
    color: var(--ui-primary);
    background: rgb(var(--ui-primary-rgb) / 20%);
  }

  &.allow::after {
    content: '';
    position: absolute;
    top: 0;
    right: 0;
    width: 9px;
    height: 9px;
    background: var(--ui-primary);
    border: 2px solid var(--ui-bg);
    border-radius: 50%;
  }

  &.pending .badge {
    position: absolute;
    right: 4px;
    top: 4px;
    font-size: 12px;
    border-radius: 50%;
    background: var(--ui-bg);
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`

export const SC_RoomMenu = styled(Menu)`
  min-width: min(220px, calc(100vw - 32px));

  .ui-menu__item {
    min-height: 42px;
    gap: 12px;
  }

  .ui-menu__icon {
    font-size: 17px;
  }
`
