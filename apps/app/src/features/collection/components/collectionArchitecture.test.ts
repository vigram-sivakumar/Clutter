import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * Architecture guards for the collection layer, checked against the source
 * itself: the generic presentation components stay domain-free, every
 * collection (notes, folders, assets) reaches them only through a mapper
 * function, each component owns only its own CSS, and there is one
 * activation behavior.
 *
 *   Domain -> mapper (note/ folder/ asset/) -> generic components
 *                                              (grid/ card/ entry/ list/ table/ media/ scale/)
 */
const COMPONENTS = dirname(fileURLToPath(import.meta.url));
const SRC = join(COMPONENTS, '..', '..', '..');
const GENERIC_DIRS = ['grid', 'card', 'entry', 'list', 'table', 'media', 'scale', 'empty'];
const DOMAIN_DIRS = ['note', 'folder', 'asset'];

function filesOf(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return filesOf(path, pattern);
    }
    return pattern.test(name) ? [path] : [];
  });
}

/** Code only: comments are free to *name* things. */
const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const importsOf = (text: string) => [...text.matchAll(/(?:from|import)\s+'([^']+)'/g)].map((m) => m[1]!);
const read = (path: string) => strip(readFileSync(join(SRC, path), 'utf8'));

const sourcesIn = (dirs: string[]) =>
  dirs
    .flatMap((dir) => filesOf(join(COMPONENTS, dir), /\.(ts|tsx)$/))
    .filter((path) => !/\.test\.tsx?$/.test(path))
    .map((path) => ({ rel: relative(COMPONENTS, path), text: strip(readFileSync(path, 'utf8')) }));
const GENERIC = sourcesIn(GENERIC_DIRS);
const DOMAIN = sourcesIn(DOMAIN_DIRS);
const STYLESHEETS = GENERIC_DIRS.flatMap((dir) => filesOf(join(COMPONENTS, dir), /\.css$/)).map((path) => ({
  rel: relative(COMPONENTS, path),
  text: readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
}));
const ALL_SRC = filesOf(SRC, /\.(ts|tsx)$/)
  .filter((path) => !/\.test\.tsx?$/.test(path))
  .map((path) => ({ rel: relative(SRC, path), text: strip(readFileSync(path, 'utf8')) }));

const FORBIDDEN_IN_GENERIC =
  /^@core(\/|$)|^@app(\/|$)|^@features\/(notes|tasks|markdown|pdf)(\/|$)|(^|\/)(note|asset|folder|page|view)(\/|$)/;

