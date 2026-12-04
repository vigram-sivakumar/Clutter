// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SettingsEntry } from '@components/settings-entry/SettingsEntry';
import { SettingsGroup } from './SettingsGroup';

afterEach(cleanup);

describe('SettingsGroup visible entries', () => {
  const count = (container: HTMLElement) => {
    const entries = container.querySelector('.settings-group__entries')!;
    return { entries: entries.children.length, dividers: entries.querySelectorAll('.settings-group__divider').length };
  };

  it('does not add a leading, trailing or empty divider for conditional entries', () => {
    function Group({ first, second, third }: { first: boolean; second: boolean; third: boolean }) {
      return <SettingsGroup>{first && <SettingsEntry title="First" />}{second ? <SettingsEntry title="Second" /> : null}{third ? <SettingsEntry title="Third" /> : undefined}</SettingsGroup>;
    }
    const view = render(<Group first second={false} third={false} />);
    expect(count(view.container)).toEqual({ entries: 1, dividers: 0 });
    view.rerender(<Group first={false} second third={false} />);
    expect(count(view.container)).toEqual({ entries: 1, dividers: 0 });
    view.rerender(<Group first second={false} third />);
    expect(count(view.container)).toEqual({ entries: 2, dividers: 1 });
    expect(screen.getByText('First').compareDocumentPosition(screen.getByText('Third')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(view.container.querySelector('.settings-group__entries')?.firstElementChild?.querySelector('.settings-group__divider')).toBeNull();
    view.rerender(<Group first second third />);
    expect(count(view.container)).toEqual({ entries: 3, dividers: 2 });
    view.rerender(<Group first={false} second={false} third={false} />);
    expect(count(view.container)).toEqual({ entries: 0, dividers: 0 });
    view.rerender(<Group first={false} second={false} third />);
    expect(count(view.container)).toEqual({ entries: 1, dividers: 0 });
  });
});
