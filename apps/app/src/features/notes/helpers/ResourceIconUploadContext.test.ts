import { describe, expect, it, vi } from 'vitest';
import { createResourceIconUpload } from './ResourceIconUploadContext';

describe('immediate resource icon upload', () => {
  it('dispatches the exact resource identity and reports no failure on success', async () => {
    const application = { setResourceIconFromUpload: vi.fn(async () => {}) };
    const fail = vi.fn();
    const upload = createResourceIconUpload(application, fail);
    upload('page', 'note-id', '/external/logo.png');
    upload('folder', 'folder-id', '/external/folder.png');
    await Promise.resolve();
    expect(application.setResourceIconFromUpload.mock.calls).toEqual([
      ['page', 'note-id', '/external/logo.png'],
      ['folder', 'folder-id', '/external/folder.png'],
    ]);
    expect(fail).not.toHaveBeenCalled();
  });

  it('reports a rejected immediate upload once with the original error', async () => {
    const error = new Error('asset moved');
    const application = { setResourceIconFromUpload: vi.fn(async () => { throw error; }) };
    const fail = vi.fn();
    createResourceIconUpload(application, fail)('page', 'note-id', '/external/logo.png');
    await vi.waitFor(() => expect(fail).toHaveBeenCalledExactlyOnceWith('Couldn’t change the icon', error));
  });
});
