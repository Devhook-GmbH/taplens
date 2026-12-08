import type { SVGProps } from 'react';

/** Brand mark: an aperture ring with an off-centre focus point. */
export const LensIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" {...props}>
    <circle cx="16" cy="16" r="11.5" stroke="currentColor" strokeWidth="2.5" />
    <path
      d="M16 4.5v5M27.5 16h-5M16 27.5v-5M4.5 16h5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      opacity=".45"
    />
    <circle cx="18.5" cy="13.5" r="3.5" fill="currentColor" />
  </svg>
);
