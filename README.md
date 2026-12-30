# Rock Paper Reader

Each article in your queue opens in Obsidian’s Reading view. You’re reading the same Markdown file that [Web Clipper](https://obsidian.md/clipper) saved, so your highlights stay in the note even if you remove the plugin.

## Get started

In Obsidian 1.8.7 or later, go to **Settings → Community plugins → Browse**. Search for **Rock Paper Reader**, then install and enable it.

In your Web Clipper template, set `type` to `clipping` and give new articles a text status such as `unread`. Here’s an example from [Om Malik’s interview with Brunello Cucinelli](https://om.co/2015/04/27/brunello-cucinelli-2/).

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

Open **Settings → Rock Paper Reader** to match the plugin to your template.

1. Set **Clippings folder** to the folder where you save articles. The plugin includes subfolders. If you use a different name for `status`, enter it under **Status property**.
2. Set **Show in Queue** to the status your template uses for new articles. Here, that’s **Unread**.
3. Under **When I archive**, choose a different status, such as **Mark as Read**, or leave **Hide Archive** selected.

The menus use statuses from your notes. If **Mark as Read** is missing, set one finished clipping to `status: read` and reopen settings. Changing the folder or status property resets both choices.

## Read and highlight

Run **Rock Paper Reader: Show Queue** from the command palette and pick an article in the sidebar. The newest articles appear first, with a progress line for each one you’ve started and a checkmark for each one you’ve finished.

For an archived clipping, open the note and run **Read Current Note**.

Select a passage and choose **Highlight** or **Add footnote**. Saving a footnote also highlights the passage. Tap a highlight to see its actions. The asterisk adds or edits a footnote. The copy button copies the quote with its source.

Type `[[` in a footnote to find a note in your vault. Choose a match with Enter or Tab, or tap it. Format text with Markdown or use **⌘B**, **⌘I** and **⌘K** for bold, italics and links (Ctrl on Windows and Linux).

Footnotes appear in the right margin. On narrow screens, tap the footnote number to read or edit one. Each footnote stays in the Markdown file, so you can read it even with the plugin disabled.

```markdown
==A highlighted passage==[^reader-1]

[^reader-1]: My thoughts on this passage.
```

Reading view hides the duplicate entry at the bottom of the article. The author’s citations stay visible.

Run **Show Article** to see highlights and footnotes in the sidebar. Tap a quote to jump to it, or tap the footnote number to edit. Links in the footnote open their destinations. Right-click or long-press a quote to see more actions. In Reading view, tap **×** to remove a highlight. If it has a footnote, tap **✓** to remove both or **←** to go back. To keep the highlight, open the footnote editor and choose **Delete footnote**.

If you have several highlights, use the copy button beside **Highlights** to copy them all with one citation.

| In Reading view | Action |
| --- | --- |
| J / K | Next / previous article |
| H | Highlight selected text |
| E | Archive |
| Esc | Dismiss highlight controls |

To remap J, K, H or E, open **Settings → Hotkeys**. Use Ctrl or Cmd with the new key so it won’t interfere with typing.

## Pick up where you left off

**Continue Reading** opens your most recent unfinished article at the furthest point you reached, even if you scrolled back to check something.

To switch devices, enable the plugin in the same vault on each one and set **Remember my place** to **Across devices**. The plugin saves your place in three note properties (`reading-progress`, `reading-position` and `last-read`). Let [Obsidian Sync](https://obsidian.md/help/sync) or your usual sync service finish before switching.

Choose **On this device** to keep progress local or **Off** to stop tracking it. Neither clears saved progress.

## Archive or delete

Choosing an archive status enables both buttons in the Article panel and at the end of each queued note.

**Archive** changes the status, clears your progress and keeps the clipping, highlights and footnotes. You have eight seconds to undo it if the note hasn’t changed.

**Delete** removes the clipping, highlights and footnotes using Obsidian’s deletion settings. Check the path before confirming. If you sync your vault, the deletion syncs too. Undo only applies to archiving.

## Manual installation

Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/justgregb/obsidian-rock-paper-reader/releases/latest). Put them in `.obsidian/plugins/rock-paper-reader/` inside your vault, restart Obsidian and enable the plugin. For updates, replace only those three files and reload Obsidian. Keep `data.json` for your settings.

## Privacy

Rock Paper Reader runs locally without an account or analytics. The Queue scans your clippings folder and its subfolders. The folder picker lists vault folders. When you type `[[` in a footnote, the plugin uses Markdown file names and paths across your vault to suggest links. It doesn't read the contents of those notes for suggestions.

The plugin writes to the clipboard only when you choose Copy and never reads it. Obsidian may load remote images. Source links open the original website.

---

[Buy me a cuppa](https://ko-fi.com/iamgregb) | [Development and verification](DEVELOPMENT.md) | [MIT License](LICENSE)
