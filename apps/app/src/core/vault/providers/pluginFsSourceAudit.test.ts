import { describe, expect, it } from 'vitest';
import { inspectPluginFsImports } from './testing/pluginFsSourceAudit';

describe('fs plugin source audit', () => {
  it('collects all named value imports, including aliases, multiple statements and both quote styles', () => {
    expect(inspectPluginFsImports(`
      import { readFile as read } from "@tauri-apps/plugin-fs";
      import { writeFile as write, stat } from '@tauri-apps/plugin-fs';
    `)).toEqual({ names: ['readFile', 'writeFile', 'stat'], unsupported: [] });
  });

  it('ignores comments, strings, other modules and type-only references', () => {
    expect(inspectPluginFsImports(`
      // import { writeFile } from '@tauri-apps/plugin-fs';
      const example = "import { mkdir } from '@tauri-apps/plugin-fs'";
      import { writeFile } from './another-module';
      import type { FileHandle } from '@tauri-apps/plugin-fs';
      import { type FileInfo, readDir } from '@tauri-apps/plugin-fs';
      export type { FileHandle } from '@tauri-apps/plugin-fs';
      export { type FileInfo } from '@tauri-apps/plugin-fs';
      type File = import('@tauri-apps/plugin-fs').FileInfo;
    `)).toEqual({ names: ['readDir'], unsupported: [] });
  });

  it.each([
    ["import * as fs from '@tauri-apps/plugin-fs'", 'non-named import'],
    ["import fs from '@tauri-apps/plugin-fs'", 'non-named import'],
    ["import '@tauri-apps/plugin-fs'", 'non-named import'],
    ["import {} from '@tauri-apps/plugin-fs'", 'non-named import'],
    ["export * from '@tauri-apps/plugin-fs'", 'value re-export'],
    ["export * as fs from '@tauri-apps/plugin-fs'", 'value re-export'],
    ["export { writeFile as write } from '@tauri-apps/plugin-fs'", 'value re-export'],
    ["import fs = require('@tauri-apps/plugin-fs')", 'import equals'],
    ["const fs = await import('@tauri-apps/plugin-fs')", 'dynamic import'],
    ["const fs = await import(\`@tauri-apps/plugin-fs\`)", 'dynamic import'],
    ["const { writeFile } = require('@tauri-apps/plugin-fs')", 'require'],
    ["const fs = module.require('@tauri-apps/plugin-fs')", 'require'],
  ])('rejects opaque runtime access: %s', (source, form) => {
    expect(inspectPluginFsImports('\n' + source)).toEqual({
      names: [],
      unsupported: [{ line: 2, form }],
    });
  });
});
