#!/usr/bin/env python3
"""Synchronize static legal pages and app-owned assets."""
import argparse
import html
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[2]
site = root / "docs/public-site"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true")
args = parser.parse_args()

def read(path):
    return (root / path).read_bytes().decode("utf-8")

def sync(path, text):
    target = site / path
    data = text.encode("utf-8")
    if args.check:
        if not target.is_file() or target.read_bytes() != data:
            raise SystemExit(f"Out of date: {target.relative_to(root)}")
    else:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

def block(path, start, end, replacement):
    source = (site / path).read_bytes().decode("utf-8")
    result, count = re.subn(re.escape(start) + r".*?" + re.escape(end),
                            lambda _: replacement, source, flags=re.S)
    if count != 1:
        raise SystemExit(f"Expected one generated block: {path}")
    sync(path, result)

copies = {
    "assets/tokens.css": "apps/app/src/design-system/tokens.css",
    "assets/logo-light.svg": "apps/app/src-tauri/icons/Clutter.icon/Assets/Dark fill.svg",
    "assets/logo-dark.svg": "apps/app/src-tauri/icons/Clutter.icon/Assets/White fill.svg",
    "assets/page-title.css": "apps/app/src/app/layouts/page/header/Page.Title.css",
    "assets/page-description.css": "apps/app/src/app/layouts/page/header/Page.Description.css",
    "assets/page-title-section.css": "apps/app/src/app/layouts/page/header/Page.TitleSection.css",
    "assets/page-divider.css": "apps/app/src/app/layouts/page/PageDivider.css",
    "assets/page-body.css": "apps/app/src/app/layouts/page/body/Page.Body.css",
    "third-party-licenses/THIRD-PARTY-NOTICES.txt": "apps/app/src-tauri/THIRD-PARTY-NOTICES.txt"
}
for target, source in copies.items():
    sync(target, read(source))
theme = read("apps/app/src/design-system/theme.css")
def theme_rule(mode):
    selector = f"[data-theme='{mode}']"
    offset = theme.index(selector + " {")
    return theme[offset:theme.index("}", offset) + 1].replace(selector, ":root", 1)
sync("assets/theme.css", "/* Generated from the app theme; follows system appearance. */\n"
     + theme_rule("light") + "\n@media (prefers-color-scheme: dark) {\n" + theme_rule("dark") + "\n}\n")
start = "<!-- BEGIN GENERATED COMPONENTS -->"
end = "<!-- END GENERATED COMPONENTS -->"
components = json.loads(read("docs/third-party-dependency-inventory.json"))["components"]
groups = [("Rust", "Rust dependencies"), ("npm", "JavaScript dependencies"), ("Font", "Fonts")]
rows = [start]
for kind, label in groups:
    entries = [c for c in components if c["ecosystem"] == kind]
    rows += [f'<details class="component-group"><summary>{label} <span class="count">{len(entries)}</span></summary>', '<ul class="components">']
    for c in entries:
        if not c["source"].startswith("https://"):
            raise SystemExit("Unexpected non-HTTPS component source")
        name, version, license_text, source = (html.escape(c[k]) for k in ("name", "version", "license", "source"))
        rows.append(f'<li><div><strong>{name}</strong> <span class="version">{version}</span><span class="license">{license_text}</span></div><a href="{source}">Source</a></li>')
    rows += ["</ul>", "</details>"]
if any(c["ecosystem"] not in dict(groups) for c in components):
    raise SystemExit("Unhandled component ecosystem")
rows.append(end)
block("third-party-licenses/index.html", start, end, "\n".join(rows))
start = "<!-- BEGIN GENERATED SOFTWARE LICENSE -->"
end = "<!-- END GENERATED SOFTWARE LICENSE -->"
# The source wraps prose at a fixed character width for text-file readability.
# Preserve paragraphs and legal wording, but let the browser wrap each paragraph.
license_links = {
    "docs/third-party-dependency-licenses.md": "https://github.com/vigram-sivakumar/Clutter/blob/main/docs/third-party-dependency-licenses.md",
    "support.clutter@gmail.com": "mailto:support.clutter@gmail.com",
}
paragraphs = re.split(r"\r?\n[ \t]*\r?\n", read("LICENSE").strip())
rendered = []
for paragraph in paragraphs:
    text = html.escape(" ".join(paragraph.split()), quote=False)
    for label, href in license_links.items():
        text = text.replace(label, f'<a href="{href}">{label}</a>')
    rendered.append(f"<p>{text}</p>")
block("software-license/index.html", start, end,
      start + "\n" + "\n".join(rendered) + "\n" + end)
print("Public legal assets match app sources" if args.check else "Public legal assets synchronized")
