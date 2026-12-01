# Documentation migration acceptance

This is the acceptance procedure for the isolated documentation restructuring candidate, not a new architecture rule or an acceptance result. Follow [implementation workflow §7](implementation-workflow.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents). The relocated binding records and approved amendments govern; source crosswalks are not independent normative replacements. No runtime or release changes are authorised by this procedure.

## 1. Exact revision and local evidence

From a clean checkout of the candidate branch, execute the following from the repository root. Record the actual candidate SHA, not merely the branch name. The existing migration-register audit inventories every tracked blob's retired-path mentions, including comments, historical records and code examples. Do not edit or run builds inside the original source archive. The whitespace gate covers every changed path except the immutable snapshots under docs/archive/legacy/. Those snapshots are subject to the stronger exact Git-blob identity and inventory check in step 2. Historical Markdown hard breaks must not be stripped to satisfy a whitespace heuristic.

```bash
set -euo pipefail
git status --short
test -z "$(git status --porcelain --untracked-files=no)"
git rev-parse HEAD
git diff --check 3768345ac2af63ced653088d256f192f3f714501 HEAD -- . ':(exclude,glob)docs/archive/legacy/**'
git show HEAD:docs/engineering/documentation-migration.md |
  awk '/^```bash$/{a=1;next} a && /^```$/{exit} a{print}' |
  bash
head -n 1 /tmp/clutter-doc-reference-audit.jsonl
tail -n 1 /tmp/clutter-doc-reference-audit.jsonl
```

Review every matching line from the raw audit. Classify as live authority, historical evidence, literal example, executable consumer, or protected external consumer. In particular, archive snapshot-internal references retain original spelling; their original immutable source is available from the archive catalogue. Do not rewrite those snapshots or change test identities to obtain an artificially clean report.

## 2. Archive identity and literal Markdown link candidates

The following read-only audit complements the raw tracked-tree scan. It verifies each archive identity and the three compatibility paths. It also enumerates suspect literal relative Markdown destinations, fragments and source line ranges in tracked Markdown files, including ADRs and root instruction files. Fenced blocks and simple inline-code spans are excluded from link interpretation, not from the separate raw-reference audit. Historical snapshots are reported separately, not treated as live authority. This is a conservative candidate collector, not a complete CommonMark/GitHub parser or proof of no broken links. Reference definitions are checked independently of whether used; multiline syntax, dynamic paths, embedded HTML hrefs, complex code spans, rendered heading edge cases and external consumers need review.

```bash
python3 - <<'PY' > /tmp/clutter-doc-link-audit.jsonl
import json, pathlib, posixpath, re, subprocess, unicodedata
from urllib.parse import unquote, urlsplit

def git(*args):
    return subprocess.check_output(["git", *args])

def emit(kind, **fields):
    print(json.dumps({"kind": kind, **fields}, ensure_ascii=True))

if git("status", "--porcelain", "--untracked-files=no"):
    raise SystemExit("tracked checkout is dirty")
head = git("rev-parse", "HEAD").decode().strip()
blobs = {}
for entry in git("ls-tree", "-rz", head).split(b"\0"):
    if not entry:
        continue
    metadata, path = entry.split(b"\t", 1)
    mode, kind, sha = metadata.decode().split()
    if kind == "blob":
        blobs[path.decode("utf-8", "surrogateescape")] = sha

def read(path):
    return git("cat-file", "blob", blobs[path]).decode("utf-8")

emit("header", head=head, tracked_blobs=len(blobs))
manifest = read("docs/engineering/documentation-migration.md")
rows = re.findall(r"^\| `(docs/[^|]+?)` \| `([0-9a-f]{40})` \| archive-after-gate \| `(docs/archive/legacy/[^|]+?)` \|$", manifest, re.M)
assert len(rows) == len({row[0] for row in rows}) == len({row[2] for row in rows}) == 67, "archive inventory cardinality"
pointers = {"docs/building-and-distribution.md", "docs/privacy-release.md", "docs/sparkle-updater-and-beta-distribution-odr.md"}
archive_errors = 0
expected_archives = {row[2] for row in rows}
actual_archives = {path for path in blobs if path.startswith("docs/archive/legacy/")}
for path in sorted(actual_archives - expected_archives):
    archive_errors += 1
    emit("archive_error", archive=path, reason="unexpected archive blob")
for old, expected, archive in rows:
    if blobs.get(archive) != expected or (old in blobs) != (old in pointers):
        archive_errors += 1
        emit("archive_error", original=old, archive=archive, expected=expected, actual=blobs.get(archive), original_exists=old in blobs)

def outside_fences(content):
    fence = None
    for number, line in enumerate(content.splitlines(), 1):
        match = re.match(r"^ {0,3}(`{3,}|~{3,})(.*)$", line)
        if fence:
            if match and match[1][0] == fence[0] and len(match[1]) >= len(fence) and not match[2].strip():
                fence = None
            continue
        if match:
            fence = match[1]
            continue
        yield number, line

