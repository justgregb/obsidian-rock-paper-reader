import { ItemView, Keymap, Platform, setIcon } from 'obsidian';
import { hint } from './tooltip.js';
import { queueTime, canArchive } from './notes.js';
import { mountedMarks } from './current.js';
import { notePassages, displayDate } from './article.js';
import { bindQuotes } from './quote-actions.js';
import {
  el,
  report,
  copyButton,
  noteButton,
  updateNoteButton,
  sourceLink,
  finishButtons,
} from './ui.js';

// Keep the original queue ID to preserve existing workspace layouts.
export const LIST = 'rock-paper-reader-list';
export const ARTICLE = 'rock-paper-reader-article';

class ReaderPane extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.p = plugin;
  }
  getDisplayText() {
    return 'Rock Paper Reader — ' + this.name;
  }
  async onOpen() {
    const root = this.contentEl;
    this.doc = root.ownerDocument;
    root.replaceChildren();
    root.classList.add('rpr', 'rpr-list');
    const head = el(root, 'div', 'rpr-toolbar');
    el(head, 'strong', '', this.name);
    await this.mount(root, head);
  }
  closeDrawer() {
    if (!Platform.isMobile) return;
    const dock = this.leaf.getRoot();
    const ws = this.app.workspace;
    if ((dock === ws.rightSplit || dock === ws.leftSplit) && !dock.collapsed)
      dock.collapse();
  }
  async onClose() {
    this.disposed = true;
    this.contentEl.replaceChildren();
  }
}

export class QueueView extends ReaderPane {
  get name() {
    return 'Queue';
  }
  getViewType() {
    return LIST;
  }
  getIcon() {
    return 'gallery-vertical-end';
  }
  async mount(root, head) {
    this.count = el(head, 'span', 'rpr-count');
    this.results = el(root, 'div', 'rpr-results');
    this.nodes = new Map();
    await this.p.reload(false);
    // Obsidian may attach the leaf after onOpen resolves.
    if (!this.results.firstChild) this.paintList();
  }
  async onClose() {
    this.nodes?.clear();
    if (this.p.renderedList === this) this.p.renderedList = null;
    await super.onClose();
  }
  selectCurrent(scroll = false) {
    if (!this.nodes || this.disposed) return;
    const button = this.nodes.get(this.p.currentFile())?.button;
    if (this.selected !== button) {
      this.selected?.setAttribute('aria-current', 'false');
      button?.setAttribute('aria-current', 'true');
      this.selected = button;
    }
    if (scroll) button?.scrollIntoView({ block: 'nearest' });
  }
  makeRow(file) {
    const button = this.doc.createElement('button');
    button.className = 'rpr-row';
    button.setAttribute('aria-current', 'false');
    const heading = el(button, 'span', 'rpr-row-heading');
    const title = el(heading, 'strong', '');
    const meta = el(button, 'span', 'rpr-meta');
    const author = el(meta, 'span', 'rpr-author');
    const time = el(meta, 'span', 'rpr-time');
    button.onclick = button.onauxclick = async (event) => {
      if (event.type === 'auxclick' && event.button !== 1) return;
      event.preventDefault();
      if (await this.p.open('note', file, Keymap.isModEvent(event)))
        this.closeDrawer();
    };
    return { button, title, author, time };
  }
  hasRow(row, node = this.nodes?.get(row.file)) {
    return (
      node?.row === row &&
      node.remember === this.p.cfg.remember &&
      node.button.dataset.path === row.file.path
    );
  }
  updateRow(node, row) {
    if (this.hasRow(row, node)) return;
    const { button, title, author, time } = node;
    const remember = this.p.cfg.remember;
    node.row = row;
    node.remember = remember;
    if (button.dataset.path !== row.file.path)
      button.dataset.path = row.file.path;
    if (title.textContent !== row.title) {
      title.textContent = row.title;
      hint(button, row.title);
    }
    const credit = row.author || row.site;
    if (author.textContent !== credit) author.textContent = credit;
    const percent = remember && row.progress?.percent;
    if (percent > 0 && percent < 100)
      button.style.setProperty('--rpr-progress', percent + '%');
    else button.style.removeProperty('--rpr-progress');
    const label = queueTime(row, remember);
    if (time.textContent !== label) time.textContent = label;
    const description = [credit, label || 'Finished']
      .filter(Boolean)
      .join(', ');
    if (button.getAttribute('aria-description') !== description)
      button.setAttribute('aria-description', description);
    if (!label && !node.tick) {
      const tick = el(title.parentElement, 'span', 'rpr-icon rpr-finished');
      tick.setAttribute('role', 'img');
      hint(tick, 'Finished');
      setIcon(tick, 'check');
      node.tick = tick;
    } else if (label && node.tick) {
      node.tick.remove();
      node.tick = null;
    }
  }
  updateVisibleRow(row) {
    const node = this.nodes?.get(row.file);
    if (node) this.updateRow(node, row);
  }
  placeRow(row, cursor) {
    let node = this.nodes.get(row.file);
    if (!node) {
      node = this.makeRow(row.file);
      this.nodes.set(row.file, node);
    }
    this.updateRow(node, row);
    if (
      node.button !== cursor &&
      (node.button.parentNode !== this.results ||
        node.button.nextSibling !== cursor)
    )
      this.results.insertBefore(node.button, cursor);
    return node.button.nextSibling;
  }
  paintChange(file, index) {
    if (!this.nodes || this.disposed) return;
    if (index < 0) {
      this.nodes.get(file)?.button.remove();
      this.nodes.delete(file);
    } else {
      const rows = this.p.rows;
      const next = this.nodes.get(rows[index + 1]?.file);
      this.placeRow(rows[index], next?.button ?? null);
    }
  }
  updateCount() {
    const rows = this.p.rows,
      target = this.results;
    if (this.count.textContent !== String(rows.length))
      this.count.textContent = String(rows.length);
    if (!rows.length) {
      const msg = (this.empty ??= el(target, 'div', 'rpr-empty'));
      const text =
        this.p.library.setupHint(this.p.cfg) ||
        (!this.p.cfg.queueStatus
          ? 'Choose a Queue status in Rock Paper Reader settings.'
          : 'All caught up');
      if (msg.textContent !== text) msg.textContent = text;
    } else if (this.empty) {
      this.empty.remove();
      this.empty = null;
    }
  }
  paintList() {
    if (!this.nodes || this.disposed) return;
    const rows = this.p.rows,
      target = this.results;
    this.updateCount();
    const remaining = new Set(rows.map((row) => row.file));
    for (const [file, node] of this.nodes)
      if (!remaining.has(file)) {
        node.button.remove();
        this.nodes.delete(file);
      }
    // Keep existing buttons, focus and scroll position across progress saves.
    let cursor = target.firstChild;
    for (const row of rows) cursor = this.placeRow(row, cursor);
    this.selectCurrent();
  }
}

