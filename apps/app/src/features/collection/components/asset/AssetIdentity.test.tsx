// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AssetIdentity } from './AssetIdentity';

afterEach(cleanup);
describe('AssetIdentity', () => {
  it('uses the shared thumbnail for images and a normal icon on failure', () => {
    const { container } = render(<AssetIdentity kind="image" url="app://image.png" />);
    const image = container.querySelector('.app-thumbnail img')!;
    expect(image).toHaveAttribute('loading', 'lazy');
    fireEvent.error(image);
    expect(container.querySelector('.app-thumbnail img')).toBeNull();
    expect(container.querySelector('[data-icon="image"]')).not.toBeNull();
  });

  it('uses only the PDF icon even when the PDF is available', () => {
    const { container } = render(<AssetIdentity kind="pdf" url="app://manual.pdf" />);
    expect(container.querySelector('[data-icon="pdf"]')).not.toBeNull();
    expect(container.querySelector('.app-thumbnail, .asset-pdf-preview, img, canvas')).toBeNull();
  });
});
