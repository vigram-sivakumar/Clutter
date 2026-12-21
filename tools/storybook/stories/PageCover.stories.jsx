import React from 'react';
import { PageWithCover } from '../../../packages/ui/src/features/page/PageWithCover.jsx';
import { PageTitleSection } from '../../../packages/ui/src/components/page/PageTitleSection.jsx';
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
