// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { STARTUP_LOADER_MIN_MS } from '../../app/useInitialLoadingFrame';
import { LoadingBar } from './LoadingBar';

afterEach(cleanup);

describe('LoadingBar', () => {
  it('exposes an accessible indeterminate progress bar without extra DOM', () => {
    render(<LoadingBar label="Opening Clutter…" />);
    const bar = screen.getByRole('progressbar', { name: 'Opening Clutter…' });
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(bar).toHaveTextContent('');
    expect(bar.children).toHaveLength(0);
  });

  it('uses a neutral track and completes both motion cycles at the startup timing boundary', () => {
    const css = readFileSync(join(__dirname, 'LoadingBar.css'), 'utf8');
    expect(css).toContain('width: 120px;');
    expect(css).toContain('height: 4px;');
    expect(css).toContain('background: var(--surface-tertiary);');
    expect(css).toContain('background: var(--foreground-tertiary);');
    expect(css).toContain('width: 40%;');
    expect(css).toContain('--loading-bar-cycle-duration: ' + STARTUP_LOADER_MIN_MS + 'ms;');
    expect(css).toContain('loading-bar-opening var(--loading-bar-cycle-duration) ease-in-out forwards');
    expect(css).toContain('loading-bar-flow var(--loading-bar-cycle-duration) ease-in-out var(--loading-bar-cycle-duration) infinite');
    expect(css).toMatch(/@keyframes loading-bar-opening\s*\{\s*0%\s*\{\s*transform: translateX\(0\);\s*\}\s*60%\s*\{\s*transform: translateX\(150%\);\s*\}\s*100%\s*\{\s*transform: translateX\(75%\);\s*\}\s*\}/);
    expect(css).toMatch(/@keyframes loading-bar-flow\s*\{\s*0%, 100%\s*\{\s*transform: translateX\(75%\);\s*\}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.loading-bar::before\s*\{\s*animation: none;\s*transform: translateX\(75%\);/);
    const frame = readFileSync(join(__dirname, '../../app/StartupFrame.css'), 'utf8');
    expect(frame).toMatch(/\.startup-frame\[data-fading='true'\] \.loading-bar::before\s*\{\s*animation: none;\s*transform: translateX\(75%\);/);
    expect(css).not.toContain('gradient-grainy');
  });
});
