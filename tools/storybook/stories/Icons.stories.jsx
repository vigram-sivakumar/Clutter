import React, { useState } from 'react';
import { expect, userEvent, within, waitFor } from 'storybook/test';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { NoteCard } from '../../../packages/ui/src/components/icon/NoteCard.jsx';
import { AppThumbnail } from '../../../packages/ui/src/components/icon/AppThumbnail.jsx';
import { iconRegistry } from '../../../packages/ui/src/components/icon/iconRegistry';
import { SpaceAvatar } from '../../../packages/ui/src/components/space-avatar/SpaceAvatar';
import { MediaUrlProvider } from '../../../packages/ui/src/components/image-picker/mediaUrl';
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
        <Case key={icon} name={icon}><AppIcon icon={icon} size={/^caret(Up|Down|Left|Right)$|Sm$/.test(icon) ? 12 : undefined} /></Case>
      ))}
    </div>
  ),
};

export const Keylines = {
  name: 'Keylines (16 canvas in 20 wrapper)',
  render: () => {
    const guide = { position: 'relative', width: 20, height: 20, background: 'repeating-linear-gradient(0deg,transparent 0 19px,#8884 19px 20px)', outline: '1px solid #8886' };
    const box = (w, h) => <span style={{ position: 'absolute', left: (20 - w) / 2, top: (20 - h) / 2, width: w, height: h, border: '1px dashed #e5484d88', boxSizing: 'border-box' }} />;
    const names = ['note', 'calendarBlank', 'folder', 'folderOpen', 'lock', 'tag', 'link', 'settings', 'heart', 'flag', 'clock', 'info', 'circleTick'];
    return (
      <Section title="Square 12x12, circle 12.5, portrait 11x13, landscape 14x10 (dashed)">
        {names.map((icon) => (
          <Case key={icon} name={icon}><span style={guide}>{box(12, 12)}<span style={{ position: 'absolute', inset: 0 }}><AppIcon icon={icon} /></span></span></Case>
        ))}
      </Section>
    );
  },
};

export const SmallSet = {
  name: '12px set (real 12px assets)',
  render: () => (
    <Section title="AppIcon picks the Sm asset at size 12">
      {['caretUp', 'caretDown', 'caretLeft', 'caretRight', 'dismiss', 'arrowUp', 'arrowDown', 'dragHandle'].map((icon) => (
        <Case key={icon} name={icon}><AppIcon icon={icon} size={12} /></Case>
      ))}
    </Section>
  ),
};

/** One task card drawing at the three sizes the app uses. */
function TaskCardSizes({ name, children }) {
  return (
    <>
      <Case name={`${name}, 20px`}><span className="app-icon">{children}</span></Case>
      <Case name={`${name}, 16px`}><span className="app-icon" style={{ '--note-card-height': '16px' }}>{children}</span></Case>
      <Case name={`${name}, 30px (recently opened row)`}>
        <div className="new-tab__recent-list">
          <div className="entry--two-line">
            <div className="entry__leading"><span className="app-icon">{children}</span></div>
          </div>
        </div>
      </Case>
    </>
  );
}

