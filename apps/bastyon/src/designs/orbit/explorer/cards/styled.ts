import styled from 'vue3-styled-components'
export const SC_Info = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  font-variant-numeric: tabular-nums;
  font-size: var(--orbit-font-sm);
  overflow-wrap: anywhere;

  .ChainHead,
  .ChainHeadName,
  .people,
  .ChainTags,
  .ChainRow {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }

  .ChainHead,
  .ChainRow {
    justify-content: space-between;
  }

  .ChainHeadText {
    min-width: 0;
  }

  h3 {
    font-size: 1rem;
    margin: 0 0 10px;
  }

  small {
    color: var(--ui-text-muted);
    font-size: 0.82rem;
  }

  button:not(span button),
  .ChainBadge,
  .ChainFooterLink {
    border: 0;
    background: var(--orbit-soft);
    color: var(--ui-primary);
    border-radius: var(--ui-radius-md);
    font-weight: 600;
    text-align: left;
    padding: 7px 12px;
  }

  button:not(span button),
  .ChainFooterLink {
    min-height: var(--orbit-target);
    cursor: pointer;
  }

  .ChainFooterLink,
  .TxRawToggle {
    text-align: center;
  }

  button:not(span button):hover {
    text-decoration: underline;
  }

  .TxMetaGrid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
    gap: 8px;
  }

  .TxMetaCell,
  blockquote,
  pre {
    padding: 12px;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
    min-width: 0;
    margin: 0;
  }

  blockquote,
  pre {
    white-space: pre-wrap;
    max-height: 22rem;
    overflow: auto;
  }

  .TxMetaLabel {
    display: block;
    margin-bottom: 4px;
  }

  .ChainList {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
  }

  .ChainRowHash {
    min-width: 0;
    max-width: 100%;
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
    flex: 1 1 8rem;
  }
`
