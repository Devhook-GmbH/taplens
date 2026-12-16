import type { SVGProps } from 'react';
import { PUBLISHER_MARK } from '../brand/publisher-mark';

/** The publisher's mark (decorative: the name next to it is the accessible label). */
export const PublisherMark = (props: SVGProps<SVGSVGElement>) => (
  <svg
    viewBox={`0 0 ${PUBLISHER_MARK.width} ${PUBLISHER_MARK.height}`}
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
    {...props}
  >
    {PUBLISHER_MARK.paths.map((d) => (
      <path key={d.slice(0, 24)} d={d} />
    ))}
  </svg>
);
