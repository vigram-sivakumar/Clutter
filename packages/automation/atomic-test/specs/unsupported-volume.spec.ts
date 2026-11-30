import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { testIds } from '../../../../apps/app/src/shared/testing/selectors';
import { assertIsolatedProfile } from '../isolation';
import { HOME, registerSpace, temporaryFiles } from './helpers';

// Every registered Space is classified before bootstrap scans or writes (ADR-063 / current
// assertSpaceFilesystemSupported contract). Unsupported volumes are refused at open,
// not opened read-only. Real disk images, real app. Low-level writer refusal is covered
// separately by native atomic writer/IPC tests.
const ORIGINAL = '---\nid: note-welcome\nfavorite: false\nstatus: active\n---\nOriginal body\n';

for (const [format, label] of [['ExFAT', 'exfat'], ['MS-DOS', 'fat32'], ['HFS+J', 'hfsplus']] as const) {
  describe(`a Space on a ${format} volume`, () => {
    const root = `${HOME}/Documents/Vol-${label}`;
    const image = `${HOME}/${label}.dmg`;

    after(async () => {
      await browser.execute(() => localStorage.removeItem('clutter.spaces.v1'));
      try {
        execFileSync('hdiutil', ['detach', root, '-force']);
      } catch {
        /* already detached */
      }
    });

    it('refuses to open, explains why, preserves the registry and writes nothing', async () => {
      await browser.pause(3000);
      await assertIsolatedProfile({ fakeHome: HOME, approvedRoot: `${HOME}/Documents` });
      fs.mkdirSync(root, { recursive: true });
      execFileSync('hdiutil', ['create', '-size', '16m', '-fs', format, '-volname', `V${label}`.slice(0, 11).toUpperCase(), image]);
      execFileSync('hdiutil', ['attach', image, '-mountpoint', root, '-nobrowse']);
      fs.mkdirSync(`${root}/.clutter`);
      fs.writeFileSync(`${root}/Welcome.md`, ORIGINAL);

      // Observe the exact pre-open state after mounting and writing our fixture.
      const before = fs.statSync(`${root}/Welcome.md`);
      const rootEntries = fs.readdirSync(root).sort();
      const clutterEntries = fs.readdirSync(`${root}/.clutter`).sort();
      const registry = JSON.stringify({ paths: [root], activePath: root });
      const reason = `Couldn’t open “Vol-${label}”: not on an APFS drive`;

      await registerSpace(root);
      await browser.waitUntil(async () => {
        return browser.execute((message: string) => {
          const text = document.body.innerText;
          return text.includes('Let’s create a space') && text.includes(message);
        }, reason);
      }, { timeout: 30000, timeoutMsg: 'Expected Welcome and exact unsupported-volume refusal' });

      const actual = await browser.execute((tab: string) => ({
        text: document.body.innerText,
        registry: localStorage.getItem('clutter.spaces.v1'),
        hasNotes: document.querySelector('[data-testid="' + tab + '"]') !== null,
        hasEditor: document.querySelector('.cm-content') !== null,
        alerts: Array.from(document.querySelectorAll('[role="alert"]'), element => element.textContent ?? ''),
      }), testIds.sidebar.tab('notes'));
      console.log(`VOLUME ${format}:`, JSON.stringify(actual));
      expect(actual.alerts.filter(text => text.includes(reason))).toHaveLength(1);
      expect(actual.hasNotes).toBe(false);
      expect(actual.hasEditor).toBe(false);
      expect(actual.registry).toBe(registry);
      expect(actual.text).not.toContain('Couldn’t save the space settings');
      expect(actual.text).not.toContain('Can’t save safely to this location');

      // The refusal must not initialise, repair, replace or write anything.
      expect(fs.readFileSync(`${root}/Welcome.md`, 'utf8')).toBe(ORIGINAL);
      const after = fs.statSync(`${root}/Welcome.md`);
      expect(after.ino).toBe(before.ino);
      expect(after.mtimeMs).toBe(before.mtimeMs);
      expect(fs.readdirSync(root).sort()).toEqual(rootEntries);
      expect(fs.readdirSync(`${root}/.clutter`).sort()).toEqual(clutterEntries);
      expect(temporaryFiles(root)).toEqual([]);
    });
  });
}
