import fs from 'node:fs';
import { assertIsolatedProfile } from '../isolation';
import { openNote, registerSpace, typeAtEnd } from './helpers';

const HOME = process.env.CLUTTER_FAKE_HOME as string;
const ROOT = `${HOME}/Documents/AtomicVault`;
const NOTE = `${ROOT}/Welcome.md`;

describe('an edit autosaves through the atomic writer in the real app', () => {
  // Specs share one WebKit store within a run: leave the registry as it was found.
  after(async () => {
    await browser.execute(() => localStorage.removeItem('clutter.spaces.v1'));
  });

  it('writes complete Markdown with the frontmatter intact, by replacement, leaving no temporary file', async () => {
    await browser.pause(3000);
    await assertIsolatedProfile({ fakeHome: HOME, approvedRoot: `${HOME}/Documents` });

    fs.mkdirSync(`${ROOT}/.clutter`, { recursive: true });
    fs.writeFileSync(NOTE, '---\nid: note-welcome\n---\nOriginal body\n');
    const before = fs.statSync(NOTE);

    // The isolated profile has no Spaces: register the disposable one and reload so the app opens it.
    await registerSpace(ROOT);

    await openNote('note-welcome', 'Original body');
    const pageText = (await browser.execute(() => document.body.innerText)) as string;
    expect(pageText).not.toContain('Couldn’t save the space settings');
    await typeAtEnd('note-welcome', 'Original body', ' typed by the test');
    await browser.waitUntil(() => fs.readFileSync(NOTE, 'utf8').includes('typed by the test'), {
      timeout: 20000,
      timeoutMsg: 'the edit never reached the file',
    });

    const text = fs.readFileSync(NOTE, 'utf8');
    const after = fs.statSync(NOTE);
    console.log('AUTOSAVE-RESULT ' + JSON.stringify({ text, inodeChanged: before.ino !== after.ino, birthKept: before.birthtimeMs === after.birthtimeMs, leftovers: fs.readdirSync(ROOT).filter((name) => name.startsWith('.clutter-tmp.')) }));

    expect(text).toContain('id: note-welcome');
    expect(text).toContain('Original body');
    expect(fs.readdirSync(ROOT).filter((name) => name.startsWith('.clutter-tmp.'))).toEqual([]);
    expect(after.ino).not.toBe(before.ino); // replaced whole, not rewritten in place
    expect(after.birthtimeMs).toBe(before.birthtimeMs);
  });
});
