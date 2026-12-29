# Rock Paper Reader

A reading queue for articles you save in Obsidian. Clip a page with [Web Clipper](https://obsidian.md/clipper), open it in Reading view and pick up where you left off. Highlights stay in the Markdown. Archiving changes a property and leaves the article in your vault.

Rock Paper Reader uses your theme, fonts and existing sidebar. It runs locally on desktop and mobile. You can read on your phone with your computer turned off.

## Install

Requires Obsidian 1.8.7 or later.

1. Download **rock-paper-reader.zip** from [Releases](https://github.com/justgregb/obsidian-rock-paper-reader/releases). Choose the plugin ZIP under **Assets**. GitHub’s source archives contain the build project.
2. Extract the **rock-paper-reader** folder into your vault’s **.obsidian/plugins/** directory. The file `main.js` should sit directly inside `.obsidian/plugins/rock-paper-reader/`.
3. Restart Obsidian. In **Settings → Community plugins**, enable **Rock Paper Reader**.

For a manual update, replace only `main.js`, `manifest.json` and `styles.css` in the existing plugin folder. Keep `data.json` to preserve your settings. Reload Obsidian.

## Set up your queue

Each clipping needs `type: clipping` and a single text property for its status. Use an existing Web Clipper template or save a Markdown note like this one in the **Clippings** folder.

```markdown
---
type: clipping
status: unread
title: A walk before sunset
author: Alex Rivers
source: https://example.org/a-walk
published: 2026-03-08
created: 2026-03-12
tags: [walking]
---

Walking the same path every day allows you to notice the small things.
```

Open **Settings → Rock Paper Reader**.

1. Set **Clippings folder** to the vault-relative folder where you save articles. Subfolders count. Set **Status property** if you use a name other than `status`.
2. Under **Show in Queue**, choose the status your template assigns to new articles, such as **Unread**.
3. Under **When I archive**, choose a different status, such as **Read**, or leave **Hide Archive** selected.
4. Choose how to **Remember my place**. **Across devices** stores progress in the note. **On this device** keeps it local. **Off** disables saving and restoring.

The status menus use values already present in your clippings. If **Read** is missing, give one finished clipping that status in Obsidian, then reopen settings. Changing the folder or property resets both status choices.

## Read and highlight

Open the command palette and search for **Rock Paper Reader**.

| Command | What it does |
| --- | --- |
| Show Queue | Opens the newest saves first. Select an article to start reading. |
| Show Article | Shows the author, source link, dates, reading time, tags and highlights when available. |
| Continue Reading | Resumes the most recently read unfinished clipping. Opens Queue if there’s nothing to resume. |
| Read Current Note | Opens a clipping in native Reading view, including an archived one. |

Queue and Article are independent sidebar tabs. Arrange or close them using Obsidian’s controls. The queue uses the saved date in `created`, with file creation time for same-day saves and undated notes. Editing or reading an article leaves its place in the list unchanged.

Select text and choose the highlighter. Tap a highlight to remove it or copy it with a source reference. In the Article panel, hover over a passage to jump to it or copy it. On touchscreens these controls stay visible. The copy icon beside **Highlights** copies every passage with a single citation.

Highlights use `==ordinary Markdown marks==`. A selection across bold text or a link can create several marks on one line. The reader groups these for copying and removal. Separate paragraphs stay independent. The reader skips ambiguous selections, code and embedded notes.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| J / K | Next / previous clipping |
| H | Highlight selection |
| E | Archive clipping |
| Hold Shift | Show shortcut hints |
| Esc | Dismiss highlight controls |

Change J, K, H and E in **Settings → Hotkeys**. Navigation stops at each end of the queue. Returning to an open tab keeps your current scroll position.

## Progress and archiving

With **Across devices**, scrolling updates three properties at the end of the note’s frontmatter.

| Property | Contents |
| --- | --- |
| `reading-progress` | Percentage from 0 to 100 |
| `reading-position` | Body line, fractional offset and a short text signature |
| `last-read` | UTC timestamp of the last saved position |

Use the same vault on each device, install and enable the plugin on each, and let your vault sync before switching devices. [Obsidian Sync](https://obsidian.md/help/sync) can carry the note and its progress. The reader tries to find the same paragraph at different screen widths and falls back to the percentage if needed.

Opening a clipping alone makes no edit. A progress save can preserve unrelated property edits. If the article text, status or reading properties changed elsewhere, the plugin blocks stale progress writes. Use **Continue Reading** to apply a newly synced position explicitly.

**Archive** sets the chosen status, clears saved progress and opens the next clipping. At the end of the list it opens the previous one. When the queue is empty, the finished note stays open. **Undo** is available for eight seconds and restores the previous status and progress if the note is unchanged. The file and highlights stay in place.

## Privacy

The plugin reads clippings locally. It has no account, analytics or hosted service. Obsidian renders note content, including remote images that may contact their hosts. Opening a source link visits the original site. Your chosen vault sync service handles file transfers.

## Development

See [Development and verification](DEVELOPMENT.md) for build instructions, tests and packaging. The bundled YAML library’s notice is included in `main.js` and `NOTICE.txt`.