export const IconOptions = {
  render: () => (
    <>
      <Section title="size and slotSize">
        <Case name="default (16 in 20)"><AppIcon icon="folder" /></Case>
        <Case name="size 12 picks the 12px asset"><AppIcon icon="dismiss" size={12} /></Case>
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
      <Section title="noteId: a note with no icon of its own gets a card drawn from its ID (default 20px)">
        {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((noteId) => (
          <Case key={noteId} name={`note ${noteId}`}><AppIcon icon="note" noteId={noteId} /></Case>
        ))}
        <Case name="an emoji wins"><AppIcon icon="note" noteId="a" emoji="🍎" /></Case>
        <Case name="no noteId: system glyph"><AppIcon icon="note" /></Case>
      </Section>
      <Section title="noteId at 16px (tabs and breadcrumbs)">
        {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((noteId) => (
          <Case key={noteId} name={`note ${noteId}`}>
            <span style={{ '--note-card-height': '16px' }}><AppIcon icon="note" noteId={noteId} /></span>
          </Case>
        ))}
      </Section>
      <Section title="noteId at 30px (recently opened rows)">
        {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((noteId) => (
          <Case key={noteId} name={`note ${noteId}`}>
            <div className="new-tab__recent-list">
              <div className="entry--two-line">
                <div className="entry__leading"><AppIcon icon="note" noteId={noteId} /></div>
              </div>
            </div>
          </Case>
        ))}
      </Section>
      <Section title="daily note: the day number over two lines, no red (default 20px, 16px and 30px)">
        <Case name="daily 25, 20px"><AppIcon icon="calendarToday" day={25} /></Case>
        <Case name="daily 1, 20px"><AppIcon icon="calendarToday" day={1} /></Case>
        <Case name="daily 25, 16px"><span style={{ '--note-card-height': '16px' }}><AppIcon icon="calendarToday" day={25} /></span></Case>
        <Case name="daily 25, 30px (recently opened row)">
          <div className="new-tab__recent-list">
            <div className="entry--two-line">
              <div className="entry__leading"><AppIcon icon="calendarToday" day={25} /></div>
            </div>
          </div>
        </Case>
      </Section>
      <Section title="template: one fixed drawing, default 20px, 16px and 30px">
        <Case name="template, 20px"><AppIcon icon="template" noteId="a" /></Case>
        <Case name="template, 16px"><span style={{ '--note-card-height': '16px' }}><AppIcon icon="template" noteId="a" /></span></Case>
        <Case name="template, 30px (recently opened row)">
          <div className="new-tab__recent-list">
            <div className="entry--two-line">
              <div className="entry__leading"><AppIcon icon="template" noteId="a" /></div>
            </div>
          </div>
        </Case>
        <Case name="no noteId: system glyph"><AppIcon icon="template" /></Case>
      </Section>
      <Section title="task: solid checkbox over two lines, 20px, 16px and 30px (Storybook only, not wired into the app)">
        <TaskCardSizes name="task"><NoteCard variant="task" /></TaskCardSizes>
      </Section>
      <Section title="quick note: squiggle line over one long and one short line">
        <Case name="quick note"><AppIcon icon="quickNote" /></Case>
        <Case name="note (for comparison)"><AppIcon icon="note" /></Case>
      </Section>
      <Section title="today options (Storybook only except A which is wired into CalendarHeader)">
        <Case name="current (wired): A — now dot"><AppIcon icon="circleDot" /></Case>
        <Case name="D: accent dot in ring (recommended)">
          <span className="app-icon">
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
              <circle cx={8} cy={8} r={5.5} stroke="currentColor" />
              <circle cx={8} cy={8} r={1.75} fill="var(--calendar-accent, currentColor)" />
            </svg>
          </span>
        </Case>
        <Case name="E: solo dot (minimal)">
          <span className="app-icon">
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
              <circle cx={8} cy={8} r={3} fill="currentColor" />
            </svg>
          </span>
        </Case>
        <Case name="F: compact ring + dot (matches caret height)">
          <span className="app-icon">
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
              <circle cx={8} cy={8} r={4.25} stroke="currentColor" />
              <circle cx={8} cy={8} r={1.4} fill="currentColor" />
            </svg>
          </span>
        </Case>
        <Case name="G: day-tile frame + dot">
          <span className="app-icon">
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
              <rect x={2.5} y={2.5} width={11} height={11} rx={3} stroke="currentColor" />
              <circle cx={8} cy={8} r={1.75} fill="currentColor" />
            </svg>
          </span>
        </Case>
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

// Stored media is a URL the host resolves from a Core reference; the browser
// owns fetching and caching, so consumers of one reference share one URL.
const resolveStoryMedia = () => sampleSquare;

function SharedAvatars() {
  const [visible, setVisible] = useState(true);
  return <MediaUrlProvider resolve={resolveStoryMedia} spaceId="media-story">
    <Button onClick={() => setVisible(value => !value)}>{visible ? 'Leave view' : 'Return to view'}</Button>
    {visible && <Section title="One image in two consumers">
      <SpaceAvatar name="Orange" spaceId="media-story" avatar={{ type: 'image', hash: 'immutable-story' }} />
      <SpaceAvatar name="Orange" spaceId="media-story" avatar={{ type: 'image', hash: 'immutable-story' }} />
    </Section>}
  </MediaUrlProvider>;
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
  },
};
