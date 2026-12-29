import { build } from 'esbuild';
import {
  mkdirSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
  existsSync,
  appendFileSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
const dir = 'dist/rock-paper-reader';
mkdirSync(dir, { recursive: true });
const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  external: ['obsidian'],
  platform: 'browser',
  format: 'cjs',
  target: 'safari16',
  outfile: dir + '/main.js',
  minify: true,
  metafile: true,
  legalComments: 'inline',
  footer: { js: 'module.exports=module.exports.default;' },
});
for (const name of ['styles.css', 'manifest.json', 'LICENSE'])
  copyFileSync(name, dir + '/' + name);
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
writeFileSync(dir + '/NOTICE.txt', notice);
// People installing the three standalone assets also need the notice.
appendFileSync(
  dir + '/main.js',
  '\n/*!\n' +
    (readFileSync('LICENSE', 'utf8') + '\n' + notice).replaceAll('*/', '* /') +
    '\n*/\n',
);

// Write a new archive from a fixed list. Neither stale ZIP entries nor
// additional files in the local plugin directory belong in a release.
const files = [
  'main.js',
  'styles.css',
  'manifest.json',
  'LICENSE',
  'NOTICE.txt',
];
const zip = execFileSync(
  'zip',
  ['-Xq', '-', ...files.map((f) => 'rock-paper-reader/' + f)],
  { cwd: 'dist' },
);
writeFileSync('dist/rock-paper-reader.zip', zip);
