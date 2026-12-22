import styled from 'vue3-styled-components'

/** Заглушка вместо приложения, когда его встроили во фрейм чужого сайта (S67). */
export const SC_FramedNotice = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: 24px;
  text-align: center;
  color: var(--ui-text);
  background: var(--ui-bg);
`

export const SC_FramedLink = styled.a`
  color: var(--ui-primary);
  font-weight: 500;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
`
