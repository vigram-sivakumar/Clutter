import React from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { UnsplashPicker } from '../../../packages/ui/src/components/unsplash-picker/UnsplashPicker';
import { ImagePickerThumbnail } from '../../../packages/ui/src/components/image-picker/ImagePickerThumbnail';
import { CoverAttribution } from '../../../packages/ui/src/components/cover-attribution/CoverAttribution.jsx';
import { EditableText } from '../../../packages/ui/src/components/editable-text/EditableText';
import { brokenImage, sampleSquare } from '../sampleMedia.mjs';
import { Case, Section } from '../storyHelpers.jsx';

export default { title: 'Components/Media and text' };

// Deterministic photos; thumbnails are Unsplash-hosted URLs, which the browser tests answer offline.
const photo = (n) => ({
  provider: 'unsplash',
  photoId: `photo${n}`,
  src: `https://images.unsplash.com/photo-${n}?w=1080`,
  thumbnail: `https://images.unsplash.com/photo-${n}?w=200`,
  photographer: `Photographer ${n}`,
  profile: `https://unsplash.com/@photographer${n}`,
  downloadLocation: `https://api.unsplash.com/photos/photo${n}/download`,
});
const photos = [1, 2, 3, 4, 5, 6].map(photo);

const browse = fn(async ({ action, query }) => (action === 'search' && query === 'none' ? [] : photos));

function clearEditorialCache() {
  try { localStorage.removeItem('clutter-unsplash-editorial'); } catch { /* storage unavailable */ }
}

export const UnsplashBrowse = {
  args: { onSelect: fn() },
  loaders: [async () => { clearEditorialCache(); }],
  render: ({ onSelect }) => (
    <div style={{ width: 360, height: 420, display: 'grid' }}>
      <UnsplashPicker browse={browse} onSelect={onSelect} openExternal={() => {}} />
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const first = await canvas.findByRole('button', { name: /Photographer 1/ }, { timeout: 8000 });
    await userEvent.click(first);
    expect(args.onSelect).toHaveBeenCalledTimes(1);
    expect(args.onSelect.mock.calls[0][0].photoId).toBe('photo1');
  },
};

export const UnsplashEmptySearch = {
  loaders: [async () => { clearEditorialCache(); }],
  render: () => (
    <div style={{ width: 360, height: 420, display: 'grid' }}>
      <UnsplashPicker browse={browse} onSelect={() => {}} openExternal={() => {}} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: /Photographer 1/ }, { timeout: 8000 });
    await userEvent.type(canvas.getByRole('searchbox'), 'none');
    await waitFor(() => expect(canvas.queryByRole('button', { name: /Photographer 1/ })).toBeNull(), { timeout: 3000 });
  },
};

export const UnsplashFailure = {
  loaders: [async () => { clearEditorialCache(); }],
  render: () => (
    <div style={{ width: 360, height: 420, display: 'grid' }}>
      <UnsplashPicker browse={async () => { throw new Error('offline'); }} onSelect={() => {}} openExternal={() => {}} />
    </div>
  ),
};

export const Thumbnails = {
  render: () => (
    <Section title="ImagePickerThumbnail">
      <Case name="loaded"><div style={{ width: 64, height: 64 }}><ImagePickerThumbnail src={sampleSquare} className="media-story-thumb" /></div></Case>
      <Case name="failed → placeholder"><div style={{ width: 64, height: 64 }}><ImagePickerThumbnail src={brokenImage} className="media-story-thumb" /></div></Case>
    </Section>
  ),
};

// The credit is positioned and coloured by the cover that hosts it (white text, absolutely placed), so each
// case sits in a positioned dark box standing in for the cover picture; a solid colour keeps contrast
// measurable and the pixels deterministic.
const Cover = ({ children }) => (
  <div style={{ position: 'relative', width: 320, height: 64, backgroundColor: '#1f3f7a' }}>{children}</div>
);

export const Attribution = {
  render: () => (
    <div style={{ display: 'grid', gap: 12 }}>
      <Case name="credit with photographer"><Cover><CoverAttribution credit={{ photographer: 'Ada Lovelace', profile: 'https://unsplash.com/@ada' }} source="https://images.unsplash.com/photo-1" openExternal={() => {}} /></Cover></Case>
      <Case name="Unsplash source only"><Cover><CoverAttribution source="https://images.unsplash.com/photo-1" openExternal={() => {}} /></Cover></Case>
      <Case name="non-Unsplash source renders nothing"><Cover><CoverAttribution source="https://example.com/cover.png" openExternal={() => {}} /></Cover></Case>
    </div>
  ),
};

export const AttributionOpensExternally = {
  args: { openExternal: fn() },
  render: ({ openExternal }) => (
    <Cover>
      <CoverAttribution credit={{ photographer: 'Ada Lovelace', profile: 'https://unsplash.com/@ada' }} source="https://images.unsplash.com/photo-1" openExternal={openExternal} />
    </Cover>
  ),
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('link', { name: 'Ada Lovelace on Unsplash' }));
    expect(args.openExternal).toHaveBeenCalledTimes(1);
    expect(args.openExternal.mock.calls[0][0]).toContain('utm_source=clutter');
  },
};

function Editable(props) {
  const [value, setValue] = React.useState(props.value ?? 'Project plan');
  return (
    <div style={{ width: 280 }}>
      <EditableText ariaLabel="Title" placeholder="Untitled" {...props} value={value} onCommit={(next) => { if (props.reject?.(next)) return false; setValue(next); }} />
    </div>
  );
}

export const EditableStates = {
  render: () => (
    <div style={{ display: 'grid', gap: 12 }}>
      <Case name="value"><Editable /></Case>
      <Case name="empty with placeholder"><Editable value="" /></Case>
      <Case name="disabled"><Editable isDisabled /></Case>
      <Case name="nowrap truncation"><div style={{ width: 160 }}><Editable value="A long title that is cut at rest" className="editable-text--nowrap" /></div></Case>
    </div>
  ),
};

export const EditableCommitAndCancel = {
  render: () => <Editable />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByLabelText('Title');
    await userEvent.click(field);
    await userEvent.keyboard('{End} v2{Enter}');
    expect(field).toHaveTextContent('Project plan v2');
    await userEvent.click(field);
    await userEvent.keyboard('{End} discarded{Escape}');
    expect(field).toHaveTextContent('Project plan v2');
  },
};

export const EditableRejectsInvalid = {
  render: () => <Editable reject={(next) => next.trim() === ''} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByLabelText('Title');
    await userEvent.click(field);
    await userEvent.keyboard('{Control>}a{/Control}{Backspace}{Enter}');
    // Rejection keeps the session open with focus retained.
    expect(field).toHaveFocus();
  },
};
