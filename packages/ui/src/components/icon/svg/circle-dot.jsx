import * as React from "react";
const SvgIcon = props => (
  <svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
    <circle cx={8} cy={8} r={5.5} stroke="currentColor" />
    <circle cx={8} cy={8} r={1.75} fill="var(--calendar-accent, currentColor)" />
  </svg>
);
export default SvgIcon;
