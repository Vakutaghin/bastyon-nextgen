import styled from 'vue3-styled-components'
import { Z_INDEX, TRANSITIONS, CLOSE_PETAL } from './design-tokens'
import { COLORS } from './theme-colors'

/**
 * «Лепесток» закрытия в правом верхнем углу, на 16px ниже верха viewport'а.
 * Крестик виден всегда, целиком и на любом фоне приложения; подпись
 * «Закрыть» выезжает при наведении и фокусе. Раньше из-за края выглядывали
 * 14px полупрозрачной подложки с краешком крестика, и кнопку принимали за
 * обрезанную (Windows, 0.9.6).
 */
export const SC_ClosePetal = styled.button`
  appearance: none;
  border: none;
  font: inherit;
  position: fixed;
  top: calc(${() => CLOSE_PETAL.TOP}px + var(--safe-top, 0px));
  right: 0;
  z-index: ${Z_INDEX.MINIAPP_PETAL};
  display: flex;
  align-items: center;
  gap: 8px;
  height: ${() => CLOSE_PETAL.HEIGHT}px;
  padding: 0 14px 0 8px;
  background: ${() => COLORS.OVERLAY_55};
  color: ${() => COLORS.WHITE};
  border-radius: var(--ui-radius-lg) 0 0 var(--ui-radius-lg);
  cursor: pointer;
  user-select: none;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  opacity: 0.85;

  /* За краем — только подпись: отступ 8px, крестик 20px и 6px до края. */
  transform: translateX(calc(100% - ${() => CLOSE_PETAL.VISIBLE}px));
  transition:
    transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1),
    background-color ${TRANSITIONS.FAST},
    opacity ${TRANSITIONS.FAST};

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }

  &:hover,
  &:focus-visible,
  &.open {
    transform: translateX(0);
    background: ${() => COLORS.OVERLAY_70};
    opacity: 1;
    outline: none;
  }
`

export const SC_ClosePetalIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  font-size: 12px;
  flex: 0 0 auto;
`

export const SC_ClosePetalLabel = styled.span`
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
`