export class ArticleView extends ReaderPane {
  get name() {
    return 'Article';
  }
  getViewType() {
    return ARTICLE;
  }
  getIcon() {
    return 'file-text';
  }
  mount(root, head) {
    this.heading = head;
    this.panel = el(root, 'div', 'rpr-article');
    this.panel.tabIndex = 0;
    bindQuotes(this);
    this.updateArticle();
  }
  async onClose() {
    this.clearTracking();
    await super.onClose();
  }
  clearTracking() {
    this.jumpToken = null;
    this.track(null);
    this.entries = [];
    this.highlightList = null;
  }
  track(reader) {
    if (!this.entries?.length || reader?.view.file !== this.articleFile)
      reader = null;
    if (this.trackedReader && this.trackedReader !== reader)
      this.trackedReader.syncPassages(null);
    this.trackedReader = reader;
    reader?.syncPassages(this);
  }
  acceptSave(record, previousBody) {
    const { file, note, row, stamp } = record;
    if (this.articleFile !== file) return;
    // A guarded local change preserves the article metadata. Reconcile
    // just the changed part when the panel has the exact base revision.
    if (this.articleKey && this.body === previousBody) {
      this.articleStamp = stamp;
      if (this.status !== row.status) this.updateArchive(row);
      if (note.body !== this.body) {
        this.body = note.body;
        this.marks = notePassages(note);
        this.updateHighlights(row, this.marks);
      }
    } else {
      this.articleStamp = null;
      this.updateArticle(file, record);
    }
  }
  updateArticle(sharedFile, request) {
    if (this.disposed || !this.panel) return;
    const file = this.p.currentFile();
    const panel = this.panel;
    if (file !== this.articleFile) {
      this.clearTracking();
      this.articleFile = file;
      this.articleStamp = null;
      this.articleKey = null;
      this.body = null;
      this.marks = null;
      this.details = null;
      this.finishRow = null;
      this.heading.hidden = false;
      panel.replaceChildren();
      panel.scrollTop = 0;
    }
    if (!file) {
      if (!panel.firstChild)
        el(
          panel,
          'div',
          'rpr-empty',
          'Open a clipping to see its details and highlights.',
        );
      return;
    }
    const stamp = this.p.library.stamp(file);
    if (this.articleStamp === stamp) return;
    this.articleStamp = stamp;
    const current = () =>
      !this.disposed &&
      file === this.articleFile &&
      stamp === this.articleStamp;
    const load =
      sharedFile === file && request
        ? request
        : this.p.library.read(file, this.p.cfg);
    Promise.resolve(load)
      .then(({ note, row }) => {
        if (!current()) return;
        if (!note) throw Error('This note is not a clipping.');
        const bodyChanged = this.body !== note.body;
        if (bodyChanged) {
          this.body = note.body;
          this.marks = notePassages(note);
        }
        const tags = [note.meta.tags ?? []]
          .flat()
          .filter((t) => typeof t === 'string' && t.trim())
          .map((t) => '#' + t.replace(/^#/, ''));
        const info = {
          title: row.title,
          author: row.author,
          url: row.url,
          published: row.published,
          created: row.created,
          minutes: row.minutes,
          tags,
        };
        // Progress-only saves must not interrupt selecting a quote or scrolling.
        const key = JSON.stringify(info);
        if (key === this.articleKey) {
          this.updateArchive(row);
          if (bodyChanged) this.updateHighlights(row, this.marks);
          return;
        }
        this.articleKey = key;
        this.showArticle(row, { tags, marks: this.marks });
      })
      .catch(() => {
        if (!current()) return;
        this.clearTracking();
        this.heading.hidden = false;
        panel.replaceChildren();
        this.articleKey = null;
        this.details = null;
        this.finishRow = null;
        this.body = null;
        this.marks = null;
        el(
          panel,
          'div',
          'rpr-empty',
          'Open a clipping to see its details and highlights.',
        );
      });
  }
  showArticle(row, { tags, marks }) {
    const panel = this.panel;
    const frag = this.doc.createDocumentFragment();
    const intro = el(frag, 'div', 'rpr-intro');
    el(intro, 'div', 'rpr-name', row.title);
    const credit = el(intro, 'div', 'rpr-credit');
    if (row.author) el(credit, 'span', 'rpr-byline', row.author);
    if (row.site) {
      const link = sourceLink(credit, row);
      setIcon(el(link, 'span', 'rpr-icon'), 'external-link');
    }
    this.details = el(frag, 'div', 'rpr-details');
    const details = el(this.details, 'dl', 'rpr-data');
    for (const [name, value] of [
      ['Published', displayDate(row.published)],
      ['Saved', displayDate(row.created)],
      ['Read time', row.minutes + ' min'],
    ]) {
      if (!value) continue;
      const pair = el(details, 'div', 'rpr-fact');
      el(pair, 'dt', '', name);
      el(pair, 'dd', '', value);
    }
    if (tags.length) {
      const group = el(this.details, 'div', 'rpr-tags');
      for (const tag of tags) el(group, 'span', '', tag);
    }
    this.updateArchive(row);
    this.clearTracking();
    this.highlightList = el(frag, 'div', 'rpr-passages');
    this.updateHighlights(row, marks);
    const y = panel.scrollTop;
    this.heading.hidden = true;
    panel.replaceChildren(frag);
    panel.scrollTop = y;
  }
  updateHighlights(row, marks) {
    const list = this.highlightList;
    const previous = this.entries;
    if (!marks.length && !previous.length) return;
    this.jumpToken = null;
    // A single edit can shift every following source offset. Retain the
    // unchanged prefix and suffix, including focus and text selections.
    let start = 0,
      end = previous.length,
      nextEnd = marks.length;
    while (
      start < end &&
      start < nextEnd &&
      previous[start].mark.text === marks[start].text
    )
      start++;
    while (
      end > start &&
      nextEnd > start &&
      previous[end - 1].mark.text === marks[nextEnd - 1].text
    ) {
      end--;
      nextEnd--;
    }
    const changed = end !== start || nextEnd !== start;
    if (changed) {
      if (previous.length) list.firstElementChild.remove();
      for (let i = start; i < end; i++) previous[i].quote.remove();
      if (!marks.length) {
        this.track(null);
        previous.length = 0;
        return;
      }
      const heading = this.doc.createElement('div');
      heading.className = 'rpr-highlights';
      heading.textContent = 'Highlights';
      el(heading, 'span', 'rpr-count', String(marks.length));
      if (marks.length > 1)
        copyButton(
          heading,
          this.app,
          row,
          marks.map((mark) => mark.text),
        );
      list.prepend(heading);
      const fragment = this.doc.createDocumentFragment();
      const added = marks.slice(start, nextEnd).map((mark) => {
        const quote = el(fragment, 'div', 'rpr-passage');
        const text = el(quote, 'div', 'rpr-quote');
        el(text, 'span', 'rpr-excerpt', mark.text);
        text.tabIndex = 0;
        text.setAttribute('role', 'button');
        hint(
          text,
          Platform.isMobile
            ? 'Show in article'
            : 'Show in article. Right-click for options.',
        );
        text.setAttribute('aria-description', mark.text);
        text.setAttribute('aria-haspopup', 'menu');
        text.setAttribute('aria-keyshortcuts', 'Shift+F10');
        return { quote, mark, row };
      });
      list.insertBefore(fragment, previous[end]?.quote ?? null);
      previous.splice(start, end - start, ...added);
    }
    previous.forEach((entry, i) => {
      const text = marks[i].annotation;
      if (!text) {
        entry.annotation?.remove();
        entry.annotation = null;
      } else if (!entry.annotation) {
        entry.annotation = noteButton(
          entry.quote,
          'rpr-annotation',
          marks[i],
          this.app,
          row.file,
          () => this.editNote(entry),
        );
      } else if (entry.mark !== marks[i]) {
        updateNoteButton(entry.annotation, marks[i], this.app, row.file);
      }
      entry.mark = marks[i];
      if (changed && i >= start)
        entry.quote.firstElementChild.dataset.index = String(i);
    });
    this.track(this.p.reader);
  }
  updateArchive(row = this.p.library.rows.get(this.articleFile)?.row) {
    if (!this.details || !row || this.articleFile !== row.file) return;
    this.status = row.status;
    if (!canArchive(row, this.p.cfg)) {
      this.finishRow?.remove();
      this.finishRow = null;
    } else if (!this.finishRow) {
      const file = row.file;
      this.finishRow = el(this.details, 'div');
      const run = async (action) => {
        const reader = await this.readerFor(file);
        if (!reader?.archiveButton || reader.session.busy) return;
        this.closeDrawer();
        this.p.focusArticle();
        await action(reader);
      };
      finishButtons(
        this.finishRow,
        () => run((reader) => reader.archive()),
        () => run((reader) => reader.deleteClipping()),
      );
    } else if (this.finishRow.parentNode !== this.details) {
      this.details.append(this.finishRow);
    }
  }
  async readerFor(file) {
    if (this.disposed || this.p.opening || file !== this.p.currentFile())
      return;
    if (!this.p.reader?.valid() || this.p.reader.view.file !== file) {
      if (!(await this.p.open('note', file))) return;
    }
    const reader = this.p.reader;
    if (reader?.valid() && reader.view.file === file) return reader;
  }
  async passageReader(file, mark) {
    const reader = await this.readerFor(file);
    if (!reader) return;
    const library = this.p.library;
    // An invalidation also catches same-size edits with identical timestamps.
    if (
      !this.marks?.includes(mark) ||
      this.body !== reader.session.note.body ||
      reader.stamp !== library.stamp(file) ||
      library.rows.get(file)?.row !== reader.session.row
    ) {
      this.p.refreshViews(false);
      throw Error('This passage changed. Choose a highlight again.');
    }
    return reader;
  }
  async editNote({ row, mark, quote }) {
    try {
      const reader = await this.passageReader(row.file, mark);
      if (reader?.valid() && this.panel.contains(quote))
        reader.editNote(mark, null, null, quote);
    } catch (error) {
      report(error);
    }
  }
  async removeHighlight(file, mark) {
    const reader = await this.passageReader(file, mark);
    if (reader?.valid()) await reader.mark(null, mark);
  }
  async jump(file, mark) {
    const r = await this.passageReader(file, mark);
    if (!r?.valid()) return;
    const line = r.session.map.header + mark.line;
    this.p.focusArticle();
    this.closeDrawer();
    r.interact();
    r.preview.applyScroll(line);
    // Wait for the native preview to mount this section before centering
    // the exact mark. Do not select or change the note.
    const token = (this.jumpToken = {});
    const locate = (attempt) => {
      if (token !== this.jumpToken || this.disposed || !r.valid()) return;
      const mounted = r.passages?.marks() ?? mountedMarks(r, this.entries);
      let target;
      for (const [node, entry] of mounted) {
        if (entry.mark !== mark) continue;
        target = node;
        break;
      }
      if (!target) {
        if (attempt < 5) r.win.setTimeout(() => locate(attempt + 1), 65);
        return;
      }
      target.scrollIntoView({ block: 'center', inline: 'nearest' });
      if (!r.win.matchMedia('(prefers-reduced-motion: reduce)').matches)
        target.animate?.(
          [
            { outline: '2px solid var(--text-accent)' },
            { outline: '2px solid transparent' },
          ],
          { duration: 1100 },
        );
    };
    r.win.requestAnimationFrame(() => locate(0));
  }
}
