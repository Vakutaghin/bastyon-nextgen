import styled from 'vue3-styled-components'

/**
 * Карточка и строка под ней («Скопировать ссылку»). Ширина — ровно 320 px
 * (или сколько есть): с шириной в процентах пузырь мерил её по длине текста
 * превью в одну строку и растягивался на всю ленту.
 */
export const SC_EmbedWrap = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 320px;
  max-width: 100%;
  white-space: normal;
`

/** Под карточкой поста: скопировать ссылку на него. Тихая, как подписи. */
export const SC_CopyLink = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 0;
  padding: 4px 6px;
  border: none;
  border-radius: var(--ui-radius-md);
  background: none;
  color: var(--ui-text-muted);
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  cursor: pointer;
  transition:
    color var(--transition-fast),
    background-color var(--transition-fast);

  &:hover,
  &:focus-visible {
    color: var(--ui-text-highlighted);
    background: var(--color-overlay-6);
  }

  svg {
    width: 14px;
    height: 14px;
  }
`

export const SC_PostEmbed = styled.div`
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border);
  border-radius: var(--ui-radius-lg);
  background: var(--color-bg-primary);
  width: 100%;
  max-width: min(320px, 100%);
  overflow: hidden;
  cursor: pointer;
  transition: border-color var(--transition-quick);

  &:hover {
    border-color: var(--ui-primary);
  }
`

export const SC_Header = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px 6px;
  min-width: 0;
`

export const SC_Avatar = styled.div`
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--ui-bg-elevated);
  flex-shrink: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  /* Инициал как у UAvatar: белым на светлой подложке его не было видно. */
  color: var(--ui-text-muted);
  font-weight: 500;
  font-size: 12px;
`

export const SC_AvatarImg = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
`

export const SC_HeaderInfo = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1 1 auto;
`

export const SC_AuthorName = styled.div`
  font-size: 14px;
  font-weight: 500;
  color: var(--ui-text-highlighted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

export const SC_BadgeRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--color-blue-gray);
`

export const SC_Body = styled.div`
  padding: 4px 12px 10px;
`

export const SC_Title = styled.div`
  font-size: 14px;
  font-weight: 600;
  color: var(--ui-text-highlighted);
  line-height: calc(1.3 * var(--leading-scale));
  margin-bottom: 4px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`

export const SC_Snippet = styled.div`
  font-size: 14px;
  color: var(--color-text-dark);
  line-height: calc(1.35 * var(--leading-scale));
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: pre-wrap;
  word-break: break-word;
`

export const SC_Thumb = styled('div', { aspect: String })`
  width: 100%;
  aspect-ratio: ${(p) => p.aspect || '16 / 9'};
  background: var(--color-bg-secondary);
  position: relative;
  overflow: hidden;
`

export const SC_ThumbImg = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
`

export const SC_VideoBadge = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
`

export const SC_VideoIcon = styled.div`
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: var(--color-overlay-55);
  display: flex;
  align-items: center;
  justify-content: center;

  &::before {
    content: '';
    width: 0;
    height: 0;
    border-left: 14px solid var(--color-white);
    border-top: 9px solid transparent;
    border-bottom: 9px solid transparent;
    margin-left: 4px;
  }
`

export const SC_Loading = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  color: var(--color-blue-gray);
  font-size: 14px;
`

export const SC_Spinner = styled.div`
  width: 18px;
  height: 18px;
  border: 2px solid var(--color-bg-tertiary);
  border-top-color: var(--ui-primary);
  border-radius: 50%;
  animation: spin 1s linear infinite; /* @keyframes spin — глобально в style.css */
`

export const SC_ShortTxid = styled.span`
  opacity: 0.6;
  font-size: 12px;
  margin-left: auto;
`

export const SC_FailedHint = styled.a`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  text-decoration: none;
  color: var(--ui-primary);
  font-size: 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--ui-radius-lg);
  background: var(--color-bg-primary);
  width: 100%;
  max-width: min(320px, 100%);
  box-sizing: border-box;

  &:hover {
    background: var(--color-bg-hover-blue);
  }
`
