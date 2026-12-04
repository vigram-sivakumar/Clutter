#!/usr/bin/env python3
"""Refresh/check the common notice block from the canonical packaged text."""
from pathlib import Path
import argparse
import html
import re

root = Path(__file__).resolve().parents[2]
page = root / "docs/public-site/third-party-licenses/index.html"
source = root / "apps/app/src-tauri/THIRD-PARTY-NOTICES.txt"
start = "<!-- BEGIN GENERATED COMMON NOTICES -->"
end = "<!-- END GENERATED COMMON NOTICES -->"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true")
args = parser.parse_args()
# Preserve upstream notice line endings and all original text in the HTML source.
original = page.read_bytes().decode("utf-8")
notices = source.read_bytes().decode("utf-8")
block = start + '\n<pre class="notice">' + html.escape(notices, quote=False) + "</pre>\n" + end
updated, count = re.subn(re.escape(start) + r".*?" + re.escape(end), lambda _: block, original, flags=re.S)
if count != 1:
    raise SystemExit("Expected exactly one generated notice block")
if args.check:
    if updated != original:
        raise SystemExit("Public notices differ from canonical source")
    print("Public common notices match canonical source")
else:
    page.write_bytes(updated.encode("utf-8"))
