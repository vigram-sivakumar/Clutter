import React from 'react';
function normalizeCount(count) {
  if (typeof count !== 'number' || !Number.isFinite(count)) {
    return 0;
  }
  return count;
}
export function formatCount(count, max = 99) {
  const value = normalizeCount(count);
  if (value > max) {
    return `${max}+`;
  }
  return String(value);
}
export function CountBadge({
  count,
  size = 'medium',
  max = 99,
  className,
  children,
}) {
  const value = normalizeCount(count);
  if (value <= 0) {
    return null;
  }
  const label = formatCount(value, max);
  return (
    <span
      className={['count-badge', `count-badge--${size}`, className]
        .filter(Boolean)
        .join(' ')}
      aria-label={`${value} items`}
    >
      {children ?? label}
    </span>
  );
}