describe('the generic collection components are domain-free', () => {
  it('finds the components it is guarding', () => {
    expect(GENERIC.length).toBeGreaterThan(10);
    expect(DOMAIN.length).toBeGreaterThan(8);
    expect(STYLESHEETS.length).toBeGreaterThan(8);
  });

  it('import nothing domain-specific: @core, @app, note/asset/folder/page/view, notes/tasks/markdown/pdf', () => {
    const offenders = GENERIC.flatMap((file) =>
      importsOf(file.text)
        .filter((spec) => FORBIDDEN_IN_GENERIC.test(spec))
        .map((spec) => `${file.rel} -> ${spec}`)
    );

    expect(offenders).toEqual([]);
  });

  it('only reach outside themselves for shared primitives (@shared/icon, @shared/interaction, media display) and React — plus the design-system Button (empty states only) and Checkbox (the selection checkbox, entry/ only)', () => {
    const outside = GENERIC.flatMap((file) =>
      importsOf(file.text)
        .filter((spec) => !spec.startsWith('.') && spec !== 'react')
        .map((spec) => ({ file: file.rel, spec }))
    );

    // The one exception: an empty state's call to action is the design system's own Button, which is
    // as domain-free as the icon primitive — no other generic component takes it.
    // The shared row-navigation context is also domain-free. Admit this exact module,
    // not arbitrary @shared subpaths or feature-specific navigation.
    // Only the generic image renderer consumes the shared display-policy adapter.
    // Provider recognition remains outside the collection layer; the @core prohibition is unchanged.
    // The Checkbox is the same kind of primitive; the entry draws it as the selection checkbox.
    // (`entry/CollectionSelectionCheckbox` is the one place; the card and the entry both use it.)
    const allowed = ({ file, spec }: { file: string; spec: string }) =>
      /^@shared\/(icon|interaction)$/.test(spec) || spec === '@shared/interaction/rowNavigation' ||
      (file === 'media/CollectionImage.tsx' && spec === '@shared/image/useDisplayImage') || (file.startsWith('empty/') && spec === '@components/button/Button') ||
      (/^entry\//.test(file) && spec === '@components/checkbox/Checkbox');

    expect(outside.filter((entry) => !allowed(entry))).toEqual([]);
  });

  it('are never imported back by the page models or the view layer (dependencies point down)', () => {
    const offenders = ALL_SRC.filter(
      (file) =>
        /^features\/collection\/(page|view)\//.test(file.rel) &&
        importsOf(file.text).some((spec) => /collection\/components\/(grid|card|row|list|table|media|scale)\//.test(spec))
    ).map((file) => file.rel);

    expect(offenders).toEqual([]);
  });
});

describe('every collection reaches the generic components through mappers, not components of its own', () => {
  it('note/, folder/ and asset/ define no card, row, list, table, cell or grid component', () => {
    // NotePreviewCard is the one exception: the floating WikiLink hover preview, which is not a collection card.
    // (A `to*Row` / `to*CardProps` file is a mapper function, not a component: component files are PascalCase.)
    const perType = DOMAIN.filter((file) => /(^|\/)(?!to[A-Z])[A-Z]\w*(Card|Row|List|Table|Cell|Grid)\.tsx$/.test(file.rel))
      .map((file) => file.rel)
      .filter((rel) => rel !== 'note/preview/NotePreviewCard.tsx');

    expect(perType).toEqual([]);
  });

  it('the domain folders do not import each other', () => {
    const offenders = DOMAIN.flatMap((file) => {
      const own = file.rel.split('/')[0]!;
      return importsOf(file.text)
        .filter((spec) => DOMAIN_DIRS.some((dir) => dir !== own && new RegExp(`(^|/)${dir}/`).test(spec)))
        .map((spec) => `${file.rel} -> ${spec}`);
    });

    expect(offenders).toEqual([]);
  });

  it('the notes, assets and archive bodies render their lists, tables and cards with the same generic components', () => {
    const uses = (path: string, spec: string) => importsOf(read(path)).includes(spec);
    const generic = (name: string) => `@features/collection/components/${name}`;

    for (const body of ['app/layouts/page/body/CollectionBody.tsx', 'app/layouts/page/body/AssetsCollectionBody.tsx']) {
      expect(uses(body, generic('list/CollectionDataList')), body).toBe(true);
      expect(uses(body, generic('table/CollectionDataTable')), body).toBe(true);
      expect(uses(body, generic('grid/CollectionGrid')), body).toBe(true);
      expect(uses(body, generic('card/CollectionCard')), body).toBe(true);
    }

    // The Archive is one unified list/table of folders, notes and files through the same generic List and Table —
    // every kind enters through its own domain mapper; there is no Archive/Folder/Asset list component.
    const archive = read('app/layouts/page/body/ArchiveCollectionBody.tsx');
    expect(uses('app/layouts/page/body/ArchiveCollectionBody.tsx', generic('list/CollectionDataList'))).toBe(true);
    expect(uses('app/layouts/page/body/ArchiveCollectionBody.tsx', generic('table/CollectionDataTable'))).toBe(true);
    for (const mapper of ['toFolderListItem', 'toNoteListItem', 'toAssetListItem', 'toFolderTableRow', 'toNoteTableRow', 'toAssetTableRow']) {
      expect(archive, mapper).toContain(mapper);
    }
    // No card grid in the Archive (it has no Card layout).
    expect(importsOf(archive).filter((spec) => /collection\/components\/(grid|card)\//.test(spec))).toEqual([]);
  });

  it('the Assets body defines no Add, Settings, view-mode or header controls of its own', () => {
    const body = read('app/layouts/page/body/AssetsCollectionBody.tsx');

    for (const forbidden of [
      'CollectionViewMenu',
      'CollectionHeaderActions',
      'Button',
      'aria-label="New"',
      'plugin-dialog',
      'titleActions',
    ]) {
      expect(body).not.toContain(forbidden);
    }
    // Upload is a contextual label for the existing shared affordances, not a
    // second header control or file-picker implementation.
    expect(body).toContain("import { createNewItem } from './collectionCreate'");
    expect(body).toContain("createNewItem(onCreate, emptyCreateLabel ?? 'Upload')");
    expect(body).not.toContain('CreateCard');
    expect(body).not.toMatch(/<Upload\b|\bonUpload\b|\buploadAssets\b/);
  });

  it('no Asset-specific component re-implements Add / Settings / View mode / the collection header', () => {
    const assetFiles = ALL_SRC.filter(
      (file) =>
        file.rel.startsWith('features/collection/components/asset/') ||
        file.rel === 'app/layouts/page/body/AssetsCollectionBody.tsx'
    );
    expect(assetFiles.length).toBeGreaterThan(0);

    for (const file of assetFiles) {
      expect(file.text, file.rel).not.toMatch(/CollectionViewMenu|CollectionHeaderActions|aria-label="(New|Add)|titleActions|Settings/);
    }
  });

  it('Create is one generic capability: the bodies take `onCreate` and never a note- or asset-named creation prop', () => {
    for (const body of ['app/layouts/page/body/CollectionBody.tsx', 'app/layouts/page/body/AssetsCollectionBody.tsx']) {
      const text = read(body);

      expect(text, body).toMatch(/\bonCreate\b/);
      for (const forbidden of ['onCreateNote', 'onUpload', 'onCreateAsset', 'inbox']) {
        expect(text, `${body}: ${forbidden}`).not.toContain(forbidden);
      }
    }
  });

  it('the generic creation affordance receives its label, and no generic component names a domain', () => {
    const creation = read('app/layouts/page/body/collectionCreate.tsx');
    expect(creation).toContain('label: string');
    expect(creation).toContain('{ label, onClick: onCreate }');
    expect(creation).not.toContain('CreateCard');
    expect(creation).not.toMatch(/CREATE_LABEL|New note|New template|Upload|onCreateNote|onUpload|onCreateAsset/);

    for (const file of GENERIC) {
      expect(file.text, file.rel).not.toMatch(/onCreateNote|onUpload|inbox|New note|Upload/i);
    }
  });

  it('PageHost gives the header Add and the body Create the SAME onCreate handler, in every branch that can create', () => {
    const pageHost = read('app/layouts/page/PageHost.tsx');
    const headers = pageHost.match(/onAdd: onCreate,/g) ?? [];
    // The notes bodies take it as a prop; the Assets page (top level and a folder inside Assets/) hands it to renderAssetsBody.
    const noteBodies = pageHost.match(/onCreate=\{onCreate\}/g) ?? [];
    const assetBodies = pageHost.match(/renderAssetsBody\(\{[^}]*\bonCreate,\s*\}\)/g) ?? [];

    // folder + Workspace/Favorites/Tag + Assets
    expect(headers).toHaveLength(3);
    expect(noteBodies).toHaveLength(2);
    expect(assetBodies).toHaveLength(2);
    // Match the obsolete collection creation callback identifiers exactly.
    // Resource identity upload is a separate capability (onUploadIcon).
    expect(pageHost).not.toMatch(/\b(?:onCreateNote|onUpload)\b|actions\.(?:createNote|upload)\b/);
  });

  it('CollectionViewMenu has exactly one consumer outside tests — the shared CollectionHeaderActions', () => {
    const consumers = ALL_SRC.filter(
      (file) => file.rel !== 'app/layouts/page/body/CollectionViewMenu.tsx' && /CollectionViewMenu/.test(file.text)
    )
      .filter((file) => importsOf(file.text).some((spec) => spec.endsWith('CollectionViewMenu')))
      .map((file) => file.rel);

    expect(consumers).toEqual(['app/layouts/page/body/CollectionHeaderActions.tsx']);
  });

  it('PageHost gives notes, assets AND tasks their header controls through the one renderCollectionHeaderActions', () => {
    const pageHost = read('app/layouts/page/PageHost.tsx');
    const uses = pageHost.match(/renderCollectionHeaderActions\(/g) ?? [];

    // folder + Workspace/Favorites/Tag + Assets + All tasks (the definition is `renderCollectionHeaderActions = (`)
    expect(uses).toHaveLength(4);
    expect(pageHost).toMatch(/renderCollectionHeaderActions\(\{\s*onAdd: \(\) => setIsNewTaskOpen\(true\),\s*addLabel: 'New task'/);
    expect(pageHost).toMatch(/renderCollectionHeaderActions\(\{\s*onAdd: onCreate,\s*onAddFolder: onCreateFolder,\s*menuLabels: ASSET_MENU_LABELS,\s*addLabel: 'Upload'/);
    expect(pageHost).not.toMatch(/<CollectionViewMenu/);
    expect(pageHost).not.toMatch(/aria-label="New"/);
  });
});

describe('the collection components share one activation behavior', () => {
  it('the Enter/Space → click dispatch and the nested-control guard live only in @shared/interaction', () => {
    const copies = ALL_SRC.filter((file) => /currentTarget\.click\(\)|button, a, input, select/.test(file.text))
      .map((file) => file.rel)
      .filter((rel) => !rel.startsWith('shared/interaction/'));

    expect(copies).toEqual([]);
  });

  it('every component that takes an onClick builds its interaction with buildActivationProps', () => {
    for (const rel of ['card/CollectionCard.tsx', 'entry/CollectionEntry.tsx', 'table/CollectionTableRow.tsx']) {
      const file = GENERIC.find((candidate) => candidate.rel === rel)!;
      expect(importsOf(file.text), rel).toContain('@shared/interaction');
      expect(file.text, rel).toContain('buildActivationProps');
    }
  });
});

describe('the generic collection components own only their own CSS', () => {
  // Each stylesheet's root class; every class in it must be that root or its __element / --modifier.
  const OWN: Record<string, string> = {
    'grid/CollectionGrid.css': 'collection-grid',
    'card/CollectionCard.css': 'collection-card',
    'card/CardTitleSection.css': 'card-title-section',
    'entry/CollectionEntry.css': 'collection-entry',
    'entry/CollectionEntryProperties.css': 'collection-entry-properties',
    'list/CollectionDataList.css': 'collection-list',
    'table/CollectionTable.css': 'collection-table',
    'table/CollectionTableRow.css': 'collection-table-row',
    'table/cells/CollectionTableCell.css': 'collection-table-cell',
    'media/CollectionMedia.css': 'collection-media',
    'media/CollectionImage.css': 'collection-image',
    'scale/ScaledCanvas.css': 'scaled-canvas',
    'empty/CollectionEmptyState.css': 'collection-empty-state',
  };

  it('has a declared owner for every stylesheet', () => {
    expect(STYLESHEETS.map((sheet) => sheet.rel).sort()).toEqual(Object.keys(OWN).sort());
  });

  it('every class in a stylesheet belongs to that component — no descendant selector reaches into another', () => {
    const offenders: string[] = [];
    for (const sheet of STYLESHEETS) {
      const own = new RegExp(`^${OWN[sheet.rel]!}(__[a-z-]+)?(--[a-z-]+)?$`);
      // Only selector text (before `{`), not declaration values.
      const selectors = [...sheet.text.matchAll(/([^{}]+)\{/g)].map((match) => match[1]!);
      for (const selector of selectors) {
        // The existing global keyboard-modality qualifier is not a
        // collection component target. Only this exact shared ancestor
        // context is exempt; all targeted classes still require an owner.
        const ownedSelector = selector.replaceAll(":where(html[data-overlay-input='keyboard'] .overlay)", '');
        for (const [, name] of ownedSelector.matchAll(/\.([A-Za-z_][\w-]*)/g)) {
          if (!own.test(name!)) {
            offenders.push(`${sheet.rel}: .${name}`);
          }
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it('use margin only where it is declared and explained (CLAUDE.md bans it on CM6-managed line and block elements; none of these is one)', () => {
    // The hover actions pill overhangs its row by 4px instead of making the row taller, which needs a negative block
    // margin; the cell layout positions it absolutely and resets it. Nothing else in a collection component uses margin.
    const ALLOWED_MARGIN_SELECTORS = new Set(['.collection-entry__actions', '.collection-entry--layout-cell .collection-entry__actions']);
    const offenders: string[] = [];

    for (const sheet of STYLESHEETS) {
      for (const [, selector, body] of sheet.text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (/(^|[\s;])margin(-[a-z]+)?\s*:/.test(body!) && !ALLOWED_MARGIN_SELECTORS.has(selector!.trim())) {
          offenders.push(`${sheet.rel}: ${selector!.trim()}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
