# Development and verification

Use Node.js 22 or later and npm. Run from the repository root.

```sh
npm ci
npx playwright install webkit
npm run check
```

On Linux, use `npx playwright install --with-deps webkit` if system libraries are missing. To use an existing WebKit installation, set `WEBKIT_PATH` to its launcher. The optional `READER_CSS` environment variable points to a local Obsidian CSS snippet for compatibility tests.

| Command | Coverage |
| --- | --- |
| `npm test` | Frontmatter, progress, conflicts, highlight grouping, queue order and file caching |
| `npm run build` | Browser bundle in `main.js` with license notices |
| `npm run test:web` | Desktop and narrow layouts, sidebar tabs, navigation, selection, archive and undo |
| `npm run test:handoff` | Two isolated WebKit sessions exchanging a Markdown note, touch controls and external changes |
| `npm run test:notes` | Footnote editing, links, margin layout, touch controls and sync conflicts |
| `npm run test:perf` | File reads, writes, sorts and row updates across 503 notes, plus footnote rendering and layout |
| `node verify-release.mjs` | Version consistency, bundle syntax, CSS checks, attribution and SHA-256 checksums |

The WebKit tests load the built plugin with a simulated Obsidian host. They use sample notes. Check app suspension and Obsidian Sync on a physical phone separately.

## Manual smoke test

1. Copy `main.js`, `manifest.json` and `styles.css` into a disposable vault’s plugin folder. Create two queued clippings and one archived clipping. Use the same status property throughout.
2. Confirm that Queue shows the newest save first. Open both sidebar panels, switch tabs and return to the same paragraph.
3. Highlight a sentence containing emphasis and a link. Copy it with its source. Remove it and check that the original Markdown is intact.
4. Read part of a clipping and let it sync. Open the same note on a second device. Read further and repeat in reverse.
5. Archive a clipping, inspect its properties and use Undo. Check that the existing highlights and previous reading position remain available.

## Release checklist

Keep the version in `manifest.json`, `package.json` and the lockfile aligned. Add the minimum supported Obsidian version to `versions.json`. Update the release notes and run `npm run check` from a clean checkout.

Commit the release notes in `releases/<version>.md`. Push a tag that matches the manifest version exactly, without a leading `v`. The release workflow builds from the tag, runs tests and attests the three plugin files before publishing them.

Download the published assets into a separate folder. For each file, run `gh attestation verify <file> --repo justgregb/obsidian-rock-paper-reader` and compare the checksum with the local build.
