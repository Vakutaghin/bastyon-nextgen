import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

/** Занимает всю середину шапки, чтобы длинное имя обрезалось, а не выталкивало кнопки. */
export const SC_PartnerTitle = styled.div`
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    & > .chip {
      padding-right: 4px;
      gap: 6px;
    }
  }
`

export const SC_PartnerTitleName = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 16px;
  font-weight: 600;
  line-height: calc(1.3 * var(--leading-scale));
  color: var(--ui-text-highlighted);
`

/** Шапка группы — кнопка той же формы, что ссылка-«чип» на профиль собеседника. */
export const SC_GroupTitleBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  padding: 2px 10px 2px 4px;
  margin-left: -4px;
  border: none;
  border-radius: var(--ui-radius-md);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--transition-fast);

  &:hover {
    background: var(--ui-bg-elevated);
  }

  &:focus-visible {
    outline: 2px solid var(--ui-primary);
    outline-offset: 2px;
  }
`

export const SC_GroupTitleText = styled.span`
  display: flex;
  flex-direction: column;
  min-width: 0;
`

export const SC_GroupTitleSub = styled.span`
  display: flex;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 12px;
  line-height: 1.2;
  color: var(--color-text-secondary);
  white-space: nowrap;

  /* При нехватке места сначала сокращаем число участников, сохраняя предупреждение. */
  .members {
    overflow: hidden;
    text-overflow: ellipsis;
  }
`

/** «без шифрования» под названием группы: замок открыт, цвет предупреждения. */
export const SC_UnencryptedMark = styled.span`
  flex: none;
  margin-left: 3px;
  color: var(--color-warning-text);

  .anticon {
    margin-right: 2px;
    vertical-align: -1px;
  }
`

/** Значок действия рядом с именем в шапке — как кнопки окна мессенджера. */
export const SC_TitleAction = styled.button`
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  margin-left: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: var(--ui-radius-md);
  background: transparent;
  color: var(--ui-text-muted);
  font-size: 18px;
  cursor: pointer;
  transition:
    background var(--transition-fast),
    color var(--transition-fast);

  &:hover {
    background: var(--ui-bg-elevated);
    color: var(--ui-text-highlighted);
  }

  &:focus-visible {
    outline: 2px solid var(--ui-primary);
    outline-offset: 2px;
  }
`

/** «Канал» под именем автора — фиолетовым, как мегафон в списке. */
export const SC_ChannelTitleSub = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  line-height: 1.2;
  color: var(--ui-violet);
  white-space: nowrap;
`
