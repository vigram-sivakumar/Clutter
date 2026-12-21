import React, { useState } from 'react';
import { expect, screen, userEvent, waitFor } from 'storybook/test';
import { PageWithCover } from '../../../packages/ui/src/features/page/PageWithCover.jsx';
import { PageTitleSection } from '../../../packages/ui/src/components/page/PageTitleSection.jsx';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { sampleWide } from '../sampleMedia.mjs';
import '../../../packages/ui/src/App.css';

// The real cover flow (menu, then the cover picker handed off from it) with only the host model stubbed, so
// browser contracts can observe the trigger's expanded and revealed state across the handoff.
export default { title: 'Features/Page cover', component: PageWithCover, parameters: { layout: 'fullscreen' } };

const page = {
  id: 'cover-page', kind: 'note', title: 'Weeknight pasta', icon: 'note', emoji: '🍅', status: 'active',
  revision: 1, metadataRevision: 1, descriptionAvailable: false,
};
const model = {
  browseUnsplash: async () => ({ results: [] }), openUnsplashLink() {}, notify() {}, setCover: async () => {},
  setPageIcon: async () => {}, preparePageIcon: async () => ({}), navigation: {}, selectPane() {}, pageId: page.id,
  readPageCover: async () => new Blob(),
};

function Flow({ cover }) {
  return (
    <div style={{ height: 520, display: 'grid' }}>
      <PageWithCover page={{ ...page, ...(cover && { cover: { provider: 'link', src: sampleWide } }) }}
        model={model} ownerDocument={document}>
        {({ topCover, controls }) => <>{topCover}<PageTitleSection title={page.title} controls={controls} /></>}
      </PageWithCover>
    </div>
  );
}

export const WithCover = { render: () => <Flow cover /> };
export const WithoutCover = { render: () => <Flow /> };

function SameSourceCopy() {
  const [copy, setCopy] = useState(false);
  return <div style={{ height: 520, display: 'grid' }}>
    <Button onClick={() => setCopy(true)}>Open copy</Button>
    <PageWithCover page={{ ...page, id: copy ? 'copy-of-cover-page' : page.id, cover: { provider: 'link', src: sampleWide } }}
      model={model} ownerDocument={document}>
      {({ topCover, controls }) => <>{topCover}<PageTitleSection title={copy ? 'Copy of Weeknight pasta' : page.title} controls={controls} /></>}
    </PageWithCover>
  </div>;
}

export const SameSourceCopyKeepsImage = {
  render: () => <SameSourceCopy />,
  play: async ({ canvasElement }) => {
    const image = canvasElement.querySelector('.page-cover__image');
    await waitFor(() => expect(image?.complete && image?.naturalWidth > 0).toBe(true));
    const cover = canvasElement.querySelector('.page-cover');
    await userEvent.click(screen.getByRole('button', { name: 'Open copy' }));
    await screen.findByText('Copy of Weeknight pasta');
    await Promise.all(cover.getAnimations().map(animation => animation.finished.catch(() => {})));
    expect(canvasElement.querySelector('.page-cover')).toBe(cover);
    expect(canvasElement.querySelector('.page-cover__image')).toBe(image);
    expect(image).toBeVisible();
  },
};
