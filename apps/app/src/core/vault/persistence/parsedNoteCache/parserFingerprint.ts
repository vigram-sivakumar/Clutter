/**
 * Identifies what the parser and analysis would produce, so a cache written by
 * different parsing logic is never trusted (ADR-053). A matching content hash
 * alone is not enough.
 *
 * Bump `PARSER_VERSION` whenever a change in this repository can alter what
 * `FrontmatterParser.parse` returns for some text. History: 1 = initial cache;
 * 2 = `coverCredit` (ADR-054) became an owned frontmatter key, so a note with
 * that line now parses to `frontmatter.coverCredit` instead of an unowned line;
 * 3 = the parser records the physical order of the frontmatter's entries (`frontmatter.entryOrder`, ADR-036), and a
 * quoted key (`"Project: Name": x`) is read as the name it denotes;
 * 4 = `created` / `modified` are no longer parsed into the frontmatter (their keys alone declare Created / Last edited,
 * ADR-058);
 * 5 = parsed tasks carry `dueTime` (commit b104c0aa), so a cache entry written before it lacks the field. The golden-corpus test
 * (`parserGolden.test.ts`) fails if the output changes without a bump;
 * 6 = indented code is standard CommonMark again (`IndentedCode` is no longer removed from the grammar), so a line indented
 * four or more columns after a blank line is code, and the tags, tasks and links inside it are no longer extracted.
 *
 * The dependency versions — the resolved versions of the packages the
 * analyzer's grammar depends on, injected at build time (see vite.config.ts) —
 * detect *version* changes. They do not detect a modified package whose
 * version number did not change; that is managed by lockfile-controlled
 * installs, the golden-corpus test and `PARSER_VERSION`.
 */
// 7 = shared syntax-tree WikiLink extraction and table transport.
// 8 = standalone embed boundary after a GFM table.
// 9 = iconImage becomes an owned frontmatter key.
// 10 = locked becomes an owned note frontmatter key.
// 11 = proprietary double-quote block grammar retired; shared ingest uses standard quotes only.
// 12 = retire custom list syntax; all document consumers use one grammar.
export const PARSER_VERSION = 12;

declare const __PARSE_DEPENDENCY_VERSIONS__: Record<string, string> | undefined;

export function buildParserFingerprint(
  dependencyVersions: Record<
    string,
    string
  > = typeof __PARSE_DEPENDENCY_VERSIONS__ === 'undefined'
    ? {}
    : __PARSE_DEPENDENCY_VERSIONS__,
  version: number = PARSER_VERSION
): string {
  const dependencies = Object.keys(dependencyVersions)
    .sort()
    .map((name) => `${name}@${dependencyVersions[name]}`)
    .join(',');
  return `parser-${version}|${dependencies}`;
}

export const PARSER_FINGERPRINT = buildParserFingerprint();
