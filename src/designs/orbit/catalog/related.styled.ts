import styled from 'vue3-styled-components'

export const SC_Related = styled.section`
  min-width: 0;
  border-top: 1px solid var(--ui-border);
  padding-top: 12px;
  font-size: var(--orbit-font-sm);

  header,
  li,
  a {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  header {
    justify-content: space-between;
    flex-wrap: wrap;
  }

  h3 {
    margin: 0;
    font-size: 1.05rem;
  }

  ul {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 265px), 1fr));
    list-style: none;
    padding: 0;
    margin: 10px 0 0;
    gap: 8px;
  }

  li {
    padding: 6px;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
  }

  a {
    flex: 1;
    min-width: 0;
  }

  a:hover {
    color: var(--ui-primary);
  }

  .cover {
    display: grid;
    place-items: center;
    flex: none;
    position: relative;
    width: 64px;
    height: 48px;
    border-radius: var(--ui-radius-md);
    overflow: hidden;
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }

  img {
    width: 100%;
    height: 100%;
    position: absolute;
    object-fit: cover;
  }

  .title {
    display: grid;
    min-width: 0;
    gap: 3px;
  }

  b,
  small {
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
  }

  small {
    color: var(--ui-text-muted);
  }

  time {
    margin-left: 6px;
  }
`
