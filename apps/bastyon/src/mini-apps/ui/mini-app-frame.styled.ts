import styled from 'vue3-styled-components'
import { Z_INDEX, TRANSITIONS } from '@/styles/design-tokens'

/**
 * Контейнер мини-приложения. Покрывает весь viewport поверх нашего хедера/сайдбара.
 * MINIAPP_FRAME (500) — выше обычного контента, ниже messenger (DROPDOWN=1000),
 * чтобы по запросу приложения можно было открыть переписку.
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
