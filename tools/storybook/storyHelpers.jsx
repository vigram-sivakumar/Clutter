import React from 'react';

// Presentation scaffolding for stories only. Components, tokens and behaviour always come from the
// production sources; nothing here styles or reimplements a component.

const label = {
  color: 'var(--foreground-tertiary)',
  font: 'var(--fw-regular) var(--text-ui-caption)/var(--lh-ui-caption) var(--font-sans)',
};

/** A titled group of variants. */
export function Section({ title, children, direction = 'row' }) {
  return (
    <section style={{ display: 'grid', gap: '8px', marginBottom: '20px' }}>
      <h3 style={{ ...label, margin: 0, fontWeight: 'var(--fw-semibold)' }}>{title}</h3>
      <div
        style={{
          display: 'flex',
          flexDirection: direction,
          flexWrap: 'wrap',
          gap: '12px',
          alignItems: direction === 'row' ? 'center' : 'flex-start',
        }}
      >
        {children}
      </div>
    </section>
  );
}

/** One variant with a caption naming the supported option it demonstrates. */
export function Case({ name, children }) {
  return (
    <figure style={{ margin: 0, display: 'grid', gap: '4px', justifyItems: 'start' }}>
      {children}
      <figcaption style={label}>{name}</figcaption>
    </figure>
  );
}

/** Reserves room for portaled/anchored overlays so a screenshot captures their whole surface. */
export function OverlayStage({ height = 320, children }) {
  return <div style={{ minHeight: `${height}px`, padding: '16px' }}>{children}</div>;
}
