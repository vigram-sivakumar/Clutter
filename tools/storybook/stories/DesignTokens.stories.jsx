import React, { useEffect, useState } from 'react';
import tokensCss from '../../../packages/ui/src/design-system/tokens.css?raw';
import themeCss from '../../../packages/ui/src/design-system/theme.css?raw';
import { declaredTokens } from '../tokenDeclarations.mjs';

// The catalogue lists the custom properties declared by the production token and theme files and reads
// each value from the live document, so it cannot drift from them and keeps no second table of values.

const rootTokens = declaredTokens(tokensCss);
const themeTokens = declaredTokens(themeCss);

const cell = {
  padding: '4px 12px 4px 0',
  verticalAlign: 'middle',
  font: 'var(--fw-regular) var(--text-ui-caption)/var(--lh-ui-caption) var(--font-mono)',
  color: 'var(--foreground-secondary)',
  whiteSpace: 'nowrap',
};

function Preview({ name, value }) {
  const pixels = /^-?\d+(\.\d+)?px$/.test(value);
  if (/^--(shadow|ring)-/.test(name))
    return (
      <span
        data-token-preview="shadow"
        style={{
          display: 'block', width: 48, height: 24, borderRadius: 6,
          background: 'var(--surface-primary)', boxShadow: `var(${name})`,
        }}
      />
    );
  if (/^--fw-/.test(name))
    return <span style={{ fontWeight: value, fontFamily: 'var(--font-sans)' }}>Aa</span>;
  if (/^--(text|lh)-/.test(name) && pixels)
    return <span style={{ fontSize: value, lineHeight: 1, fontFamily: 'var(--font-sans)' }}>Aa</span>;
  if (/^--(space|height|radius|icon|dialog|btn-gap)-/.test(name) && pixels)
    return (
      <span
        data-token-preview="length"
        style={{ display: 'block', width: value, height: 8, background: 'var(--foreground-tertiary)' }}
      />
    );
  if (value && CSS.supports('color', value))
    return (
      <span
        data-token-preview="colour"
        style={{
          display: 'block', width: 48, height: 20, borderRadius: 4,
          background: `var(${name})`, boxShadow: 'inset 0 0 0 1px var(--border-strong)',
        }}
      />
    );
  return null;
}

function Catalogue({ sections, theme }) {
  const [values, setValues] = useState({});
  useEffect(() => {
    // Passive effects run after the preview decorator has applied data-theme, so values match the theme.
    const computed = getComputedStyle(document.documentElement);
    const next = {};
    for (const { names } of sections)
      for (const name of names) next[name] = computed.getPropertyValue(name).trim();
    setValues(next);
  }, [sections, theme]);
  return sections.map(({ title, names }) => (
    <section key={title} style={{ marginBottom: 24 }} aria-label={title}>
      <h3 style={{ margin: '0 0 8px', font: 'var(--fw-semibold) var(--text-ui-body)/var(--lh-ui-body) var(--font-sans)', color: 'var(--foreground-primary)' }}>
        {title}
      </h3>
      <table style={{ borderCollapse: 'collapse' }}>
        <tbody>
          {names.map((name) => (
            <tr key={name} data-token={name}>
              <th scope="row" style={{ ...cell, textAlign: 'left', fontWeight: 'var(--fw-regular)' }}>{name}</th>
              <td style={cell}><Preview name={name} value={values[name] ?? ''} /></td>
              <td style={{ ...cell, whiteSpace: 'normal', maxWidth: 420, wordBreak: 'break-word' }}>{values[name]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  ));
}

export default {
  title: 'Design system/Tokens',
  parameters: { layout: 'padded' },
};

export const Primitives = {
  name: 'Primitives (tokens.css)',
  render: (_args, { globals }) => <Catalogue sections={rootTokens} theme={globals.theme} />,
};

export const Theme = {
  name: 'Theme roles (theme.css)',
  render: (_args, { globals }) => <Catalogue sections={themeTokens} theme={globals.theme} />,
};