def slug(title):
    title = re.sub(r"<[^>]+>", "", title).lower()
    return "".join(c for c in title if c in " -_" or unicodedata.category(c)[0] in "LMN").replace(" ", "-")

md = {}
for path in sorted(blobs):
    if path.lower().endswith((".md", ".markdown")):
        try:
            md[path] = read(path)
        except UnicodeError:
            emit("markdown_decode_error", path=path)
anchors = {}
for path, content in md.items():
    found = set()
    for _, line in outside_fences(content):
        found.update(re.findall(r'''(?:id|name)=["']([^"']+)["']''', line))
        match = re.match(r"^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$", line)
        if match:
            base = slug(match[1])
            name = base
            suffix = 1
            while name in found:
                name = f"{base}-{suffix}"
                suffix += 1
            found.add(name)
    anchors[path] = found

inline = re.compile(r"\]\(\s*(?:<([^>]+)>|([^\s)]+))")
definition = re.compile(r"^ {0,3}\[[^\]]+\]:\s*(?:<([^>]+)>|(\S+))")
line_counts = {}
def inspect(path, number, raw):
    if not raw or raw.startswith(("//", "mailto:")):
        return
    try:
        url = urlsplit(raw)
    except ValueError:
        emit("unparsed_url", path=path, line=number, target=raw)
        return
    if url.scheme or url.netloc:
        return
    dest = unquote(url.path)
    fragment = unquote(url.fragment)
    if dest.startswith("/"):
        emit("root_relative_review", path=path, line=number, target=raw)
        return
    target = posixpath.normpath(posixpath.join(posixpath.dirname(path), dest)) if dest else path
    scope = "historical_snapshot" if path.startswith("docs/archive/legacy/") else "review"
    issue = None
    if target not in blobs:
        if not any(p.startswith(target.rstrip("/") + "/") for p in blobs):
            issue = "missing_path"
    elif fragment:
        line_match = re.fullmatch(r"L(\d+)(?:-L(\d+))?", fragment)
        if line_match:
            if target not in line_counts:
                try:
                    line_counts[target] = len(read(target).splitlines())
                except UnicodeError:
                    line_counts[target] = 0
            first = int(line_match[1])
            last = int(line_match[2] or first)
            if not 1 <= first <= last <= line_counts[target]:
                issue = "line_range"
        elif target in anchors and fragment not in anchors[target]:
            issue = "heading_candidate"
        elif target not in anchors:
            issue = "non_markdown_fragment"
    if issue:
        emit("link_candidate", scope=scope, issue=issue, path=path, line=number, target=raw)

checked = 0
for path, content in md.items():
    for number, line in outside_fences(content):
        line = re.sub(r"`[^`]*`", "", line)
        for pattern in (inline, definition):
            for match in pattern.finditer(line):
                checked += 1
                inspect(path, number, match[1] or match[2])
emit("summary", head=head, archives=len(rows), archive_errors=archive_errors, markdown_files=len(md), literal_destinations=checked)
if archive_errors:
    raise SystemExit("archive integrity check failed")
