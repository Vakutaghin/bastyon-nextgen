import styled from 'vue3-styled-components'
import { BREAKPOINTS, TRANSITIONS } from '@/styles/design-tokens'
const field = `
   background: var(--ui-bg-control);
   color: var(--ui-text);
   border: 1px solid var(--ui-border);
   border-radius: var(--ui-radius-md);
   padding: 8px 12px;
   min-height: var(--orbit-target);
   font: inherit;
   font-size: 1rem;
   width: 100%;
   min-width: 0;
`

export const SC_MeshPage = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  overflow-wrap: anywhere;

  .card,
  > section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding: var(--orbit-space);
    border-radius: var(--ui-radius-lg);
    background: var(--ui-bg-panel);
    box-shadow: var(--orbit-shadow);
  }

  .bar,
  .options {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }

  .warning {
    color: var(--ui-error);
  }

  video {
    width: 100%;
    max-height: 40vh;
    border-radius: var(--ui-radius-md);
  }

  input[type='checkbox'] {
    accent-color: var(--ui-primary);
  }
`

export const SC_MeshHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 4px;
`

export const SC_MeshStatus = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--ui-text-muted);
`

function statusColor(state: string): string {
  if (state === 'connected') return 'var(--ui-success)'
  if (state === 'connecting' || state === 'reconnecting') return 'var(--ui-warning)'
  return 'var(--ui-text-dimmed)'
}

export const SC_MeshDot = styled('span', { state: String })`
  width: 8px;
  height: 8px;
  border-radius: var(--ui-radius-full);
  flex-shrink: 0;
  background: ${(p) => statusColor(p.state ?? '')};
`

export const SC_MeshLead = styled.p`
  margin: 0;
  font-size: 14px;
  line-height: calc(1.5 * var(--leading-scale, 1));
  color: var(--ui-text-muted);
`

export const SC_MeshCard = styled.section`
  min-width: 0;
`

export const SC_MeshCardHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
`

export const SC_MeshCardTitle = styled.h2`
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--ui-text-highlighted);
`

export const SC_MeshCount = styled.span`
  margin-left: 6px;
  font-weight: 400;
  color: var(--ui-text-dimmed);
`

export const SC_MeshSubtitle = styled.h3`
  margin: 8px 0 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--ui-text-highlighted);
`

export const SC_MeshNote = styled.p`
  margin: 0;
  font-size: var(--orbit-font-sm);
  line-height: calc(1.5 * var(--leading-scale, 1));
  color: var(--ui-text-muted);
`

export const SC_MeshWarn = styled.p`
  margin: 0;
  padding: 8px 12px;
  border-radius: var(--ui-radius-md);
  font-size: var(--orbit-font-sm);
  line-height: calc(1.45 * var(--leading-scale, 1));
  color: var(--ui-text-highlighted);
  background: color-mix(in srgb, var(--ui-warning) 12%, transparent);
`

export const SC_MeshError = styled.p`
  margin: 0;
  font-size: var(--orbit-font-sm);
  line-height: calc(1.45 * var(--leading-scale, 1));
  color: var(--ui-error);
`

export const SC_MeshRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
`

export const SC_MeshTabs = styled.div`
  display: flex;
  gap: 4px;
  padding: 3px;
  border-radius: var(--ui-radius-md);
  background: var(--orbit-soft);
  justify-self: start;
  max-width: 100%;
  overflow-x: auto;
`

export const SC_MeshTab = styled('button', { active: Boolean })`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border: none;
  border-radius: var(--ui-radius-sm);
  font-size: var(--orbit-font-sm);
  cursor: pointer;
  color: ${(p) => (p.active ? 'var(--orbit-white)' : 'var(--ui-text-muted)')};
  background: ${(p) => (p.active ? 'var(--orbit-cta)' : 'transparent')};
  min-height: var(--orbit-target);
  white-space: nowrap;
  transition: background-color ${() => TRANSITIONS.QUICK};

  svg {
    width: 16px;
    height: 16px;
  }
`

export const SC_MeshList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-md);
  overflow: hidden;
`

export const SC_MeshItem = styled.li`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ui-border);

  &:last-child {
    border-bottom: none;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    flex-wrap: wrap;
  }
`

export const SC_MeshItemIcon = styled.span`
  display: inline-flex;
  font-size: 16px;
  color: var(--ui-text-muted);
  flex-shrink: 0;
`

export const SC_MeshItemMain = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
`

export const SC_MeshItemName = styled.span`
  font-size: 14px;
  color: var(--ui-text-highlighted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

export const SC_MeshItemMeta = styled.span`
  font-size: 12px;
  color: var(--ui-text-dimmed);
  overflow: hidden;
  text-overflow: ellipsis;
  overflow-wrap: anywhere;
`

export const SC_MeshItemActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
`

export const SC_MeshProps = styled.dl`
  margin: 0;
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(0, 1fr);
  gap: 6px 16px;
  font-size: var(--orbit-font-sm);

  dt {
    color: var(--ui-text-dimmed);
  }

  dd {
    margin: 0;
    color: var(--ui-text-highlighted);
    overflow-wrap: anywhere;
  }
`

export const SC_MeshMono = styled.span`
  font-family: ui-monospace, monospace;
  font-size: 12px;
`

export const SC_MeshForm = styled.form`
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 8px;
`

export const SC_MeshField = styled.label`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1 1 180px;
  font-size: 12px;
  color: var(--ui-text-muted);
`

/** Короткое поле (порт). */
export const SC_MeshFieldNarrow = styled(SC_MeshField)`
  flex: 0 0 96px;
`

export const SC_MeshInput = styled.input`
  ${() => field}
`

export const SC_MeshDetails = styled.details`
  &.privacy {
    overflow-wrap: anywhere;

    > * + * {
      margin-top: 12px;
    }

    summary {
      color: var(--ui-primary);
      font-weight: 600;
    }

    label {
      min-width: 0;
    }

    li {
      flex-wrap: wrap;
    }

    li > div:first-child {
      flex: 1 1 220px;
    }
  }

  font-size: var(--orbit-font-sm);
  color: var(--ui-text-muted);

  summary {
    cursor: pointer;
    margin-bottom: 8px;
  }
`

export const SC_MeshLinkButton = styled.button`
  border: none;
  background: none;
  padding: 0;
  font-size: var(--orbit-font-sm);
  color: var(--ui-primary);
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`

/** Переключатель сетей (Meshtastic, MeshCore) над содержимым страницы. */
export const SC_MeshNetworks = styled.div`
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: var(--ui-radius-lg);
  background: var(--orbit-soft);
  justify-self: start;
  max-width: 100%;
  overflow-x: auto;
`

export const SC_MeshNetwork = styled('button', { active: Boolean })`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 16px;
  border: none;
  border-radius: var(--ui-radius-md);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  color: ${(p) => (p.active ? 'var(--orbit-white)' : 'var(--ui-text-muted)')};
  background: ${(p) => (p.active ? 'var(--orbit-cta)' : 'transparent')};
  min-height: var(--orbit-target);
  white-space: nowrap;
  transition: background-color ${() => TRANSITIONS.QUICK};

  svg {
    width: 16px;
    height: 16px;
  }
`

export const SC_MeshSelect = styled.select`
  ${() => field}
`

/** Короткая метка у узла или канала («нет ключа», «избранный»). */
export const SC_MeshBadge = styled.span`
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: var(--ui-radius-sm);
  font-size: 11px;
  font-weight: 500;
  line-height: 18px;
  vertical-align: middle;
  color: var(--ui-text-muted);
  background: var(--orbit-soft);
`
