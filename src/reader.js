import { neighbor, readerKey } from './actions.js';
import { Component, Platform } from 'obsidian';
import { offerUndo } from './undo.js';
import {
  guard,
  patchNote,
  progressPatch,
  sameReadingState,
  reuseBody,
  progressBase,
  summary,
  archivePatch,
  inQueue,
  canArchive,
  marked,
  readProgress,
  remainingTime,
  belongs,
} from './notes.js';
import {
  capture,
  sample,
  encodePosition,
  restore,
  lineMap,
  furthest,
} from './position.js';
import { planHighlight, selectedPassage } from './highlights.js';
import {
  el,
  button,
  report,
  copyButton,
  sourceLink,
  finishButtons,
} from './ui.js';
import { displayDate } from './article.js';
import { DeleteClipping } from './delete.js';

// A temporary set of commands and listeners on a native Markdown preview.
// Obsidian owns its file, content, layout, history and edit/read switching.
export class ReadingSession extends Component {
  constructor(p, view, note, row) {
    super();
    this.p = p;
    this.app = p.app;
    this.view = view;
    this.leaf = view.leaf;
    this.session = {
      row,
      note,
      map: lineMap(note),
    };
    this.stamp = p.library.stamp(row.file);
    this.serial = Promise.resolve();
    this.doc = view.contentEl.ownerDocument;
    this.win = this.doc.defaultView;
    this.preview = view.previewMode;
    this.page =
      view.contentEl.querySelector(
        '.markdown-reading-view .markdown-preview-view',
      ) ||
      view.contentEl.querySelector('.markdown-preview-view') ||
      this.preview.containerEl;
    this.body = this.page;
  }
  valid() {
    return (
      !this.disposed &&
      this.leaf.view === this.view &&
      this.view.file === this.session.row.file &&
      this.view.getMode() === 'preview' &&
      belongs(this.view.file, this.p.cfg)
    );
  }
  onload() {
    const s = this.session;
    const root = this.view.contentEl;
    const previous = this.p.previews.get(this.view);
    const returning =
      previous?.file === s.row.file && previous.page === this.page;
    // Hiding Properties can also shift a reused preview when switching back.
    const top =
      returning && this.page.clientHeight ? this.page.scrollTop : null;
    root.classList.add('rpr-reader-host');
    this.page.classList.add('rpr-reading');
    // Reading view writes half a viewport of inline padding on every resize.
    // Opt out only while this clipping owns the native preview.
    const renderer = this.preview.renderer;
    if (
      renderer?.previewEl === this.page &&
      renderer.addBottomPadding === true &&
      typeof renderer.onResize === 'function'
    ) {
      renderer.addBottomPadding = false;
      this.register(() => {
        renderer.addBottomPadding = true;
        if (renderer.previewEl === this.page && this.page.isConnected)
          renderer.onResize();
      });
      renderer.onResize();
    }
    this.contentEl = el(root, 'div', 'rpr rpr-tools');
    this.tip = el(this.contentEl, 'div', 'rpr-tip');
    this.tip.hidden = true;
    this.registerDomEvent(this.doc, 'keydown', (e) => this.keys(e), true);
    this.registerDomEvent(this.doc, 'visibilitychange', () => {
      if (this.doc.hidden) {
        this.tip.hidden = true;
        this.background = true;
        this.flush();
      } else {
        this.foregroundAt = Date.now();
        this.background = false;
        if (this.resumeOnReturn) {
          this.resumeOnReturn = false;
          this.resume();
        }
      }
    });
    const checkpoint = () => this.flush();
    this.registerDomEvent(this.win, 'blur', checkpoint);
    this.registerDomEvent(this.win, 'pagehide', checkpoint);
    this.registerDomEvent(this.win, 'pageshow', (e) => {
      if (e.persisted) this.p.refreshViews();
    });
    this.registerDomEvent(this.doc, 'freeze', checkpoint);
    this.registerDomEvent(
      this.doc,
      'pointerdown',
      (e) => {
        if (!this.tip.contains(e.target)) this.tip.hidden = true;
        this.selecting = this.body.contains(e.target);
        if (this.selecting) this.interact();
      },
      true,
    );
    this.registerDomEvent(this.doc, 'pointerup', () => {
      if (this.selecting) {
        this.selecting = false;
        this.offerSoon();
      }
    });
    const settle = () => {
      this.selecting = false;
      this.offerSoon();
    };
    this.registerDomEvent(this.doc, 'pointercancel', settle);
    if (Platform.isMobile)
      this.registerDomEvent(this.body, 'touchend', settle, { passive: true });
    this.registerDomEvent(this.doc, 'selectionchange', () => {
      if (!this.selecting) this.offerSoon();
    });
    this.tip.onmousedown = (e) => e.preventDefault();
    this.tip.onpointerdown = () => clearTimeout(this.offerTimer);
    this.registerDomEvent(
      this.body,
      'click',
      (e) => {
        const mark = e.target.closest('mark');
        if (
          !mark ||
          mark.closest('.internal-embed,.metadata-container') ||
          !this.valid() ||
          this.range()
        )
          return;
        e.preventDefault();
        const r = this.doc.createRange();
        r.selectNodeContents(mark);
        try {
          this.offer(
            r,
            selectedPassage(
              this.body,
              r,
              s.note,
              this.p.contexts,
              s.row.file.path,
            ),
          );
        } catch (error) {
          report(error);
        }
      },
      true,
    );
    for (const name of ['wheel', 'touchmove'])
      this.registerDomEvent(
        this.doc,
        name,
        (e) => {
          if (this.page.contains(e.target)) this.interact();
        },
        { capture: true, passive: true },
      );
    this.registerDomEvent(
      this.page,
      'scroll',
      () => {
        this.passages?.schedule();
        if (!this.tip.hidden) this.tip.hidden = true;
        if (
          !this.valid() ||
          this.doc.hidden ||
          this.app.workspace.activeLeaf !== this.leaf
        )
          return;
        const height = this.page.clientHeight;
        if (!height) return;
        const top = this.page.scrollTop;
        const delta = Math.abs(top - s.top);
        if (delta < 3) return;
        s.top = top;
        // Scrollbar, accessibility and momentum scrolling may deliver no
        // wheel event. Ignore initial layout and programmatic restoration.
        if (
          !s.intent &&
          (Date.now() < s.readyAt ||
            delta < 12 ||
            s.width !== this.page.clientWidth)
        ) {
          s.width = this.page.clientWidth;
          return;
        }
        this.engaged = true;
        if (
          !this.p.cfg.remember ||
          !inQueue(s.row, this.p.cfg) ||
          this.progress?.percent === 100
        )
          return;
        s.intent = true;
        // Snapshot while the leaf is still mounted. A close/file switch can
        // replace the preview before the debounced write is due.
        const point = sample(this.page, this.preview, s.map, top, height);
        // Even a scroll to zero should cancel any in-flight viewport restore.
        s.pending = furthest(s.pending, point, s.map) ?? point;
        clearTimeout(this.quiet);
        this.quiet = setTimeout(
          () => this.flush(),
          Platform.isMobile ? 1200 : 2400,
        );
        this.checkpoint ??= setTimeout(
          () => this.flush(),
          Platform.isMobile ? 8000 : 15000,
        );
      },
      { passive: true },
    );
    const observer = new this.win.ResizeObserver(() => {
      this.passages?.schedule();
      if (
        s.width !== this.page.clientWidth ||
        s.height !== this.page.clientHeight
      ) {
        s.width = this.page.clientWidth;
        s.height = this.page.clientHeight;
        s.intent = false;
        s.readyAt = Date.now() + 600;
      }
    });
    observer.observe(this.page);
    this.register(() => observer.disconnect());
    this.previewObserver = new this.win.MutationObserver((records) => {
      // Updating minutes left or attaching our own controls cannot change
      // the correspondence between native marks and saved passages.
      if (
        records.every(
          ({ target, addedNodes, removedNodes }) =>
            this.subheader.contains(target) ||
            this.footer?.contains(target) ||
            (!removedNodes.length &&
              addedNodes.length === 1 &&
              (addedNodes[0] === this.subheader ||
                addedNodes[0] === this.footer)),
        )
      )
        return;
      this.attachExtras();
      this.passages?.invalidate();
    });
    this.subheader = this.doc.createElement('div');
    this.subheader.className = 'rpr rpr-subheader';
    this.updateSubheader();
    this.watchPreview();
    this.attachExtras();
    this.updateArchive();
    this.p.previews.set(this.view, { file: s.row.file, page: this.page });
    if (top !== null && this.page.scrollTop !== top) this.page.scrollTop = top;
    if (previous?.returnPoint && previous.file === s.row.file)
      this.restoreSoon(previous.returnPoint);
    else this.resume(!returning);
  }
  get progress() {
    const { row } = this.session;
    return this.p.cfg.sync
      ? row.progress
      : this.p.local.positions?.[row.file.path];
  }
  get savedPosition() {
    const { cfg } = this.p;
    if (cfg.remember && inQueue(this.session.row, cfg)) return this.progress;
  }
  updateSubheader() {
    const { row } = this.session;
    const previous = this.headerRow;
    if (
      !previous ||
      previous.author !== row.author ||
      previous.published !== row.published ||
      previous.url !== row.url
    ) {
      const header = this.subheader;
      header.replaceChildren();
      // Wrap between pairs first, so the estimate stays with its source.
      if (row.author || row.published) {
        const credit = el(header, 'div', 'rpr-info-pair');
        if (row.author) el(credit, 'span', 'rpr-byline', row.author);
        if (row.published)
          el(credit, 'span', 'rpr-published', displayDate(row.published, true));
      }
      const source = el(header, 'div', 'rpr-info-pair');
      if (row.site) sourceLink(source, row);
      this.readTime = el(source, 'span', 'rpr-read-time');
      this.headerRow = row;
    }
    const label =
      remainingTime(row.minutes, this.savedPosition?.percent) ||
      row.minutes + ' min read';
    if (this.readTime.textContent !== label) this.readTime.textContent = label;
  }
  // Reading view may replace either end of the preview as it scrolls.
  // Share one observer with the passage index.
  watchPreview(passages) {
    this.passages = passages;
    this.previewObserver.disconnect();
    if (!this.disposed)
      this.previewObserver.observe(this.page, {
        childList: true,
        subtree: true,
        characterData: !!passages,
      });
  }
  attachExtras() {
    if (!this.valid()) return;
    if (!this.page.contains(this.subheader)) {
      this.page
        .querySelector(':scope > .markdown-preview-sizer > .mod-header')
        ?.append(this.subheader);
    }
    if (this.archiveButton && !this.page.contains(this.footer)) {
      this.page
        .querySelector(':scope > .markdown-preview-sizer > .mod-footer')
        ?.prepend(this.footer);
    }
  }
  updateArchive() {
    if (!canArchive(this.session.row, this.p.cfg)) {
      if (!this.archiveButton) return;
      this.footer?.remove();
      this.archiveButton = null;
      return;
    }
    if (this.archiveButton) return;
    const footer = (this.footer = this.doc.createElement('div'));
    footer.className = 'rpr rpr-footer';
    this.archiveButton = finishButtons(
      footer,
      () => this.archive(),
      () => this.deleteClipping(),
    );
    this.attachExtras();
  }
  resume(apply = true) {
    const s = this.session;
    s.top = this.page.scrollTop;
    s.readyAt = Date.now() + 1000;
    s.width = this.page.clientWidth;
    s.height = this.page.clientHeight;
    const pos = this.savedPosition;
    if (apply && pos) this.restoreSoon(pos);
  }
  restoreSoon(pos) {
    const s = this.session;
    this.stopRestore();
    s.intent = false;
    s.readyAt = Date.now() + 1000;
    const apply = () => {
      if (!this.valid() || s.intent || !this.page.clientHeight) return;
      restore(this.page, this.preview, s.map, pos);
      s.top = this.page.scrollTop;
    };
    apply();
    this.restoreTimers = [120, 450].map((delay) => setTimeout(apply, delay));
  }
  stopRestore() {
    for (const t of this.restoreTimers ?? []) clearTimeout(t);
    this.restoreTimers = [];
  }
  interact() {
    this.engaged = true;
    this.foregroundAt = 0;
    this.resumeOnReturn = false;
    const s = this.session;
    if (!s.intent) {
      this.stopRestore();
      s.top = this.page.scrollTop;
    }
    s.intent = true;
  }
  onunload() {
    // Removing the reader class briefly brings back the properties block.
    // Prevent browser scroll anchoring from shifting a still-mounted tab.
    const top =
      this.valid() && this.page.clientHeight ? this.page.scrollTop : null;
    this.disposed = true;
    clearTimeout(this.offerTimer);
    this.stopRestore();
    this.previewObserver.disconnect();
    this.confirmation?.close();
    this.subheader?.remove();
    this.footer?.remove();
    this.view.contentEl.classList.remove('rpr-reader-host');
    this.contentEl.remove();
    this.page.classList.remove('rpr-reading');
    if (top !== null && this.page.scrollTop !== top) this.page.scrollTop = top;
    this.flush();
  }
  discardPosition() {
    clearTimeout(this.quiet);
    clearTimeout(this.checkpoint);
    this.checkpoint = null;
    this.session.pending = null;
  }
  acceptExternal({ note, row, stamp }) {
    const s = this.session;
    this.stamp = stamp;
    if (s.note.raw === note.raw) {
      s.note = note;
      s.row = row;
      return;
    }
    const bodyChanged = s.note.body !== note.body;
    const conflicting = !sameReadingState(s.note, note, this.p.cfg);
    const newer = row.progress && row.progress.at > (s.row.progress?.at ?? 0);
    const reading = s.intent || !!s.pending || !!this.range();
    if (conflicting) {
      this.stopRestore();
      this.discardPosition();
    }
    if (bodyChanged) {
      this.tip.hidden = true;
      s.map = lineMap(note);
    } else {
      reuseBody(s.note, note);
      s.map.header = note.header;
    }
    s.note = note;
    s.row = row;
    this.passages?.invalidate();
    this.updateSubheader();
    this.updateArchive();
    s.top = this.page.scrollTop;
    s.readyAt = Date.now() + 600;
    s.intent = false;
    if (
      this.p.cfg.remember &&
      this.p.cfg.sync &&
      inQueue(row, this.p.cfg) &&
      newer
    ) {
      if (this.doc.hidden || this.background) this.resumeOnReturn = true;
      else if (!reading || Date.now() - this.foregroundAt < 5000)
        this.restoreSoon(row.progress);
    }
  }
  write(s, change, progress) {
    const work = this.serial.then(async () => {
      // Blur, visibility and checkpoint events can race an earlier commit.
      // Compare against the last successful write once it has actually finished.
      if (progress) {
        progress = furthest(s.row.progress, progress, s.map);
        if (!inQueue(s.row, this.p.cfg) || progress === s.row.progress)
          return false;
      }
      if (!belongs(s.row.file, this.p.cfg))
        throw Error('This clipping moved outside the reading folder.');
      let updated, base;
      const raw = await this.app.vault.process(s.row.file, (current) => {
        try {
          base = progress ? progressBase(current, s.note, this.p.cfg) : s.note;
          guard(current, base.raw);
        } catch (error) {
          // Let the vault transaction finish before reading the new revision.
          if (!this.p.closed) this.p.fileChanged('modify', s.row.file);
          throw error;
        }
        updated = change(base, progress);
        return updated.raw;
      });
      guard(raw, updated.raw);
      const rebased = base !== s.note;
      const sameBody = updated.body === s.note.body;
      s.note = updated;
      if (!sameBody) s.map = lineMap(updated);
      else if (s.map.header !== updated.header) {
        s.map.header = updated.header;
        this.passages?.invalidate();
      }
      // Our guarded edits only change progress, status or == delimiters.
      // They preserve the source, title, dates and word count.
      if (rebased)
        s.row = summary(s.row.file, updated, this.p.cfg, s.row.minutes);
      else if (sameBody)
        s.row = {
          ...s.row,
          status: updated.meta[this.p.cfg.property],
          progress: readProgress(updated.meta),
        };
      const record = this.p.library.saved(s.row.file, updated, s.row);
      this.stamp = record.stamp;
      if (!this.p.closed && this.valid()) {
        if (sameBody) this.updateSubheader();
        this.p.article()?.acceptSave(record, sameBody && !rebased);
      }
      return true;
    });
    this.serial = work.catch(() => {});
    return work;
  }
  takePosition() {
    clearTimeout(this.quiet);
    clearTimeout(this.checkpoint);
    this.checkpoint = null;
    const s = this.session,
      c = this.p.cfg,
      pending = s.pending;
    if (pending && c.remember && inQueue(s.row, c)) {
      // Preview virtualization may settle after the last scroll event.
      // Keep the viewport separate so writing YAML never skips ahead on a reread.
      const height =
        this.valid() &&
        this.page.isConnected &&
        this.app.workspace.activeLeaf === this.leaf &&
        !this.doc.hidden &&
        this.page.clientHeight;
      const viewport = height
        ? sample(this.page, this.preview, s.map, this.page.scrollTop, height)
        : pending;
      if (viewport !== pending) viewport.at = pending.at;
      s.pending = null;
      const saved = this.progress;
      const peak = furthest(pending, viewport, s.map);
      const point = encodePosition(peak, s.map);
      const pos = furthest(saved, point, s.map);
      return {
        pos: pos === saved ? undefined : pos,
        viewport:
          peak === viewport ||
          (peak.line !== undefined &&
            peak.line === viewport.line &&
            peak.percent === viewport.percent)
            ? point
            : encodePosition(viewport, s.map),
      };
    }
    return {};
  }
  async flush() {
    if (
      this.session.deleting ||
      ((this.session.archiving || this.confirmation) && this.valid())
    )
      return this.serial;
    const { pos, viewport } = this.takePosition(),
      s = this.session,
      c = this.p.cfg;
    if (pos) {
      if (!c.sync) {
        (this.p.local.positions ??= {})[s.row.file.path] = pos;
        this.p.remember(s.row.file);
        if (this.valid()) this.updateSubheader();
        this.p.refreshViews(false);
      } else {
        try {
          const previousHeader = s.map.header;
          const saved = await this.write(
            s,
            (n, point) => patchNote(n, progressPatch(point)),
            pos,
          );
          if (
            this.valid() &&
            saved &&
            previousHeader !== s.map.header &&
            !s.pending &&
            !s.busy &&
            !this.range()
          )
            this.restoreSoon(viewport);
        } catch (e) {
          report(e);
        }
      }
    }
    await this.serial;
  }
  async deleteClipping() {
    const s = this.session;
    if (!this.valid() || !this.archiveButton || s.busy) return;
    const { file } = s.row;
    const path = file.path;
    const { vault, fileManager } = this.app;
    s.busy = true;
    try {
      await this.serial;
      if (!this.valid() || this.p.currentFile() !== file) return;
      const snapshot = s.note.raw;
      const dialog = (this.confirmation = new DeleteClipping(this.app, path));
      dialog.open();
      if (!(await dialog.choice)) return;
      // A sync, rename, or tab switch may have happened during confirmation.
      s.deleting = true;
      await this.serial;
      const verifyTarget = () => {
        if (
          !this.valid() ||
          this.p.closed ||
          this.p.currentFile() !== file ||
          file.path !== path ||
          vault.getFileByPath(path) !== file ||
          !canArchive(s.row, this.p.cfg) ||
          s.note.raw !== snapshot
        )
          throw Error('The clipping changed. Nothing was deleted.');
      };
      verifyTarget();
      guard(await vault.read(file), snapshot);
      verifyTarget();
      if (!(await fileManager.trashFile(file)))
        throw Error('Obsidian could not delete the clipping.');
      this.discardPosition();
      if (this.p.local.positions?.[path]) {
        delete this.p.local.positions[path];
        this.p.remember(file);
      }
      if (!this.p.closed) await this.p.reload(false);
    } finally {
      this.confirmation = null;
      s.busy = s.deleting = false;
      if (s.pending && this.valid()) await this.flush();
    }
  }
  async archive() {
    const s = this.session;
    if (!this.valid() || !this.archiveButton || s.busy) return;
    s.busy = s.archiving = true;
    const next =
      neighbor(this.p.rows, s.row.file, 1) ??
      neighbor(this.p.rows, s.row.file, -1);
    let undo;
    try {
      await this.serial;
      if (!this.valid()) return;
      const changes = archivePatch(s.row, this.p.cfg);
      const { file, title } = s.row;
      const path = file.path;
      const { pos, viewport } = this.takePosition();
      // Keep an ephemeral return point even if progress saving is off.
      const place = viewport ?? capture(this.page, this.preview, s.map);
      const local =
        !this.p.cfg.sync && pos ? pos : this.p.local.positions?.[path];
      const before = s.note;
      const minutes = s.row.minutes;
      const pending = pos && this.p.cfg.sync ? pos : null;
      try {
        // Defer preparing the previous position until Undo is actually used.
        await this.write(s, (n) => patchNote(n, changes));
      } catch (error) {
        if (pos && !s.pending) s.pending = pos;
        throw error;
      }
      s.pending = null;
      undo = {
        file,
        path,
        title,
        before,
        after: s.note.raw,
        local,
        place,
        pending,
        minutes,
      };
      if (this.p.local.positions?.[path]) {
        delete this.p.local.positions[s.row.file.path];
        this.p.remember(s.row.file);
      }
      if (!this.valid()) return;
      this.updateArchive();
      await this.p.reload(false);
      if (!this.valid() || this.app.workspace.activeLeaf !== this.leaf) return;
      const row = this.p.rows.find((a) => a.file === next) ?? this.p.rows[0];
      if (row && (await this.p.open('note', row.file))) {
        const opened = this.p.reader;
        if (opened?.view.file === row.file) undo.successor = opened;
      }
    } finally {
      s.busy = s.archiving = false;
      if (undo) offerUndo(this.p, this.doc, undo);
    }
  }
  range() {
    const sel = this.win.getSelection();
    if (!this.valid() || !sel?.rangeCount || sel.isCollapsed) return;
    const r = sel.getRangeAt(0).cloneRange();
    return this.body.contains(r.commonAncestorContainer) &&
      r.toString().trim() &&
      ![r.startContainer, r.endContainer].some((n) =>
        (n.nodeType === 3 ? n.parentElement : n).closest(
          '.mod-header,.mod-footer,.metadata-container,.internal-embed,.rpr',
        ),
      )
      ? r
      : null;
  }
  offerSoon() {
    clearTimeout(this.offerTimer);
    this.offerTimer = setTimeout(() => {
      const r = this.range();
      if (r && !this.selecting) this.offer(r, false);
      else if (!this.removing) this.tip.hidden = true;
    }, 100);
  }
  offer(r, passage) {
    const remove = !!passage;
    const source = this.session.note.body;
    const check = () => {
      if (!this.valid() || source !== this.session.note.body)
        throw Error('This passage changed. Select it again.');
    };
    const box = this.contentEl.getBoundingClientRect(),
      rect = r.getBoundingClientRect();
    const tip = this.tip;
    tip.replaceChildren();
    this.removing = remove;
    button(
      tip,
      remove ? 'x' : 'highlighter',
      remove ? 'Remove highlight' : 'Highlight',
      async () => {
        check();
        return this.mark(r, passage);
      },
    );
    if (remove)
      copyButton(tip, this.app, this.session.row, passage.text, check);
    // Always measure against the whole reading area, even after a menu near the edge.
    tip.style.left = '0px';
    tip.hidden = false;
    tip.style.left =
      Math.max(
        6,
        Math.min(
          box.width - tip.offsetWidth - 6,
          rect.left - box.left + rect.width / 2 - tip.offsetWidth / 2,
        ),
      ) + 'px';
    const gap = Platform.isMobile ? 24 : 9;
    const above = rect.top - box.top - tip.offsetHeight - gap;
    const below = rect.bottom - box.top + gap;
    const preferBelow =
      Platform.isMobile && !remove && below + tip.offsetHeight < box.height - 6;
    tip.style.top =
      Math.max(
        6,
        Math.min(
          box.height - tip.offsetHeight - 6,
          !preferBelow && above > 6 ? above : below,
        ),
      ) + 'px';
  }
  async mark(r, passage) {
    const remove = !!passage;
    const s = this.session;
    if (
      !this.valid() ||
      s.busy ||
      (!passage && (!r || !this.body.contains(r.commonAncestorContainer)))
    )
      return;
    s.busy = true;
    try {
      const ranges = passage
        ? [...passage.ranges].reverse()
        : planHighlight(
            this.body,
            r,
            s.note,
            this.p.contexts,
            s.row.file.path,
            remove,
          );
      const pos = capture(this.page, this.preview, s.map);
      this.tip.hidden = true;
      this.win.getSelection()?.removeAllRanges();
      await this.write(s, (n) => {
        const raw = marked(n, ranges, remove);
        return { ...n, raw, body: raw.slice(n.end) };
      });
      if (this.valid()) this.restoreSoon(pos);
    } finally {
      s.busy = false;
    }
  }
  keys(e) {
    if (
      this.app.workspace.activeLeaf !== this.leaf ||
      !this.valid() ||
      e.isComposing ||
      e.defaultPrevented ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      this.doc.querySelector('.modal-container,.menu:not(.rpr-menu)')
    )
      return;
    const target = e.target;
    if (
      !this.view.contentEl.contains(target) &&
      target !== this.doc.body &&
      !this.leaf.containerEl?.contains(target)
    )
      return;
    if (
      target.isContentEditable ||
      target.closest(
        'input,textarea,select,[role="textbox"],.cm-editor,.metadata-container',
      )
    )
      return;
    if (e.key.length === 1 && e.key !== ' ') {
      readerKey(this.p, e);
      return;
    }
    const key = e.key.toLowerCase();
    if (
      [
        ' ',
        'pagedown',
        'pageup',
        'arrowdown',
        'arrowup',
        'home',
        'end',
      ].includes(key)
    )
      this.interact();
    if (key === 'escape' && !this.tip.hidden) {
      e.preventDefault();
      e.stopPropagation();
      this.tip.hidden = true;
      this.win.getSelection()?.removeAllRanges();
    }
  }
}
