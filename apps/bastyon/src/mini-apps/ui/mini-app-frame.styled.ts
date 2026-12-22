import styled from 'vue3-styled-components'
import { Z_INDEX, TRANSITIONS } from '@/styles/design-tokens'

/**
 * Контейнер мини-приложения. Покрывает весь viewport поверх нашего хедера/сайдбара.
 * MINIAPP_FRAME (500) — выше обычного контента, ниже messenger (DROPDOWN=1000),
 * чтобы виджет чата висел поверх iframe.
 */
export const SC_Frame = styled.div`
  position: fixed;
  inset: 0;
  z-index: ${Z_INDEX.MINIAPP_FRAME};
  background: var(--color-bg-primary);
  display: flex;
  flex-direction: column;
`

export const SC_IframeWrap = styled.div`
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: var(--color-bg-primary);
`

export const SC_Iframe = styled.iframe`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  background: transparent;
`

export const SC_Loader = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  background: var(--color-bg-primary);
  pointer-events: none;
  opacity: 1;
  transition: opacity ${TRANSITIONS.FAST};

  &.broken {
    pointer-events: auto;
  }
`

export const SC_LoaderIcon = styled.img`
  width: 72px;
  height: 72px;
  border-radius: var(--ui-radius-2xl);
  animation: pulse 1.6s ease-in-out infinite;

  @keyframes pulse {
    0%,
    100% {
      transform: scale(1);
      opacity: 0.85;
    }

    50% {
      transform: scale(0.92);
      opacity: 0.55;
    }
  }
`

export const SC_LoaderText = styled.div`
  font-size: 14px;
  color: var(--color-text-secondary);
`

export const SC_Error = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 24px;
  text-align: center;
  color: var(--color-text-primary);
  font-size: 14px;
`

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
  top: calc(16px + env(safe-area-inset-top, 0px));
  right: 0;
  z-index: ${Z_INDEX.MINIAPP_PETAL};
  display: flex;
  align-items: center;
  gap: 8px;
  height: 28px;
  padding: 0 14px 0 8px;
  background: var(--color-overlay-55);
  color: var(--color-white);
  border-radius: var(--ui-radius-lg) 0 0 var(--ui-radius-lg);
  cursor: pointer;
  user-select: none;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  opacity: 0.85;

  /* За краем — только подпись: отступ 8px, крестик 20px и 6px до края. */
  transform: translateX(calc(100% - 34px));
  transition:
    transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1),
    background-color ${TRANSITIONS.FAST},
    opacity ${TRANSITIONS.FAST};

  &:hover,
  &:focus-visible,
  &.open {
    transform: translateX(0);
    background: var(--color-overlay-70);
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
