// Named exports of a story file are stories, so the parser lives beside the stories instead.
/** Declarations (name + the single-line comment heading above them) at the top level of each rule. */
export function declaredTokens(css) {
  const sections = [];
  const seen = new Set();
  let section = 'Tokens';
  let depth = 0;
  let inBlockComment = false;
  for (const line of css.split('\n')) {
    if (inBlockComment) {
      if (line.includes('*/')) inBlockComment = false;
      continue;
    }
    const heading = line.match(/^\s*\/\*\s*(.*?)\s*\*\/\s*$/);
    if (heading) {
      section = heading[1].replace(/[─\s]+$/g, '').replace(/^[─\s]+/, '').replace(/\.$/, '') || section;
      continue;
    }
    if (/^\s*\/\*/.test(line) && !line.includes('*/')) {
      inBlockComment = true;
      continue;
    }
    const name = depth === 1 && line.match(/^\s*(--[\w-]+)\s*:/);
    if (name && !seen.has(name[1])) {
      seen.add(name[1]);
      let group = sections.find((entry) => entry.title === section);
      if (!group) sections.push((group = { title: section, names: [] }));
      group.names.push(name[1]);
    }
    depth += (line.match(/{/g) ?? []).length - (line.match(/}/g) ?? []).length;
  }
  return sections;
}
