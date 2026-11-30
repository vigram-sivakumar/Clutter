// Compare the locked upstream parser and patched parser without modifying installed files.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { Module } from 'node:module';

const require = createRequire(new URL('../apps/app/package.json', import.meta.url));
const path = require.resolve('@lezer/markdown');
const source = readFileSync(path, 'utf8');
const patched = 'if (!this.fragment || this.fragment.from > (pos ? pos - 1 : 0) || (this.fragment.openStart && this.fragment.from === lineStart))';
const original = 'if (!this.fragment || this.fragment.from > (pos ? pos - 1 : 0))';
if (source.split(patched).length !== 2) throw new Error('Expected patched CJS entry point');
const upstream = new Module(path);
upstream.filename = path;
upstream.paths = Module._nodeModulePaths(dirname(path));
upstream._compile(source.replace(patched, original), path);
const current = require('@lezer/markdown');
const { TreeFragment } = require('@lezer/common');
const baseline = upstream.exports.parser.configure(upstream.exports.GFM);
const candidate = current.parser.configure(current.GFM);

const tail = Array.from({ length: 1200 }, (_, i) => '# Heading ' + i + '\n\nParagraph ' + i + '\n\n').join('');
const fixtures = [
  { name: 'ordinary text insertion', before: tail, at: tail.indexOf('Paragraph 600') + 9, remove: '', insert: 'updated ' },
  { name: 'structural outdent', before: '    First line\nSecond line\n\n' + tail, at: 0, remove: '    ', insert: '' },
  { name: 'middle structural outdent', before: tail.slice(0, tail.indexOf('# Heading 600')) + '    First line\nSecond line\n\n' + tail.slice(tail.indexOf('# Heading 600')), at: tail.indexOf('# Heading 600'), remove: '    ', insert: '' },
];
function prepare(parser, f) {
  if (f.before.slice(f.at, f.at + f.remove.length) !== f.remove) throw new Error('Bad fixture');
  const next = f.before.slice(0, f.at) + f.insert + f.before.slice(f.at + f.remove.length);
  const old = parser.parse(f.before);
  const fragments = TreeFragment.applyChanges(TreeFragment.addTree(old), [{fromA:f.at,toA:f.at+f.remove.length,fromB:f.at,toB:f.at+f.insert.length}]);
  return { run: () => parser.parse(next, fragments), fresh: () => parser.parse(next) };
}
function shape(tree) {
  const nodes = [];
  tree.iterate({enter(n) { nodes.push([n.name,n.from,n.to]); }});
  return JSON.stringify(nodes);
}
const median = xs => [...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)];
for (const f of fixtures) {
  const a = prepare(baseline,f), b = prepare(candidate,f);
  const oracle = shape(b.fresh());
  const upstreamCorrect = shape(a.run()) === oracle;
  if (shape(b.run()) !== oracle) throw new Error('Candidate incorrect: '+f.name);
  for(let i=0;i<20;i++){a.run();b.run();}
  const times = {upstream:[],patched:[],fresh:[]};
  for(let i=0;i<61;i++){
    const runs = i%2 ? [['patched',b.run],['upstream',a.run]] : [['upstream',a.run],['patched',b.run]];
    for(const [key,run] of [...runs,['fresh',b.fresh]]){
      const start=performance.now();run();times[key].push(performance.now()-start);
    }
  }
  console.log(JSON.stringify({fixture:f.name,documentLength:f.before.length,upstreamCorrect,patchedCorrect:true,medianMs:Object.fromEntries(Object.entries(times).map(([k,v])=>[k,Number(median(v).toFixed(3))]))}));
}
