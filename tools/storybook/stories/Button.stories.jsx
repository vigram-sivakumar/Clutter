import React from 'react';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';

export default {
  title: 'Components/Button',
  component: Button,
};

export const States = {
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
      <Button>Default</Button>
      <Button variant="primary">Primary</Button>
      <Button variant="outline">Outline</Button>
      <Button isActive>Selected</Button>
      <Button disabled>Disabled</Button>
      <Button aria-haspopup="menu" aria-expanded="true">Expanded</Button>
    </div>
  ),
};

export const Dark = { ...States, globals: { theme: 'dark' } };
