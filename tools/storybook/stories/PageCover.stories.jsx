import React, { useCallback, useState } from 'react';
import { expect, screen, userEvent, waitFor } from 'storybook/test';
import { PageWithCover } from '../../../packages/ui/src/features/page/PageWithCover.jsx';
import { PageTitleSection } from '../../../packages/ui/src/components/page/PageTitleSection.jsx';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { MediaUrlProvider } from '../../../packages/ui/src/components/image-picker/mediaUrl';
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
};

function Flow({ cover, source = sampleWide }) {
  return (
    <div style={{ height: 520, display: 'grid' }}>
      <PageWithCover page={{ ...page, ...(cover && { cover: { provider: 'link', src: source } }) }}
        model={model} ownerDocument={document}>
        {({ topCover, controls }) => <>{topCover}<PageTitleSection title={page.title} controls={controls} /></>}
      </PageWithCover>
    </div>
  );
}

export const WithCover = { render: () => <Flow cover /> };
const whiteCover = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="280"><rect width="640" height="280" fill="white"/></svg>')}`;
export const WhiteCoverActions = {
  render: () => <Flow cover source={whiteCover} />,
  play: async ({ canvasElement }) => {
    const trigger = screen.getByRole('button', { name: 'Cover actions' });
    const controls = canvasElement.querySelector('.page-cover__controls');
    expect(trigger).toHaveClass('round-icon-button', 'round-icon-button--white');
    const bounds = trigger.getBoundingClientRect();
    expect(bounds.width).toBe(24);
    expect(bounds.height).toBe(24);
    expect(controls.getBoundingClientRect().width).toBe(24);
    expect(getComputedStyle(trigger).backgroundColor).toBe('rgb(255, 255, 255)');
    expect(getComputedStyle(trigger).color).toBe('rgb(30, 30, 30)');
    expect(getComputedStyle(trigger).boxShadow).not.toBe('none');
    expect(getComputedStyle(controls).opacity).toBe('1');
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu', { name: 'Cover actions' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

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

// Each page's stored cover has its own authorized URL; identical bytes keep
// the decoded cover on screen while the copy's URL loads.
function SameContentCopy() {
  const [copy, setCopy] = useState(false);
  const resolve = useCallback((reference) => `${sampleWide}#${reference.pageId}`, []);
  return <MediaUrlProvider resolve={resolve} spaceId="story-space">
    <div style={{ height: 520, display: 'grid' }}>
      <Button onClick={() => setCopy(true)}>Open copy</Button>
      <PageWithCover page={{ ...page, id: copy ? 'copy-of-cover-page' : page.id,
        cover: { provider: 'asset', attachmentId: copy ? 'copy-cover' : 'story-cover', hash: 'story-hash' } }}
        model={model} ownerDocument={document}>
        {({ topCover, controls }) => <>{topCover}<PageTitleSection title={copy ? 'Copy of Weeknight pasta' : page.title} controls={controls} /></>}
      </PageWithCover>
    </div>
  </MediaUrlProvider>;
}

export const SameContentCopyKeepsImage = {
  render: () => <SameContentCopy />,
  play: async ({ canvasElement }) => {
    const image = canvasElement.querySelector('.page-cover__image');
    await waitFor(() => expect(image?.complete && image?.naturalWidth > 0).toBe(true));
    const cover = canvasElement.querySelector('.page-cover');
    await userEvent.click(screen.getByRole('button', { name: 'Open copy' }));
    await screen.findByText('Copy of Weeknight pasta');
    expect(canvasElement.querySelector('.page-cover')).toBe(cover);
    await waitFor(() => expect(canvasElement.querySelector('.page-cover__image')?.getAttribute('src'))
      .toBe(`${sampleWide}#copy-of-cover-page`));
    expect(canvasElement.querySelector('.page-cover__image')).toBeVisible();
  },
};

function DelayedMedia() {
  const [ready, setReady] = useState(false);
  // Until the host can name the URL, the stored cover reserves its frame.
  const resolve = useCallback(() => ready ? sampleWide : '', [ready]);
  const [icon, setIcon] = useState({ src: '', pending: true });
  function load() {
    setReady(true);
    setIcon({ src: sampleWide, pending: false });
  }
  return <MediaUrlProvider resolve={resolve} spaceId="story-space">
    <div style={{ height: 520, display: 'grid' }}>
      <Button onClick={load}>Load media</Button>
      <PageWithCover page={{ ...page, emoji: undefined, configuredIcon: true, image: icon,
        cover: { provider: 'asset', attachmentId: 'story-cover', hash: 'story-hash' } }}
        model={model} ownerDocument={document}>
        {({ topCover, controls }) => <>{topCover}<PageTitleSection title={page.title} controls={controls} /></>}
      </PageWithCover>
    </div>
  </MediaUrlProvider>;
}

export const ConfiguredMediaReservesLayout = {
  render: () => <DelayedMedia />,
  play: async ({ canvasElement }) => {
    const title = canvasElement.querySelector('h1');
    const before = title.getBoundingClientRect();
    const slot = canvasElement.querySelector('.page-header-controls__identity');
    const coverWidth = canvasElement.querySelector('.page-cover').getBoundingClientRect().width;
    expect(slot).toBeVisible();
    expect(slot.querySelector('img')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Load media' }));
    await waitFor(() => expect(slot.querySelector('[data-thumbnail-state=loaded]')).not.toBeNull());
    const image = canvasElement.querySelector('.page-cover__image');
    await waitFor(() => expect(image?.complete && image?.naturalWidth > 0).toBe(true));
    await Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {})));
    expect(title.getBoundingClientRect().top).toBe(before.top);
    expect(canvasElement.querySelector('.page-cover').getBoundingClientRect().width).toBe(coverWidth);
  },
};