PY
head -n 1 /tmp/clutter-doc-link-audit.jsonl
tail -n 1 /tmp/clutter-doc-link-audit.jsonl
```

The audit output contains exact locations for review; zero automatic archive errors does not establish that every link candidate is harmless. Check actual source line meaning, not just line bounds. Retain the two JSONL reports and reconcile every genuine live-reference issue before promotion.

## 3. Remaining decision disposition

| Contract | Current disposition before promotion |
| --- | --- |
| Frozen architecture, durability, editor decisions, list, table and DOM records | Relocated in full, with their original approval status and applicable later amendments. Do not replace them with unverified summaries. |
| Topical architecture/product/editor crosswalks | Review evidence. An authority switch requires verified clause, consumer and test reconciliation; do not infer approval from moving the files. |
| Search ADR-061 | Recovered owner decisions support short-query policy, word-edit thresholds and template/asset expansion. Exact tag-order and folder-scope approval provenance remains unresolved. Record both original decision and observed behavior; this does not block structural relocation or authorize changing runtime or silently amending ADR-061. |
| Standalone folder creation | Accepted Phase 2 ledger and recovered owner context support open collection after creation; contextual Move picker does not navigate. Preserve existing behavior unless a later explicit decision supersedes it. |
| Distribution and historical investigations | Preserve accepted guarantees, pending checklist states, archive identity and actual evidence; no publication authorised. |

## 4. Required promotion verification

The final candidate's non-documentation blobs differ from main because of source-comment relocation. The exact 124-source-path diff was reviewed; that is not identical runtime tree proof. Do not reuse the previous regression as an exact-candidate pass. The owner has now supplied a passing full-suite result at the tested revision; see the evidence below. The following is the historical verification command sequence and remains applicable if a new runtime candidate needs verification. Do not repeat unrelated runtime tests for a follow-up documentation-only commit whose non-documentation tree is unchanged.

```bash
set -euo pipefail
test -z "$(git status --porcelain --untracked-files=no)"
git rev-parse HEAD
npm ci
npm run build --workspace=apps/app
node apps/app/scripts/audit-architecture.mjs --check-core-ui --check-native-owners --check-cycles --check-source-owners > /tmp/clutter-architecture-audit.jsonl
node --test apps/app/scripts/audit-architecture-policy.test.mjs apps/app/scripts/audit-architecture-resolution.test.mjs
npm run test:run
git rev-parse HEAD
git status --short
```

Record each result, full suite count and duration, diagnostics and exact SHA; do not suppress failures. Review applicable native verification under §7; no new executable/native behavior is intended, but the promotion gate remains mandatory. No change in packaged artifact, signing, distribution or publication is authorised. After all required evidence and owner approval, merge only the exact accepted candidate by fast-forward. If main advances, re-evaluate scope and verification before promotion.

## Documentation candidate regression evidence

Owner-supplied terminal output reports Vitest **18,413/18,413 passed across 976/976 files, 229.40 s**, starting 18:28:55 on 1 December 2026, and ends at 166c67ac6a2c973042db57855a1e93740aba3568 with no displayed dirty paths. Two expected warning messages arise from the workspace-state atomic tests exercising preservation of malformed settings; both tests passed. The supplied excerpt begins partway through Vitest and does not independently show the preceding install, production build, architecture audit, policy tests or repeat reference-collector summaries. Do not relabel those omitted outputs as independently observed. The prior local documentation collectors at 04f634c4 passed, with all 67 archive identities intact; the sole live-link candidate was classified as a false positive, and the raw report was reconciled in the tested candidate.

Scope clarification following owner discussion: the documentation restructuring is not a Search redesign or a new product-approval exercise. Preserve the accepted original ADR, current observed implementation, and unresolved historical discrepancy together. Exact approval provenance for Search tag precedence and folder inclusion remains an open decision-record reconciliation, not a requirement to change runtime or a blocker to the structural relocation. No implicit amendment of ADR-061 or promotion of unverified topical summaries. Preserve all existing mandatory rules. Documentation-only follow-up commits may reuse the actual regression evidence only after checking that the tested non-documentation tree is unchanged; do not rerun unrelated runtime tests merely to record the result. Main integration requires separate owner approval, and no release is authorised.

## Final structural documentation acceptance

Owner directed continuation to main integration following the documented regression result and scope clarification. Reviewed candidate 7de663ca27cf8edcef03fb1888cb767f474b5294 against pinned main 3768345ac2af63ced653088d256f192f3f714501 and tested revision 166c67ac6a2c973042db57855a1e93740aba3568. Complete, non-truncated Git tree comparison: 2,918 tracked blobs, 67/67 exact original archive identities checked against both baseline and manifest, no extra archived blobs, exactly the three approved compatibility paths. All 2,689 non-documentation blob identities and modes match the tested revision. The final baseline comparison accounts for all 125 changed application paths, with complete patches containing 219 removed/added line pairs: 218 documentation comment substitutions and one Markdown citation substitution. Normalising the old and new documentation path spellings leaves no other line differences. Four root governance entrypoints and the app testing guide account for the remaining changed non-docs paths. No executable source or assertion change identified. The 15 changed paths since the local reference collectors were reconciled; the eight newly added literal relative link occurrences resolve to tracked destinations. Archive links intentionally retain original context.

Full suite evidence remains 18,413/18,413 tests, 976/976 files, 229.40 s at the exact tested revision. The prescribed combined command has fail-fast shell semantics and the submitted terminal excerpt reaches its final revision/status output after Vitest; preceding build/architecture outcomes are inferred from successful continuation of that command, not independently displayed in the excerpt. No new native behavior was changed or independently re-tested. The final acceptance record and navigation changes are documentation-only; no test rerun is warranted if the complete non-documentation tree remains identical. Structural relocation and agent discovery are accepted without claiming that every historical discrepancy is settled, that every topical draft is now independently normative, or that a release is approved. Fast-forward main only if the pinned base remains unchanged; no force push and no release.
