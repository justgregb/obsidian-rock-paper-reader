# Development and verification

Use Node.js 22 or later, npm, zip and unzip. Run from the repository root.

```sh
npm ci
npx playwright install webkit
npm run check
```

On Linux, use `npx playwright install --with-deps webkit` if system libraries are missing. To use an existing WebKit installation, set `WEBKIT_PATH` to its launcher. The optional `READER_CSS` environment variable points to a local Obsidian CSS snippet for compatibility tests.

| Command | Coverage |
| --- | --- |
| `npm test` | Frontmatter, progress, conflicts, highlight grouping, queue order and file caching |
| `npm run build` | Browser bundle, dependency notices and installable ZIP |
| `npm run test:web` | Desktop and narrow layouts, sidebar tabs, navigation, selection, archive and undo |
| `npm run test:handoff` | Two isolated WebKit sessions exchanging a Markdown note, touch controls and external changes |
| `npm run test:perf` | File reads, writes, sorts, session reuse and row updates across 503 synthetic notes |
| `node verify-release.mjs` | Version consistency, exact ZIP contents, bundle syntax, attribution and SHA-256 checksums |

The WebKit tests load the built plugin with a simulated Obsidian host. They use synthetic notes. They cannot verify a physical phone’s suspension behaviour or a real Sync round trip.

## Manual smoke test

1. Install the ZIP in a disposable vault. Create one queued clipping, another queued clipping and one archived clipping. Use the same status property throughout.
2. Confirm that Queue shows the newest save first. Open both sidebar panels, switch tabs and return to the same paragraph.
3. Highlight a sentence containing emphasis and a link. Copy it with its source. Remove it and check that the original Markdown is intact.
4. Read part of a clipping and let it sync. Open the same note on a second device. Read further and repeat in reverse.
5. Archive a clipping, inspect its properties and use Undo. Check that the existing highlights and previous reading position remain available.

## Release checklist

Keep the version in `manifest.json`, `package.json` and the lockfile aligned. Add the minimum supported Obsidian version to `versions.json`. Update the release notes and run `npm run check` from a clean checkout.

Use the exact manifest version as the GitHub release tag, without a leading `v`. Attach `main.js`, `manifest.json`, `styles.css` and `NOTICE.txt` from `dist/rock-paper-reader/`, plus `dist/rock-paper-reader.zip` and `dist/SHA256SUMS.txt`. Verify downloads against the checksums before publishing.
