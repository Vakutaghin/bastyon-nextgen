import styled from 'vue3-styled-components'

export const SC_Avatar = styled.span`
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--orbit-soft);
  color: var(--ui-primary);
  font-weight: 600;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`

export const SC_Offer = styled.div`
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;

  p,
  fieldset,
  legend {
    margin: 0;
    padding: 0;
    border: 0;
  }

  a,
  strong {
    color: var(--ui-primary);
  }

  small {
    display: block;
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
  }

  [role='alert'] {
    color: var(--orbit-danger);
  }

  .author,
  label {
    display: flex;
    gap: 10px;
    align-items: center;
  }

  label {
    cursor: pointer;
    font-size: var(--orbit-font-sm);
  }

  input {
    flex: none;
    accent-color: var(--ui-primary);
    width: 18px;
    height: 18px;
    margin: 0;
  }

  fieldset {
    min-width: 0;
  }

  fieldset label {
    padding: 12px;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    margin-top: 8px;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) minmax(0, 0.8fr);
    gap: 8px;
  }

  label.selected {
    background: var(--orbit-soft);
    border-color: var(--ui-primary);
  }

  fieldset strong {
    min-width: 0;
    text-align: right;
  }
`
export const SC_Locked = styled.div`
  display: grid;
  gap: 10px;
  justify-items: start;
  padding: 14px;
  background: var(--orbit-soft);
  border-radius: var(--ui-radius-md);
  overflow-wrap: anywhere;

  svg {
    vertical-align: middle;
  }
`
