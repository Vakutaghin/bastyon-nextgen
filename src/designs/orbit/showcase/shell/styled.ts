import { BREAKPOINTS } from '@/styles/design-tokens'
import styled from 'vue3-styled-components'

export const SC_Hero = styled.section`
  background:
    radial-gradient(circle at 96% 100%, var(--orbit-sky), transparent 55%), var(--orbit-cta);
  color: var(--orbit-white);
  border-radius: var(--ui-radius-lg);
  position: relative;
  overflow: hidden;
  padding: clamp(20px, 3vw, 36px);
  isolation: isolate;

  h2 {
    font-size: clamp(1.45rem, 3vw, 2.6rem);
    font-weight: 640;
    letter-spacing: -0.05em;
    margin: 4px 0 20px;
  }

  small {
    font-size: var(--orbit-font-sm);
  }

  > div {
    position: absolute;
    width: 36%;
    height: 100%;
    top: 0;
    right: 1%;
    z-index: -1;
    display: grid;
    place-items: center;
  }

  i {
    position: absolute;
    width: 98%;
    height: 62%;
    transform: rotate(-34deg);
    border-radius: 50%;
    border: 1px solid currentcolor;
    opacity: 0.55;
  }

  i + i {
    transform: rotate(38deg);
    height: 72%;
    width: 128%;
  }

  i::before {
    content: '';
    position: absolute;
    left: 5%;
    top: 23%;
    width: 11px;
    height: 11px;
    background: currentcolor;
    border-radius: 50%;
    box-shadow: 0 0 18px currentcolor;
  }

  b {
    width: 78px;
    height: 78px;
    background: currentcolor;
    -webkit-mask: url('/img/bastyon_logo_black.svg') left center / auto 100% no-repeat;
    mask: url('/img/bastyon_logo_black.svg') left center / auto 100% no-repeat;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    > div {
      right: -2%;
      opacity: 0.5;
    }

    b {
      width: 46px;
      height: 46px;
    }
  }
`
