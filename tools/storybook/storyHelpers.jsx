import React, { useLayoutEffect, useRef, useState } from 'react';
import { InlineMessage } from '../../packages/ui/src/components/inline-message/InlineMessage.jsx';
import { mountEditorPreview } from './editorPreview.mjs';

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

/** Real editor fixture. Only the frame/status belongs to Storybook, never block markup. */
export function EditorStage({ sample, readOnly = false, selected = false, width = 640, hasContent = false, className }) {
  const target = useRef(null);
  const [state, setState] = useState('loading');
  const [error, setError] = useState('');
  const [opened, setOpened] = useState('');
  useLayoutEffect(() => {
    let current = true;
    setState('loading');
    setError('');
    setOpened('');
    const preview = mountEditorPreview(target.current, {
      sample, readOnly, selected, hasContent,
      onStatus: (message) => { if (current) setError(message); },
      onOpen: (taskId) => { if (current) setOpened('Requested preview task: ' + taskId); },
    });
    preview.ready.then(() => {
      if (current) setState('ready');
    }).catch((failure) => {
      if (current) { setState('error'); setError(failure.message); }
    });
    return () => { current = false; preview.destroy(); };
  }, [sample, readOnly, selected, hasContent]);
  return (
    <section className={className} aria-label="Editor preview" data-editor-preview={state} data-block-selection-canvas=""
      style={{ width: '100%', maxWidth: width, padding: 'var(--space-32)', boxSizing: 'border-box' }}>
      <p style={label} data-editor-ui="">Local preview — edits are not saved to a Space.</p>
      {sample.images && <p style={label} data-editor-ui="">Image actions report requests below; they do not replace, download or delete Space files.</p>}
      {sample.tasks && <p style={label} data-editor-ui="">Task controls use sample state. Opening a task reports its ID here.</p>}
      <div ref={target} className="editor-content" />
      {state === 'loading' && <span role="status" data-editor-ui="">Preparing editor…</span>}
      {error && <InlineMessage data-editor-ui="">{error}</InlineMessage>}
      {opened && <output aria-live="polite" style={label} data-editor-ui="">{opened}</output>}
    </section>
  );
}
