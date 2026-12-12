// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Button } from '@components/button/Button';
import { CollectionEntryProperties } from './CollectionEntryProperties';

afterEach(cleanup);

describe('CollectionEntryProperties — one value', () => {
  it('draws whatever it is given in its own element', () => {
    const { container } = render(<CollectionEntryProperties>12 September, 09:03 AM</CollectionEntryProperties>);

    expect(container.firstElementChild).toHaveClass('collection-entry-properties');
    expect(container.firstElementChild).toHaveTextContent('12 September, 09:03 AM');
  });

  it('one per value: siblings stay separate elements', () => {
    const { container } = render(
      <>
        <CollectionEntryProperties>5 Oct</CollectionEntryProperties>
        <CollectionEntryProperties>12 KB</CollectionEntryProperties>
      </>
    );

    expect([...container.querySelectorAll('.collection-entry-properties')].map((el) => el.textContent)).toEqual([
      '5 Oct',
      '12 KB',
    ]);
  });

  it('forwards ref, merges className and passes attributes through', () => {
    const ref = createRef<HTMLDivElement>();
    const { container } = render(
      <CollectionEntryProperties ref={ref} className="mine" data-date="2026-09-12T09:03:00.000Z">
        x
      </CollectionEntryProperties>
    );

    expect(ref.current).toBe(container.firstElementChild);
    expect(container.firstElementChild).toHaveClass('collection-entry-properties', 'mine');
    expect(container.firstElementChild).toHaveAttribute('data-date', '2026-09-12T09:03:00.000Z');
  });
});

describe('CollectionEntryProperties — passive layout', () => {
  it('is not a focus stop and lets the shared child control own activation', () => {
    const onClick = vi.fn();
    const { container } = render(<CollectionEntryProperties>
      <Button size="xs" onClick={onClick}>Open</Button>
    </CollectionEntryProperties>);
    expect(container.firstElementChild).not.toHaveAttribute('role');
    expect(container.firstElementChild).not.toHaveAttribute('tabindex');
    const button = screen.getByRole('button', { name: 'Open' });
    expect(button.tabIndex).toBe(0);
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
