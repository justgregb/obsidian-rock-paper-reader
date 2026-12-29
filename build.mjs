import { build } from 'esbuild';
import { existsSync, readFileSync, appendFileSync } from 'node:fs';
const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  external: ['obsidian'],
  platform: 'browser',
  format: 'cjs',
  target: 'safari16',
  outfile: 'main.js',
  minify: true,
  metafile: true,
  legalComments: 'inline',
  footer: { js: 'module.exports=module.exports.default;' },
});
const deps = new Set(
  Object.keys(result.metafile.inputs)
    .filter((k) => k.startsWith('node_modules/'))
    .map((k) => k.split('/').slice(0, 2).join('/')),
);
const licenses = [];
for (const pkg of deps)
  for (const file of [
    'LICENSE',
    'LICENSE.md',
    'LICENSE.txt',
    'LICENSE-MIT.txt',
  ])
    if (existsSync(pkg + '/' + file)) {
      licenses.push(pkg + '\n' + readFileSync(pkg + '/' + file, 'utf8'));
      break;
    }
if (!licenses.length) throw Error('Missing dependency notices');
const notice = licenses.join('\n\n');
// Ship the plugin and dependency licenses inside the installed bundle.
appendFileSync(
  'main.js',
  '\n/*!\n' +
    (readFileSync('LICENSE', 'utf8') + '\n' + notice).replaceAll('*/', '* /') +
    '\n*/\n',
);
