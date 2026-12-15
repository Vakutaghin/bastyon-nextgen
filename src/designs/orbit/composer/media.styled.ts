import styled from 'vue3-styled-components'
import type { PropType } from 'vue'
import type { GridTile } from '@/helpers/content/image-grid-layout'
const heightRatio = { type: Number, required: true as const }
export const SC_Photos = styled('div', { heightRatio })`
  position: relative;
  width: 100%;
  max-width: min(100%, ${(p) => 420 / p.heightRatio}px);
  aspect-ratio: ${(p) => 1 / p.heightRatio};
  margin: auto;
`
export const SC_Photo = styled('button', {
  heightRatio,
  tile: { type: Object as PropType<GridTile>, required: true as const },
})`
  position: absolute;
  left: ${(p) => 100 * p.tile.x}%;
  top: ${(p) => (100 * p.tile.y) / p.heightRatio}%;
  width: ${(p) => 100 * p.tile.w}%;
  height: ${(p) => (100 * p.tile.h) / p.heightRatio}%;
  padding: 0;
  border: 2px solid var(--ui-bg-control);
  background: var(--orbit-soft);
  border-radius: var(--ui-radius-md);
  overflow: hidden;
  cursor: pointer;

  &[aria-pressed='true'],
  &[data-target='true'] {
    border-color: var(--ui-primary);
  }

  &[data-moving='true'] {
    opacity: 0.5;
  }

  &[draggable='true'] {
    cursor: grab;
  }

  && img {
    width: 100%;
    height: 100%;
    max-height: none;
    border-radius: 0;
    object-fit: cover;
    display: block;
  }

  span {
    position: absolute;
    top: 4px;
    left: 4px;
    color: var(--ui-text);
    background: var(--ui-bg-panel);
    border-radius: 50%;
    width: 24px;
    height: 24px;
    display: grid;
    place-items: center;
    font-size: var(--orbit-font-sm);
  }

  &[aria-pressed='true'] span {
    color: var(--orbit-white);
    background: var(--orbit-cta);
  }
`
export const SC_Studio = styled('div', { preset: String })`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;

  > div {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
  }

  .stage {
    margin: auto;
    position: relative;
    max-width: 100%;
    overflow: hidden;
    border-radius: var(--ui-radius-md);
  }

  img {
    display: block;
    max-height: 45vh;
    max-width: 100%;
    filter: ${(p) => p.preset || 'none'};
  }

  .crop {
    position: absolute;
    border: 2px solid var(--orbit-white);
    cursor: move;
    box-shadow: 0 0 0 100vmax var(--orbit-scrim);
    touch-action: none;
  }

  .crop span {
    position: absolute;
    right: -8px;
    bottom: -8px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 3px solid var(--orbit-white);
    background: var(--ui-primary);
    cursor: nwse-resize;
  }
`
export const SC_Cover = styled.div`
  min-width: 0;

  > * {
    min-width: 0;
    max-width: 100%;
  }
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;

  small {
    color: var(--ui-text-muted);
  }

  [role='alert'] {
    color: var(--orbit-error);
  }

  section {
    display: grid;
    place-items: center;
    aspect-ratio: 16/9;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
    max-height: 35vh;
    width: 100%;
    overflow: hidden;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
  }

  img,
  video {
    height: 100%;
    width: 100%;
    max-height: 35vh;
    object-fit: contain;
    border-radius: var(--ui-radius-md);
  }

  div {
    display: flex;
    overflow: hidden;
    border-radius: var(--ui-radius-md);
  }

  span {
    min-width: 0;
    flex: 1;
  }

  span img {
    display: block;
    height: 44px;
    object-fit: cover;
    border-radius: 0;
  }

  input[type='range'] {
    width: 100%;
    accent-color: var(--ui-primary);
    min-height: var(--orbit-target);
  }
`
export const SC_Models = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;

  label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    cursor: pointer;
  }

  label.selected {
    background: var(--ui-bg-control);
    border-color: var(--ui-primary);
  }

  strong {
    margin-left: auto;
  }

  small {
    color: var(--ui-text-muted);
    flex-basis: 100%;
  }

  b {
    color: var(--ui-primary);
    font-size: var(--orbit-font-sm);
  }

  input,
  progress {
    accent-color: var(--ui-primary);
  }

  progress {
    width: 100%;
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: end;
  }
`
