// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SidebarToggle } from './SidebarToggle';

afterEach(() => {
  cleanup();
});

describe('SidebarToggle', () => {
  it('calls onToggleSidebarVisible when clicked', () => {
    const onToggleSidebarVisible = vi.fn();
    const { container } = render(
      <SidebarToggle isSidebarVisible onToggleSidebarVisible={onToggleSidebarVisible} />
    );

    const button = container.querySelector('.sidebar-toggle button')!;
    fireEvent.click(button);

    expect(onToggleSidebarVisible).toHaveBeenCalledTimes(1);
  });

  it('reflects isSidebarVisible via aria-pressed rather than a visual active state', () => {
    const { container, rerender } = render(
      <SidebarToggle isSidebarVisible onToggleSidebarVisible={vi.fn()} />
    );
    const button = container.querySelector('.sidebar-toggle button')!;
    expect(button.getAttribute('aria-pressed')).toBe('true');

    rerender(<SidebarToggle isSidebarVisible={false} onToggleSidebarVisible={vi.fn()} />);
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('stationary sidebar toggle geometry', () => {
  const read = (path: string) =>
    readFileSync(join(__dirname, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('uses one toggle position regardless of sidebar visibility', () => {
    const toggle = read('SidebarToggle.css');
    expect(toggle).toMatch(/\.sidebar-toggle\s*\{[^}]*left:\s*var\(--sidebar-toggle-left\);/);
    expect(toggle).not.toContain('data-sidebar-collapsed');
    expect(toggle).not.toContain('data-runtime');
    const app = read('../AppLayout.css');
    expect(app).toMatch(/\.app-layout\s*\{[^}]*--sidebar-toggle-left:\s*calc\(var\(--sidebar-padding-inline\) \+ var\(--space-4\)\);/);
    expect(app).toMatch(/:root\[data-runtime='tauri'\] \.app-layout\s*\{[^}]*--sidebar-toggle-left:\s*calc\(72px \+ var\(--sidebar-padding-inline\)\);/);
    const origins = [...app.matchAll(/([^{}]+)\{([^{}]*--sidebar-toggle-left:[^{}]*)\}/g)];
    expect(origins).toHaveLength(2);
    expect(origins.every((match) => !match[1]?.includes('data-sidebar-collapsed'))).toBe(true);
  });

  it('reserves the same toggle origin and medium button width in the collapsed topbar', () => {
    const topbar = read('../../page/topbar/Page.TopBar.css');
    expect(topbar).toMatch(/\.app-layout\[data-sidebar-collapsed='true'\] \.topbar\s*\{[^}]*padding-left:\s*calc\(var\(--sidebar-toggle-left\) \+ var\(--height-md\)\);/);
    expect(topbar).not.toContain('data-runtime');
  });
});
