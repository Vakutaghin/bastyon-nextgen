import styled from 'vue3-styled-components'

export const SC_Loader = styled.div`
  display: grid;
  place-items: center;
  width: 198px;
  height: 198px;
  position: relative;
  color: var(--orbit-brand);

  span {
    width: 62px;
    height: 62px;
    background: currentcolor;
    -webkit-mask: url('/img/bastyon_logo_black.svg') left center / auto 100% no-repeat;
    mask: url('/img/bastyon_logo_black.svg') left center / auto 100% no-repeat;
    animation: orbit-breathe 1.5s infinite ease-in-out;
  }

  i {
    border: 1px solid var(--orbit-ring);
    border-radius: 50%;
    position: absolute;
    inset: 28px;
    animation: orbit-revolve 1.95s infinite linear;
  }

  i + i {
    inset: 0;
    animation: orbit-revolve 2.4s infinite linear reverse;
    animation-delay: -0.6s;
    opacity: 0.56;
  }

  i::before {
    content: '';
    position: absolute;
    top: 50%;
    left: -5px;
    width: 9px;
    height: 9px;
    background: currentcolor;
    box-shadow: 0 0 14px var(--ui-primary);
    border-radius: 50%;
  }

  @media (prefers-reduced-motion: reduce) {
    i,
    i + i,
    span {
      animation: none;
    }
  }
`

export const SC_Skeleton = styled.div`
  display: grid;
  gap: 18px;
  width: 100%;

  div {
    display: grid;
    grid-template-columns: 44px 1fr;
    align-items: center;
    gap: 4px 14px;
  }

  i {
    height: 12px;
    border-radius: var(--ui-radius-full);
    background: linear-gradient(
      105deg,
      var(--orbit-soft) 30%,
      var(--ui-bg-control) 50%,
      var(--orbit-soft) 70%
    );
    background-size: 200% 100%;
    animation: orbit-shimmer 1.8s linear infinite;
  }

  i:first-child {
    height: 44px;
    grid-row: span 2;
  }

  i:nth-child(2) {
    width: 52%;
  }

  i:last-child {
    width: 86%;
    height: 9px;
  }

  div:nth-child(even) i:last-child {
    width: 66%;
  }
`
