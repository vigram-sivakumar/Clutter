// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsEntry } from './SettingsEntry';

afterEach(cleanup);

describe('SettingsEntry leading slot', () => {
  it('renders the optional leading slot before the existing title and description, without changing trailing or footer', () => {
    const view = render(
      <SettingsEntry leading={<span>Logo</span>} title="Title" description="Description" trailing={<button>Action</button>} footer={<span>Footer</span>} />
    );
    const entry = view.container.querySelector('.settings-entry')!;
    expect(Array.from(entry.children).map((child) => child.className)).toEqual(['settings-entry__leading', 'settings-entry__main', 'settings-entry__trailing']);
    expect(entry.querySelector('.settings-entry__leading')).toHaveTextContent('Logo');
    expect(entry.querySelector('.settings-entry__title')).toHaveTextContent('Title');
    expect(entry.querySelector('.settings-entry__description')).toHaveTextContent('Description');
    expect(entry.querySelector('.settings-entry__footer')).toHaveTextContent('Footer');
    expect(entry.querySelector('.settings-entry__trailing')).toHaveTextContent('Action');
    view.rerender(<SettingsEntry title="Title" description="Description" trailing={<button>Action</button>} footer={<span>Footer</span>} />);
    expect(Array.from(entry.children).map((child) => child.className)).toEqual(['settings-entry__main', 'settings-entry__trailing']);
    expect(entry.querySelector('.settings-entry__leading')).toBeNull();
  });

  it('keeps nested leading controls independent of the row click handler', () => {
    const rowClick = vi.fn();
    const leadingClick = vi.fn();
    const trailingClick = vi.fn();
    render(<SettingsEntry title="Title" onClick={rowClick} leading={<button onClick={leadingClick}>Leading</button>} trailing={<button onClick={trailingClick}>Trailing</button>} />);
    fireEvent.click(screen.getByRole('button', { name: 'Leading' }));
    fireEvent.click(screen.getByRole('button', { name: 'Trailing' }));
    expect(leadingClick).toHaveBeenCalledOnce();
    expect(trailingClick).toHaveBeenCalledOnce();
    expect(rowClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Title'));
    expect(rowClick).toHaveBeenCalledOnce();
  });
});

describe('SettingsEntry activation ownership', () => {
  it('preserves mouse-only convenience, without claiming label or portal clicks', () => {
    const activate = vi.fn();
    render(<SettingsEntry title="Field label" labelFor="field" onClick={activate}
      footer={<><input id="field" />{createPortal(<span>Portaled content</span>, document.body)}</>} />);
    fireEvent.click(screen.getByText('Field label'));
    fireEvent.click(screen.getByText('Portaled content'));
    expect(activate).not.toHaveBeenCalled();
    const root = document.querySelector('.settings-entry')!;
    expect(root).not.toHaveAttribute('tabindex');
    fireEvent.keyDown(root, { key: 'Enter' });
    expect(activate).not.toHaveBeenCalled();
    fireEvent.click(root);
    expect(activate).toHaveBeenCalledOnce();
  });
});
