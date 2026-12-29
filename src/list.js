import { ItemView, Keymap, Platform, setIcon } from 'obsidian';
import { queueTime } from './notes.js';
import { followPassages, mountedMarks } from './current.js';
import { notePassages, displayDate } from './article.js';
import { el, button, copyQuote } from './ui.js';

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
    const title = el(button, 'strong', '');
    const meta = el(button, 'span', 'rpr-meta');
    const author = el(meta, 'span', 'rpr-author');
    const time = el(meta, 'span', 'rpr-time');
    button.onclick = button.onauxclick = async (event) => {
      if (event.type === 'auxclick' && event.button !== 1) return;
      event.preventDefault();
      if (await this.p.open('note', file, Keymap.isModEvent(event)))
        this.closeDrawer();
    };
    return { button, title, meta, author, time };
  }
  updateRow(node, row) {
    const { button, title, author, time, meta } = node;
    const remember = this.p.cfg.remember;
    if (
      node.row === row &&
      node.remember === remember &&
      button.dataset.path === row.file.path
    )
      return;
    node.row = row;
    node.remember = remember;
    if (button.dataset.path !== row.file.path)
      button.dataset.path = row.file.path;
    if (button.title !== row.title)
      title.textContent = button.title = row.title;
    const credit = row.author || row.site || 'Clipping';
    if (author.textContent !== credit) author.textContent = credit;
    const percent = remember && row.progress?.percent;
    if (percent >= 5 && percent < 100) {
      if (!node.progress) {
        node.progress = el(meta, 'span', 'rpr-percent');
        meta.insertBefore(node.progress, time);
      }
      if (node.progress.textContent !== percent + '%')
        node.progress.textContent = percent + '%';
    } else if (node.progress) {
      node.progress.remove();
      node.progress = null;
    }
    const label = queueTime(row, remember);
    if (time.textContent !== label) time.textContent = label;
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
    this.updateCount();
    if (index < 0) {
      this.nodes.get(file)?.button.remove();
      this.nodes.delete(file);
    } else {
      const rows = this.p.rows;
      const next = this.nodes.get(rows[index + 1]?.file);
      this.placeRow(rows[index], next?.button ?? null);
    }
    this.selectCurrent();
  }
  updateCount() {
    const rows = this.p.rows,
      target = this.results;
    if (this.count.textContent !== String(rows.length))
      this.count.textContent = String(rows.length);
    if (!rows.length) {
      const msg = (this.empty ??= el(target, 'div', 'rpr-empty'));
      const text = !this.app.vault.getAbstractFileByPath(this.p.cfg.folder)
        ? 'Choose a clippings folder in Rock Paper Reader settings.'
        : !this.p.cfg.queueStatus
          ? 'Choose a Queue status in Rock Paper Reader settings.'
          : !this.p.library.hasClips()
            ? 'Save an article with Web Clipper to start reading.'
            : 'All caught up';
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
    this.updateArticle();
  }
  async onClose() {
    this.clearTracking();
    await super.onClose();
  }
  clearTracking() {
    this.stopTracking?.();
    this.stopTracking = null;
    this.trackedReader = null;
    this.entries = [];
  }
  track(reader) {
    if (this.trackedReader === reader) return;
    this.stopTracking?.();
    this.stopTracking = null;
    this.trackedReader = reader;
    if (
      this.entries?.length &&
      reader?.valid() &&
      reader.view.file === this.articleFile
    )
      this.stopTracking = followPassages(reader, this.entries, this.panel);
  }
  acceptSave(file, sameBody) {
    if (this.articleFile !== file) return;
    if (
      sameBody &&
      this.articleKey &&
      this.body === this.p.library.active?.note?.body
    )
      this.articleStamp = this.p.library.stamp(file);
    else {
      this.articleStamp = null;
      this.updateArticle();
    }
  }
  updateArticle() {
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
    this.p.library
      .read(file, this.p.cfg)
      .then(({ note, row }) => {
        if (!current()) return;
        if (!note) throw Error('This note is not a clipping.');
        if (this.body !== note.body) {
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
          marks: this.marks,
        };
        // Progress-only saves must not interrupt selecting a quote or scrolling.
        const key = JSON.stringify(info);
        if (key === this.articleKey) return;
        this.articleKey = key;
        this.showArticle(row, info);
      })
      .catch(() => {
        if (!current()) return;
        this.clearTracking();
        this.heading.hidden = false;
        panel.replaceChildren();
        this.articleKey = null;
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
      const link = el(credit, 'a', 'rpr-original');
      el(link, 'span', 'rpr-domain', row.site);
      link.href = row.url;
      link.title = row.url;
      link.setAttribute('aria-label', 'Open original article on ' + row.site);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      setIcon(el(link, 'span', 'rpr-icon'), 'external-link');
    }
    const details = el(frag, 'dl', 'rpr-data');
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
      const group = el(frag, 'div', 'rpr-tags');
      for (const tag of tags) el(group, 'span', '', tag);
    }
    if (marks.length) {
      const heading = el(frag, 'div', 'rpr-highlights', 'Highlights');
      el(heading, 'span', 'rpr-count', String(marks.length));
      button(heading, 'copy', 'Copy all highlights with source', () =>
        copyQuote(
          this.doc.defaultView,
          this.app,
          row,
          marks.map((mark) => mark.text),
        ),
      );
    }
    this.clearTracking();
    for (const mark of marks) {
      const quote = el(frag, 'div', 'rpr-passage');
      this.entries.push({ quote, mark });
      el(quote, 'div', 'rpr-quote', mark.text);
      const actions = el(quote, 'div', 'rpr-actions');
      button(actions, 'locate', 'Show in article', () =>
        this.jump(row.file, mark),
      );
      button(actions, 'copy', 'Copy with source', () =>
        copyQuote(this.doc.defaultView, this.app, row, mark.text),
      );
    }
    const y = panel.scrollTop;
    this.heading.hidden = true;
    panel.replaceChildren(frag);
    panel.scrollTop = y;
    this.track(this.p.reader);
  }
  async jump(file, mark) {
    if (file !== this.p.currentFile()) return;
    if (!this.p.reader?.valid() || this.p.reader.view.file !== file)
      await this.p.open('note', file);
    const r = this.p.reader;
    if (!r?.valid() || r.view.file !== file) return;
    const { note } = await this.p.library.read(file, this.p.cfg);
    if (!r.valid() || r !== this.p.reader) return;
    if (
      !note ||
      note.body !== this.body ||
      !this.marks.some(
        (m) =>
          m.line === mark.line &&
          m.ordinal === mark.ordinal &&
          m.text === mark.text,
      )
    ) {
      this.articleStamp = null;
      this.updateArticle();
      throw Error('This passage changed. Choose a highlight again.');
    }
    const line = note.header + mark.line;
    this.p.focusArticle();
    this.closeDrawer();
    r.interact();
    r.preview.applyScroll(line);
    // Wait for the native preview to mount this section before centering
    // the exact mark. Do not select or change the note.
    const token = (this.jumpToken = {});
    const locate = (attempt) => {
      if (token !== this.jumpToken || this.disposed || !r.valid()) return;
      const target = [
        ...(r.passages?.marks() ?? mountedMarks(r, this.entries)),
      ].find(
        ([, entry]) =>
          entry.mark.line === mark.line && entry.mark.ordinal === mark.ordinal,
      )?.[0];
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
