import styled from 'vue3-styled-components'

export const SC_Summary = styled.span`
  display: flex;
  align-items: center;
  gap: var(--summary-gap, 12px);
  flex: 1;
  min-width: 0;

  .symbol {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--summary-size, 38px);
    height: var(--summary-size, 38px);
    background: var(--orbit-soft);
    color: var(--ui-primary);
    font-weight: 650;
    border-radius: 50%;
    overflow: hidden;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .text {
    min-width: 0;
    flex: 1;
  }

  strong {
    display: flex;
    align-items: center;
    gap: 5px;
    font-weight: 610;
  }

  strong > span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .badge {
    display: flex;
    color: var(--ui-primary);
  }

  small {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
    overflow-wrap: anywhere;
  }
`
