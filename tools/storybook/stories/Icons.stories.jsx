import React, { useState } from 'react';
import { expect, userEvent, within, waitFor } from 'storybook/test';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { AppThumbnail } from '../../../packages/ui/src/components/icon/AppThumbnail.jsx';
import { iconRegistry } from '../../../packages/ui/src/components/icon/iconRegistry';
import { SpaceAvatar } from '../../../packages/ui/src/components/space-avatar/SpaceAvatar';
import { Spinner } from '../../../packages/ui/src/components/spinner/Spinner';
import { StartupFrame } from '../../../packages/ui/src/components/startup/StartupFrame.jsx';
import { GradientGrainy, GRADIENT_GRAINY_PALETTES } from '../../../packages/ui/src/components/gradient-grainy/GradientGrainy';
import { brokenImage, sampleSquare } from '../sampleMedia.mjs';
import { Case, Section } from '../storyHelpers.jsx';

export default { title: 'Components/Icons and identity' };

export const Registry = {
  name: 'Icon registry (every system icon)',
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', gap: 12 }}>
      {Object.keys(iconRegistry).map((icon) => (
        <Case key={icon} name={icon}><AppIcon icon={icon} /></Case>
      ))}
    </div>
  ),
};

export const IconOptions = {
  render: () => (
    <>
      <Section title="size and slotSize">
        <Case name="default (16 in 20)"><AppIcon icon="folder" /></Case>
        <Case name="size 12 in 12"><AppIcon icon="folder" size={12} slotSize={12} /></Case>
        <Case name="size 24 in 32"><AppIcon icon="folder" size={24} slotSize={32} /></Case>
      </Section>
      <Section title="strokeWidth">
        <Case name="shared default"><AppIcon icon="note" size={32} slotSize={36} /></Case>
        <Case name="explicit 0.8 (scales)"><AppIcon icon="note" size={32} slotSize={36} strokeWidth={0.8} /></Case>
        <Case name="explicit 2"><AppIcon icon="note" size={32} slotSize={36} strokeWidth={2} /></Case>
      </Section>
      <Section title="emoji">
        <Case name="emoji"><AppIcon emoji="🍎" /></Case>
        <Case name="emoji, larger slot"><AppIcon emoji="🥕" slotSize={32} /></Case>
      </Section>
      <Section title="Unknown or absent icon renders an empty slot">
        <Case name="absent"><AppIcon /></Case>
      </Section>
    </>
  ),
};

export const Thumbnails = {
  render: () => (
    <Section title="AppThumbnail">
      <Case name="loaded image"><AppThumbnail src={sampleSquare} size={32} radius={6} /></Case>
      <Case name="failed, fallback shown"><AppThumbnail src={brokenImage} size={32} radius={6} fallback={<AppIcon icon="brokenImage" />} /></Case>
      <Case name="failed, no fallback"><AppThumbnail src={brokenImage} size={32} radius={6} /></Case>
    </Section>
  ),
};

export const Avatars = {
  render: () => (
    <Section title="SpaceAvatar">
      <Case name="initial (no avatar)"><SpaceAvatar name="Personal" /></Case>
      <Case name="initial, empty name"><SpaceAvatar name="" /></Case>
      <Case name="emoji"><SpaceAvatar name="Fruit" avatar={{ type: 'emoji', emoji: '🍊' }} /></Case>
      <Case name="image"><SpaceAvatar name="Image" avatar={{ type: 'image', src: sampleSquare }} /></Case>
      <Case name="image failed → initial"><SpaceAvatar name="Broken" avatar={{ type: 'image', src: brokenImage }} /></Case>
    </Section>
  ),
};

export const Spinners = {
  name: 'Spinner',
  render: () => (
    <Section title="Spinner">
      <Case name="indeterminate (also used by the startup frame and thumbnails)"><Spinner label="Loading images" /></Case>
    </Section>
  ),
};

export const Startup = {
  render: () => (
    <Section title="StartupFrame" direction="column">
      <Case name="opening"><div style={{ position: 'relative', width: 280, height: 120 }}><StartupFrame /></div></Case>
      <Case name="error"><div style={{ position: 'relative', width: 280, height: 120 }}><StartupFrame error="The Space could not be opened." /></div></Case>
    </Section>
  ),
};

export const Gradients = {
  name: 'GradientGrainy (palettes)',
  decorators: [
    (Story) => {
      // The blobs are positioned randomly on mount; a fixed sequence keeps the picture reviewable.
      const original = Math.random;
      let seed = 7;
      Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      try { return <Story />; } finally { queueMicrotask(() => { Math.random = original; }); }
    },
  ],
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
      {GRADIENT_GRAINY_PALETTES.map((palette) => (
        <Case key={palette} name={palette}>
          <div style={{ position: 'relative', width: 160, height: 90, overflow: 'hidden', borderRadius: 8 }}>
            <GradientGrainy palette={palette} />
          </div>
        </Case>
      ))}
    </div>
  ),
};

function SharedAvatars() {
  const [visible, setVisible] = useState(true);
  const [reader] = useState(() => {
    const read = async () => { read.count++; return (await fetch(sampleSquare)).blob(); };
    read.count = 0;
    return read;
  });
  return <>
    <Button onClick={() => setVisible(value => !value)}>{visible ? 'Leave view' : 'Return to view'}</Button>
    <Button onClick={() => { if (reader.count !== 1) throw Error('Media was read again'); }}>Check one read</Button>
    {visible && <Section title="One image in two consumers">
      <SpaceAvatar name="Orange" spaceId="media-story" avatar={{ type: 'image', hash: 'immutable-story' }} readImage={reader} />
      <SpaceAvatar name="Orange" spaceId="media-story" avatar={{ type: 'image', hash: 'immutable-story' }} readImage={reader} />
    </Section>}
  </>;
}

export const SharedMediaSurvivesNavigation = {
  render: () => <SharedAvatars />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-thumbnail-state=loaded]').length).toBe(2));
    const images = [...canvasElement.querySelectorAll('img')];
    expect(images[0].src).toBe(images[1].src);
    const src = images[0].src;
    await userEvent.click(canvas.getByRole('button', { name: 'Leave view' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Return to view' }));
    expect([...canvasElement.querySelectorAll('img')].every(image => image.src === src)).toBe(true);
    expect(canvasElement.querySelectorAll('[data-thumbnail-state=loading]').length).toBe(0);
    await userEvent.click(canvas.getByRole('button', { name: 'Check one read' }));
  },
};
