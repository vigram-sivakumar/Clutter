import React, { type ReactNode } from 'react';

export function Pill({ children, size }: { children: ReactNode; size?: 'small' }) {
  return (
    <span className={size === 'small' ? 'pill pill--small' : 'pill'}>
      <span className="pill__label">{children}</span>
    </span>
  );
}
