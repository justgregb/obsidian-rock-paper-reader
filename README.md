# Rock Paper Reader

Save an article with [Obsidian Web Clipper](https://obsidian.md/clipper) and it shows up in your reading queue. Open it in Obsidian’s Reading view. When you come back, Rock Paper Reader takes you to the paragraph where you stopped.

Your highlights live in the Markdown file. When you archive an article, it leaves the queue and stays in your vault.

The plugin runs locally on desktop and mobile, using your theme, fonts and sidebar. If you sync your vault, you can start reading on your computer and finish on your phone, even with the computer off.

If Rock Paper Reader helps you get through your reading list, you can [buy me a cuppa](https://ko-fi.com/iamgregb).

## Installation

You’ll need Obsidian 1.8.7 or later.

### Community plugins

1. Open **Settings → Community plugins**. If prompted, select **Turn on community plugins**.
2. Select **Browse** and search for **Rock Paper Reader**.
3. Open the listing, select **Install**, then **Enable**.

### Manual installation

1. Download `main.js`, `manifest.json` and `styles.css` under **Assets** on the [latest release](https://github.com/justgregb/obsidian-rock-paper-reader/releases/latest).
2. Create `.obsidian/plugins/rock-paper-reader/` in your vault and put all three files directly inside it.
3. Restart Obsidian and enable **Rock Paper Reader** in **Settings → Community plugins**.

To update manually, replace only `main.js`, `manifest.json` and `styles.css`, then reload Obsidian. Keep `data.json` for your settings.

## Set up your queue

If you already use Web Clipper, check the properties in your template. Rock Paper Reader looks for `type: clipping` and a single text property for the article’s status. Here’s a short excerpt from [Om Malik’s interview with Brunello Cucinelli](https://om.co/2015/04/27/brunello-cucinelli-2/) using `unread` as the Queue status.

```markdown
---
type: clipping
status: unread
title: Interview with Brunello Cucinelli
author: Om Malik
source: https://om.co/2015/04/27/brunello-cucinelli-2/
published: 2015-04-27
---

I felt as if I had known him all of my life, just hadn’t met him.
```

In **Settings → Rock Paper Reader**, check that **Clippings folder** matches the path from your vault root. The plugin also checks subfolders. If your template uses a different name for `status`, enter it under **Status property**. Changing either field resets both status choices.

- **Show in Queue** should match the status your template gives new articles. For the example above, choose **Unread**.
- **When I archive** sets the status for finished articles. Choose a different value, such as **Mark as Read**, or leave **Hide Archive** selected to turn archiving off.

The menus list statuses from your clippings. If you don’t see **Mark as Read**, give one finished clipping the status `read` in Obsidian and reopen settings.

## Start reading

Open the command palette and search for **Rock Paper Reader**.

| Command | What it does |
| --- | --- |
| Show Queue | Lists articles with the newest first. Select one to read it. |
| Show Article | Shows the author, original link, dates, reading time, tags and highlights, when available. |
| Continue Reading | Takes you back to your most recent unfinished article. If there’s nothing to resume, it opens Queue. |
| Read Current Note | Opens the current clipping in Reading view, even if you’ve archived it. |

Queue and Article are separate sidebar tabs. Move or close either one with Obsidian’s usual controls.

Queue shows the estimated time left as you read. A checkmark means you reached the end. The article stays in Queue until you archive or delete it.

Queue sorts by the date you saved each article (`created`). It uses the file’s creation time for articles saved on the same day or missing a date. Reading or editing an article won’t move it up the list.

Reading view shows the author, publication date, source and estimated reading time below the title. Choose the source to open the original article. For articles in progress, the estimate shows how many minutes you have left.

### Highlights

Select a passage and choose the highlighter. Tap a highlight to remove it or copy it with its source. In the Article tab, hover over a passage to see the controls for copying it or jumping to it in the note. On touchscreens these controls stay visible. With two or more highlights, the copy icon beside **Highlights** copies them together with one citation. A checkmark confirms the copy.

In the Markdown file, a highlight looks like `==ordinary Markdown marks==`. A passage that includes bold text or a link may need several marks on one line. You can still copy or remove them together. Highlights in separate paragraphs stay separate. The plugin skips code, embedded notes and selections it can’t match reliably to the Markdown.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| J / K | Next / previous clipping |
| H | Highlight selection |
| E | Archive clipping |
| Esc | Dismiss highlight controls |

These single letters work only in a clipping’s Reading view. To use a different shortcut, assign one to the command in **Settings → Hotkeys**. Use a modifier such as Ctrl or Cmd so it won’t interfere with typing in other notes. Navigation stops at either end of the queue. Switching back to an open tab keeps your place.

## Pick up where you left off

A thin line under an article in the Queue shows how far you’ve read. Scroll back to check an earlier passage and the reader will still remember the furthest point you reached. A checkmark replaces the line when you finish.

Under **Remember my place**, choose **On this device** to keep progress local or **Off** to stop saving and restoring your place. Neither option changes progress already in your notes.

To read across devices, enable Rock Paper Reader in the same vault on each device and choose **Across devices**. Let your vault finish syncing before you switch. [Obsidian Sync](https://obsidian.md/help/sync) carries your reading position along with the note.

Opening an article leaves the file untouched. As you scroll in **Across devices** mode, the plugin saves three properties at the end of the note’s frontmatter.

| Property | Contents |
| --- | --- |
| `reading-progress` | Percentage from 0 to 100 |
| `reading-position` | Body line, fractional offset and a short text signature |
| `last-read` | UTC timestamp of the last saved position |

On a different screen, the plugin looks for the same paragraph. If it can’t find it, it uses the percentage instead.

If the article text, status or reading position changes elsewhere while you’re reading, the plugin stops saving progress to avoid overwriting the change. You can still edit other properties without losing your place. Use **Continue Reading** to jump to a position that just synced.

## Archive an article

Choose **Archive** at the end of the note or below the details in the Article panel. This changes the article’s status and clears its saved progress, including the three properties above. The file and its highlights stay where they are. You have eight seconds to choose **Undo**. It restores the previous status and progress if the note hasn’t changed.

The next article opens automatically. Undo takes you back to your place unless you’ve started reading the next article or switched away. If you archive the last one in the list, the previous one opens. If the queue is empty, the finished article stays open.

## Delete a clipping

Choose **Delete** beside **Archive** in the Article panel or at the end of the note. Check the file path and choose **Delete file** to confirm. This removes the Markdown file and its highlights using your Obsidian deletion settings. If you sync your vault, the deletion syncs too. Archive’s Undo only applies to archiving.

## Privacy

Rock Paper Reader reads your clippings locally. It has no accounts, analytics or hosted service. When you choose Copy with source or Copy all highlights, the plugin writes the passages and their citation to your clipboard. It never reads your clipboard. Obsidian may contact image hosts when it displays remote images in a note. Opening a source link takes you to the original site. Your vault sync service handles file transfers.

## Development and license

See [Development and verification](DEVELOPMENT.md) for build instructions, tests and packaging. Rock Paper Reader uses the [MIT License](LICENSE). The bundled YAML library’s notice is in `main.js` alongside the plugin license.
