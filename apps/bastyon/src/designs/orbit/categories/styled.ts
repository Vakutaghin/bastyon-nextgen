import styled from 'vue3-styled-components'

export const SC_Icon = styled.span`
  display: inline-grid;
  place-items: center;
  border-radius: var(--ui-radius-md);
  color: var(--ui-primary);
  background: var(--orbit-soft);
  flex: none;
  width: 40px;
  height: 40px;

  --glint: var(--orbit-sky);

  &[data-tone='1'],
  &[data-tone='3'] {
    background: var(--orbit-sky-bg);
  }

  &[data-tone='1'] {
    color: var(--orbit-sky);

    --glint: var(--ui-primary);
  }

  &[data-tone='2'] {
    color: var(--orbit-violet);
    background: var(--orbit-violet-bg);
  }

  path + path,
  circle {
    color: var(--glint);
  }
`
