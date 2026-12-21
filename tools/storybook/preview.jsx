import React from 'react';
import { useLayoutEffect } from 'react';
import '../../packages/ui/src/App.css';
import './preview.css';

function Theme({ Story, theme }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const original = root.getAttribute('data-theme');
    root.setAttribute('data-theme', theme);
    return () => {
      if (original === null) root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', original);
    };
  }, [theme]);
  return <Story />;
}

export default {
  globalTypes: {
    theme: {
      description: 'Clutter theme',
      toolbar: {
        icon: 'paintbrush',
        items: ['light', 'dark'],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'light' },
  decorators: [(Story, context) => (
    <Theme Story={Story} theme={context.globals.theme} />
  )],
  parameters: { layout: 'padded' },
};
