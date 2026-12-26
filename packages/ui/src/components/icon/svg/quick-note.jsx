import * as React from "react";
const SvgIcon = props => (
  <svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
    <rect x={1.8} y={0.6} width={12.4} height={14.8} rx={2.4} stroke="currentColor" />
    <path
      d="M4.0075 4C2.78889 6.86137 1.36846 11.4614 2.30146 11.9483C3.28551 12.4617 4.58741 9.0361 6.33551 6.8613C6.83305 6.24232 7.51927 6.6298 7.35595 7.40697C6.96373 9.27327 6.46907 11.7257 7.66329 11.9483C9.36934 12.2662 12.5377 5.27172 12.294 8.1331C12.0502 10.9945 14 11.9483 14 11.9483"
      transform="translate(3.2 1.2) scale(0.6)"
      stroke="currentColor"
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
    />
    <path d="M4.4 10.4h7.2M4.4 12.6h3.6" stroke="currentColor" strokeLinecap="round" />
  </svg>
);
export default SvgIcon;
