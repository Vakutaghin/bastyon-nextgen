import styled from 'vue3-styled-components'
import { Z_INDEX } from '@/styles/design-tokens'
export const SC_LockScreen = styled.div`
  position: fixed;
  inset: 0;
  z-index: ${() => Z_INDEX.APP_LOCK};
  background: var(--ui-bg);
  color: var(--ui-text);
  display: flex;
  padding: calc(var(--safe-top) + 12px) calc(var(--safe-right) + 14px)
    calc(var(--safe-bottom) + 12px) calc(var(--safe-left) + 14px);
  overflow: auto;

  > div {
    margin: auto;
    width: min(100%, 420px);
    display: flex;
    align-items: center;
    flex-direction: column;
    gap: 10px;
    text-align: center;
  }

  h2,
  p {
    margin: 0;
  }

  p {
    min-height: 1.5em;
  }

  textarea {
    resize: vertical;
    max-width: 100%;
    width: 100%;
    padding: 12px;
    border: 1px solid var(--ui-border);
    background: var(--ui-bg-panel);
    border-radius: var(--ui-radius-md);
  }

  > div > button:not([data-variant]) {
    color: var(--ui-primary);
    background: none;
    border: 0;
    cursor: pointer;
    min-height: var(--orbit-target);
  }

  .error,
  > div > button.danger:not([data-variant]) {
    color: var(--orbit-error);
  }
`
export const SC_PinPad = styled.div`
  display: grid;
  gap: 22px;
  justify-items: center;
  user-select: none;
`
export const SC_PinDots = styled.div`
  display: flex;
  gap: 14px;
`
export const SC_PinDot = styled.span`
  width: 13px;
  height: 13px;
  border-radius: 50%;
  border: 2px solid var(--orbit-switch);

  &.filled {
    background: var(--ui-primary);
    border-color: var(--ui-primary);
  }

  &.error {
    background: var(--orbit-error);
    border-color: var(--orbit-error);
  }
`
export const SC_Keypad = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
`
export const SC_Key = styled.button`
  border-radius: 50%;
  border: 1px solid var(--ui-border);
  width: clamp(44px, min(15vw, 10vh), 66px);
  aspect-ratio: 1;
  cursor: pointer;
  background: var(--ui-bg-control);
  font-weight: 580;
  font-size: 1.35rem;
  display: grid;
  place-items: center;
  touch-action: manipulation;

  &.pressed {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  &:disabled {
    opacity: 0.5;
  }
`
export const SC_KeyGap = styled.span`
  display: block;
`
export const SC_PatternGrid = styled.div`
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  grid-template-rows: repeat(3, 1fr);
  width: min(270px, 68vw, 50vh);
  max-width: 100%;
  aspect-ratio: 1;
  touch-action: none;
  cursor: pointer;
  user-select: none;

  &.disabled {
    opacity: 0.5;
  }

  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    fill: none;
    stroke: var(--ui-primary);
    stroke-width: 6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  &.error svg {
    stroke: var(--orbit-error);
  }

  &.error .on::before {
    background: var(--orbit-error);
  }
`
export const SC_PatternDot = styled.span`
  display: grid;
  place-items: center;
  pointer-events: none;

  &::before {
    content: '';
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--orbit-switch);
  }

  &.on::before {
    background: var(--ui-primary);
    box-shadow: 0 0 0 7px var(--orbit-ring);
  }
`
