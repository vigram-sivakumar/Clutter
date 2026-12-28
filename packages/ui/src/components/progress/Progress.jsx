import React from 'react';

/** A filled pie indicator and value/max caption. Callers own the values and label. */
export function Progress({ value, max, label = 'Progress', className }) {
  const maximum = Number.isFinite(max) ? Math.max(0, max) : 0;
  const current = Number.isFinite(value) ? Math.min(maximum, Math.max(0, value)) : 0;
  const fraction = maximum > 0 ? current / maximum : 0;
  const angle = fraction * 2 * Math.PI - Math.PI / 2;
  const x = 8 + 4.5 * Math.cos(angle), y = 8 + 4.5 * Math.sin(angle);
  return (
    <span
      className={['progress', className].filter(Boolean).join(' ')}
      role={maximum > 0 ? 'progressbar' : 'img'}
      aria-label={maximum > 0 ? label : `${label}: 0 of 0`}
      aria-valuemin={maximum > 0 ? 0 : undefined}
      aria-valuemax={maximum > 0 ? maximum : undefined}
      aria-valuenow={maximum > 0 ? current : undefined}
      aria-valuetext={maximum > 0 ? `${current} of ${maximum}` : undefined}
    >
      <svg className="progress__circle" data-started={current > 0 || undefined} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <circle className="progress__outline" cx="8" cy="8" r="6.25" />
        {fraction >= 1 ? <circle className="progress__value" cx="8" cy="8" r="4.5" />
          : fraction > 0 && <path className="progress__value" d={`M8 8 L8 3.5 A4.5 4.5 0 ${fraction > 0.5 ? 1 : 0} 1 ${x} ${y} Z`} />}
      </svg>
      <span className="progress__text">{current}/{maximum}</span>
    </span>
  );
}
