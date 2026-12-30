import {
  Plugin,
  MarkdownView,
  AbstractInputSuggest,
  PluginSettingTab,
  Setting,
  Notice,
  normalizePath,
} from 'obsidian';
import { hint } from './tooltip.js';
import { registerActions } from './actions.js';
import { Library } from './library.js';
import { el, report } from './ui.js';
import { fundingUrl } from '../manifest.json';
import { ReadingSession } from './reader.js';
import { LIST, ARTICLE, QueueView, ArticleView } from './list.js';
import {
  queue,
  updateQueue,
  mostRecent,
  readSettings,
  writeSettings,
  belongs,
  label,
  validKey,
} from './notes.js';

const VIEW = 'rock-paper-reader';
export default class RockPaperReader extends Plugin {
  async onload() {
    this.cfg = readSettings(await this.loadData());
    this.local = this.app.loadLocalStorage(VIEW) || {};
    this.library = new Library(this.app.vault, this.app.metadataCache);
    this.undoNotices = new Set();
    this.register(() => this.dismissUndos());
    this.rows = [];
    this.loading = 0;
    this.registerView(LIST, (leaf) => new QueueView(leaf, this));
    this.registerView(ARTICLE, (leaf) => new ArticleView(leaf, this));
    this.openingPanes = new Map();
    this.contexts = new WeakMap();
    this.previews = new WeakMap();
    this.registerMarkdownPostProcessor((el, ctx) => {
      if (ctx.sourcePath?.startsWith(this.cfg.folder + '/'))
        this.contexts.set(el, ctx);
    });
    this.addSettingTab(new Preferences(this.app, this));
    this.addCommand({
      id: 'open',
      name: 'Show Queue',
      callback: () => this.showPane(LIST).catch(report),
    });
    this.addCommand({
      id: 'article',
      name: 'Show Article',
      callback: () => this.showPane(ARTICLE).catch(report),
    });
    this.addCommand({
      id: 'continue',
      name: 'Continue Reading',
      callback: () => this.open('continue'),
    });
    this.addCommand({
      id: 'read',
      name: 'Read Current Note',
      checkCallback: (checking) => {
        const f = this.app.workspace.getActiveFile();
        if (!belongs(f, this.cfg)) return false;
        if (!checking) this.open('note', f);
        return true;
      },
    });
    registerActions(this);
    const ribbonLabel = 'Rock Paper Reader — Show Queue';
    const ribbon = this.addRibbonIcon('book-open-text', ribbonLabel, () =>
      this.showPane(LIST).catch(report),
    );
    hint(ribbon, ribbonLabel);
    this.registerObsidianProtocolHandler(VIEW, (params) =>
      this.open(
        params.action === 'continue' || params.resume === '1'
          ? 'continue'
          : 'list',
      ),
    );
    this.registerEvent(
      this.app.workspace.on('file-menu', (menu, file) => {
        if (belongs(file, this.cfg))
          menu.addItem((i) =>
            i
              .setTitle('Read in Rock Paper Reader')
              .setIcon('book-open')
              .onClick(() => this.open('note', file)),
          );
      }),
    );
    this.fileChanged = (name, file, old) => {
      if (
        !file.path.startsWith(this.cfg.folder + '/') &&
        !old?.startsWith(this.cfg.folder + '/') &&
        old !== this.cfg.folder &&
        file.path !== this.cfg.folder
      )
        return;
      const folder = !!file.children;
      if (!folder && !belongs(file, this.cfg) && !old?.endsWith('.md')) return;
      this.library.invalidate(
        file,
        folder,
        name === 'delete' || !belongs(file, this.cfg),
      );
      const pane = this.article();
      if (pane?.articleFile === file) pane.articleStamp = null;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        if (!this.reader && this.library.changed.has(this.currentFile()))
          this.observe();
        this.refreshViews(false);
      }, 200);
    };
    for (const name of ['modify', 'create', 'delete', 'rename'])
      this.registerEvent(
        this.app.vault.on(name, (file, old) =>
          this.fileChanged(name, file, old),
        ),
      );
    this.register(() => clearTimeout(this.timer));
    const cache = this.app.metadataCache;
    if (cache?.on)
      this.registerEvent(
        cache.on('changed', (file, _data, metadata) => {
          const entry = this.library.rows.get(file);
          if (!entry?.partial) return;
          const meta = metadata?.frontmatter;
          if (
            meta?.type !== 'clipping' ||
            meta[this.cfg.property] !== entry.row.status
          )
            this.fileChanged('modify', file);
        }),
      );
    const ws = this.app.workspace;
    this.call = 0;
    this.observe = () => {
      if (this.opening || this.closed) return;
      clearTimeout(this.observeTimer);
      this.observeTimer = setTimeout(() => this.syncView().catch(report), 20);
    };
    for (const name of ['file-open', 'active-leaf-change', 'layout-change'])
      this.registerEvent(ws.on(name, this.observe));
    this.registerEvent(
      ws.on('active-leaf-change', (leaf) => {
        if (this.reader && leaf !== this.reader.leaf) this.reader.flush();
      }),
    );
    ws.onLayoutReady(this.observe);
    this.registerDomEvent(document, 'visibilitychange', () => {
      if (!document.hidden) this.refreshViews();
    });
    this.register(() => {
      this.closed = true;
      clearTimeout(this.observeTimer);
      this.call++;
    });
  }
  async detach() {
    const r = this.reader;
    if (!r) return;
    // The tracker is about to be disposed. Detaching the panel first would
    // build a second, margin-only index just to throw it away.
    const pane = this.article();
    if (pane?.trackedReader === r) pane.trackedReader = null;
    this.reader = null;
    this.removeChild(r);
    await r.serial;
  }
  async syncView(prepared) {
    const id = ++this.call;
    const ws = this.app.workspace;
    const leaf = this.readingLeaf();
    const v = leaf?.view;
    if (this.closed || this.opening) return;
    if (v instanceof MarkdownView && this.previews.get(v)?.file !== v.file)
      this.previews.delete(v);
    if (this.reader?.valid() && this.reader.view === v) return;
    await this.detach();
    if (id !== this.call || this.closed) return;
    const queuePane = this.list();
    if (
      !(v instanceof MarkdownView) ||
      v.getMode() !== 'preview' ||
      !belongs(v.file, this.cfg) ||
      leaf.getRoot() === ws.rightSplit ||
      leaf.getRoot() === ws.leftSplit
    ) {
      queuePane?.selectCurrent();
      this.article()?.updateArticle();
      return;
    }
    const file = v.file;
    // Opening the tab can take time. Invalidation clears active even for
    // same-size edits with identical timestamps, so check both identity and stamp.
    const request =
      prepared?.file === file &&
      this.library.active === prepared &&
      prepared.stamp === this.library.stamp(file)
        ? prepared
        : this.library.read(file, this.cfg);
    this.article()?.updateArticle(file, request);
    const { note, row } = await request;
    if (!note && id === this.call && !this.closed) queuePane?.selectCurrent();
    if (
      !note ||
      id !== this.call ||
      this.closed ||
      this.readingLeaf() !== leaf ||
      v.file !== file ||
      v.getMode() !== 'preview'
    )
      return;
    this.reader = this.addChild(new ReadingSession(this, v, note, row));
    queuePane?.selectCurrent(true);
    if (!queuePane && this.library.hasChanges()) this.refreshViews(false);
  }
  refreshViews(full = true) {
    if (this.list() || this.reader) this.reload(full).catch(report);
    else this.article()?.updateArticle();
  }
  async reload(full = true) {
    clearTimeout(this.timer);
    const n = ++this.loading;
    const library = this.library;
    const reader = this.reader;
    const file = reader?.session.row.file;
    const serial = reader?.serial;
    const activeChange =
      file &&
      !this.opening &&
      // Local saves publish the reader's own row. Only a different
      // revision needs to be loaded back into the open preview.
      (library.rows.get(file)?.row !== reader.session.row ||
        library.stamp(file) !== reader.stamp);
    const missing =
      activeChange &&
      (!belongs(file, this.cfg) ||
        (this.app.vault.getFileByPath &&
          this.app.vault.getFileByPath(file.path) !== file));
    const active =
      activeChange && !missing && reader.valid()
        ? library.read(file, this.cfg)
        : null;
    if (!missing) this.article()?.updateArticle(file, active);
    const [record] = await Promise.all([
      active,
      library.refresh(this.cfg, full),
    ]);
    if (
      !this.closed &&
      n === this.loading &&
      activeChange &&
      reader === this.reader &&
      reader.serial === serial &&
      !this.opening
    ) {
      if (missing || (active && !record?.note)) {
        reader.discardPosition();
        await this.detach();
      } else if (
        record &&
        reader.valid() &&
        record.stamp === library.stamp(file)
      ) {
        reader.acceptExternal(record);
      }
    }
    if (this.closed || n !== this.loading || library !== this.library) return;
    const list = this.list();
    const rebuild = this.lastLibrary !== library;
    const mount = this.renderedList !== list;
    this.lastLibrary = library;
    this.renderedList = list;
    const changed = library.changed;
    // Handle short bursts in place. For a bulk import one sort is cheaper
    // than repeatedly searching and inserting into the ordered queue.
    if (
      !rebuild &&
      changed.size <= Math.max(1, Math.log2(this.rows.length + 1))
    ) {
      let repaint = false;
      for (const file of changed) {
        const row = library.item(file, this.cfg, this.local);
        // Highlight and footnote writes keep the exact row already shown.
        if (!mount && row && list?.hasRow(row)) continue;
        repaint = true;
        const index = updateQueue(this.rows, file, row, this.cfg);
        if (!mount) list?.paintChange(file, index);
      }
      if (mount) list?.paintList();
      else if (list && repaint) {
        list.updateCount();
        list.selectCurrent();
      }
    } else {
      this.rows = queue(library.items(this.cfg, this.local), this.cfg);
      list?.paintList();
    }
    changed.clear();
  }
  get recent() {
    return mostRecent(this.rows, this.cfg);
  }
  list() {
    const v = this.app.workspace.getLeavesOfType(LIST)[0]?.view;
    return v instanceof QueueView && !v.disposed ? v : null;
  }
  article() {
    const v = this.app.workspace.getLeavesOfType(ARTICLE)[0]?.view;
    return v instanceof ArticleView && !v.disposed ? v : null;
  }
  // A sidebar can own focus at startup or after a plugin reload. Resolve the
  // same article for the reader and both panels without stealing focus.
  readingLeaf() {
    const ws = this.app.workspace;
    const active = ws.activeLeaf;
    const root = active?.getRoot();
    if (!active || (root !== ws.rightSplit && root !== ws.leftSplit))
      return active;
    return ws.getMostRecentLeaf?.(ws.rootSplit) ?? this.reader?.leaf;
  }
  currentFile() {
    const leaf = this.readingLeaf();
    const file = leaf?.view instanceof MarkdownView ? leaf.view.file : null;
    return belongs(file, this.cfg) ? file : null;
  }
  focusArticle() {
    const v = this.reader;
    if (!v || !v.page?.getClientRects().length) return;
    this.app.workspace.setActiveLeaf(v.leaf, { focus: true });
  }
  async showPane(type) {
    const ws = this.app.workspace;
    if (this.openingPanes.has(type)) return this.openingPanes.get(type);
    const open = async () => {
      const leaf = ws.getLeavesOfType(type)[0];
      if (leaf) await ws.revealLeaf(leaf);
      else
        await ws.ensureSideLeaf(type, 'right', {
          split: false,
          reveal: true,
          active: false,
        });
      if (type === LIST) this.list()?.selectCurrent(true);
      else this.article()?.updateArticle();
    };
    const pending = open().finally(() => this.openingPanes.delete(type));
    this.openingPanes.set(type, pending);
    return pending;
  }
  dismissUndos() {
    for (const dismiss of this.undoNotices) dismiss();
  }
  remember(file) {
    this.library.changed.add(file);
    this.app.saveLocalStorage(VIEW, this.local);
  }
  async configure(changes) {
    const updated = readSettings({ ...this.cfg, ...changes });
    await this.applySettings(updated, true);
  }
  async onExternalSettingsChange() {
    await this.applySettings(readSettings(await this.loadData()), false);
  }
  async applySettings(updated, save) {
    const old = this.cfg;
    const source =
      old.property !== updated.property || old.folder !== updated.folder;
    const membership = old.queueStatus !== updated.queueStatus;
    const progress =
      old.remember !== updated.remember || old.sync !== updated.sync;
    if (source || membership || progress) await this.reader?.flush();
    if (save) await this.saveData(writeSettings(updated));
    this.cfg = updated;
    if (!source && !membership && !progress && old.archive === updated.archive)
      return;
    this.dismissUndos();
    if (source) {
      this.library = new Library(this.app.vault, this.app.metadataCache);
      await this.detach();
      await this.syncView();
    } else {
      this.reader?.updateArchive();
      this.article()?.updateArchive();
      if (!membership && !progress) return;
      this.reader?.updateSubheader();
      this.reader?.stopRestore();
    }
    if (membership) {
      this.lastLibrary = null;
      this.library.promote(updated.queueStatus);
    }
    if (progress && !source && !membership) {
      // Only rows showing (or gaining) progress can change. Keep the active
      // preview, its scroll position and all event listeners intact.
      const list = this.list();
      for (let i = 0; i < this.rows.length; i++) {
        const previous = this.rows[i];
        const row = this.library.item(previous.file, this.cfg, this.local);
        if (!row || (!previous.progress && !row.progress)) continue;
        this.rows[i] = row;
        list?.updateVisibleRow(row);
      }
    }
    if (source || membership || this.library.hasChanges())
      await this.reload(false);
  }
  async open(mode = 'list', file, pane = false, returnPoint) {
    try {
      const ws = this.app.workspace;
      if (this.opening || this.closed) return;
      if (mode === 'list') return await this.showPane(LIST);
      this.opening = true;
      this.call++;
      clearTimeout(this.observeTimer);
      let record;
      try {
        if (mode === 'continue') {
          await this.reader?.flush();
          // Initial indexing, file events and foreground reconciliation keep
          // Queue current. Drain pending edits without walking the folder again.
          if (this.library.hasChanges()) await this.reload(false);
          const recent = this.recent;
          if (!recent) return await this.showPane(LIST);
          file = recent.file;
        }
        record =
          belongs(file, this.cfg) && (await this.library.read(file, this.cfg));
        if (this.closed) return;
        if (!record?.note)
          throw Error('Choose a note with type set to clipping.');
        if (
          !pane &&
          this.reader?.valid() &&
          this.reader.session.note === record.note
        ) {
          const reader = this.reader;
          const leaf = reader.leaf;
          await ws.revealLeaf(leaf);
          ws.setActiveLeaf(leaf, { focus: true });
          if (mode === 'continue' && reader.valid()) reader.resume();
          return true;
        }
        // Reuse a matching native tab or the previous unpinned reading tab.
        // Never replace an unrelated note or a tab the user has switched to Edit.
        const leaves = ws
          .getLeavesOfType('markdown')
          .filter(
            (l) =>
              l.getRoot() !== ws.rightSplit && l.getRoot() !== ws.leftSplit,
          );
        const current = ws.activeLeaf;
        let leaf = pane
          ? ws.getLeaf(pane)
          : leaves.includes(current) && current.view.file === file
            ? current
            : leaves.find(
                (l) =>
                  l.view instanceof MarkdownView &&
                  l.view.file === file &&
                  l.view.getMode() === 'preview',
              );
        const prev = this.reader?.leaf ?? this.lastLeaf;
        if (
          !leaf &&
          leaves.includes(prev) &&
          prev.view instanceof MarkdownView &&
          !prev.getViewState().pinned &&
          prev.view.getMode() === 'preview' &&
          (prev === this.reader?.leaf || prev.view.file === this.lastFile)
        )
          leaf = prev;
        if (!leaf) leaf = ws.getLeaf('tab');
        const existing =
          leaf.view instanceof MarkdownView &&
          leaf.view.file === file &&
          leaf.view.getMode() === 'preview' &&
          this.reader?.view !== leaf.view;
        await this.detach();
        if (this.closed) return;
        if (!existing)
          await leaf.openFile(file, {
            active: true,
            state: { mode: 'preview', source: false },
          });
        if (returnPoint) this.previews.set(leaf.view, { file, returnPoint });
        else if (mode === 'continue') this.previews.delete(leaf.view);
        if (leaf.view.getMode() !== 'preview') {
          const state = leaf.getViewState();
          await leaf.setViewState({
            ...state,
            active: true,
            state: { ...state.state, mode: 'preview', source: false },
          });
        }
        await ws.revealLeaf(leaf);
        ws.setActiveLeaf(leaf, { focus: true });
        this.lastLeaf = leaf;
        this.lastFile = file;
        return true;
      } finally {
        this.opening = false;
        await this.syncView(record);
      }
    } catch (e) {
      report(e);
    }
  }
}
class FolderSuggest extends AbstractInputSuggest {
  constructor(app, input) {
    super(app, input);
    this.folderInput = input;
    this.vault = app.vault;
    this.limit = 12;
    // Reuse a single folder snapshot for each typing session.
    input.addEventListener('blur', () => {
      this.folders = null;
    });
  }
  getSuggestions(value) {
    const query = value.trim().toLowerCase();
    const matches = [];
    this.folders ??= this.vault.getAllFolders(false);
    for (const folder of this.folders) {
      if (folder.path.toLowerCase().includes(query)) matches.push(folder);
      if (matches.length === this.limit) break;
    }
    return matches;
  }
  renderSuggestion(folder, el) {
    el.textContent = folder.path;
    hint(el, folder.path);
  }
  selectSuggestion(folder) {
    this.setValue(folder.path);
    this.close();
    this.folderInput.blur();
  }
}
class Preferences extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  hide() {
    this.suggest?.close();
    this.suggest = null;
  }
  display() {
    this.hide();
    const root = this.containerEl;
    const plugin = this.plugin;
    const cfg = plugin.cfg;
    const validFolder = (path) =>
      path &&
      normalizePath(path) === path &&
      !!this.app.vault.getAbstractFileByPath(path)?.children;
    root.empty();
    const main = root.createDiv();
    const save = async (changes, control) => {
      const focus = control && root.ownerDocument.activeElement === control;
      try {
        await plugin.configure(changes);
      } catch (e) {
        report(e);
      }
      if (!root.isConnected || !root.contains(main)) return;
      const restore =
        focus && root.ownerDocument.activeElement === control
          ? control.dataset.choice
          : null;
      this.focusChoice = restore;
      this.display();
    };

    plugin.library
      .statusCounts(cfg)
      .then((counts) => {
        if (!main.isConnected) return;
        const count = counts.get(cfg.queueStatus) ?? 0;
        const statuses = [
          ...new Set(
            [cfg.queueStatus, cfg.archive, ...counts.keys()].filter(Boolean),
          ),
        ].sort();
        const names = new Map();
        for (const value of statuses) {
          const name = label(value);
          names.set(name, (names.get(name) ?? 0) + 1);
        }
        const nameOf = (v) => (names.get(label(v)) > 1 ? v : label(v));
        const choice = (key, name, desc, value, options, change) => {
          new Setting(main)
            .setName(name)
            .setDesc(desc)
            .addDropdown((d) => {
              const input = d.selectEl;
              input.dataset.choice = key;
              hint(input, name);
              for (const [id, title] of options) d.addOption(id, title);
              d.setValue(value).onChange((v) => save(change(v), input));
              if (this.focusChoice === key) {
                this.focusChoice = null;
                input.focus({ preventScroll: true });
              }
            });
        };
        const queueOptions = statuses
          .filter((v) => v !== cfg.archive)
          .map((v) => [v, nameOf(v)]);
        if (!cfg.queueStatus) queueOptions.unshift(['', 'Choose a status']);
        const queueDesc =
          (!counts.size && plugin.library.setupHint(cfg)) ||
          (!cfg.queueStatus
            ? 'Choose the status your Web Clipper template assigns to new articles.'
            : count +
              (count === 1 ? ' article in ' : ' articles in ') +
              cfg.folder +
              (count === 1 ? ' has this status.' : ' have this status.'));
        choice(
          'queue',
          'Show in Queue',
          queueDesc,
          cfg.queueStatus,
          queueOptions,
          (v) => ({ queueStatus: v }),
        );
        choice(
          'archive',
          'When I archive',
          cfg.archive
            ? 'Clears reading progress and opens the next article. Your clipping, highlights and footnotes stay in the vault.'
            : 'Choose a status to enable the Archive button and shortcut.',
          cfg.archive,
          [
            ['', 'Hide Archive'],
            ...statuses
              .filter((v) => v !== cfg.queueStatus)
              .map((v) => [v, 'Mark as ' + nameOf(v)]),
          ],
          (v) => ({ archive: v }),
        );
        const mode = !cfg.remember ? 'off' : cfg.sync ? 'sync' : 'local';
        const descriptions = {
          sync: 'Saves your place in the note. Sync your vault to resume on another device.',
          local:
            'Saves your place here without changing the progress in your notes.',
          off: 'Stops saving and restoring your place. Keeps any progress already saved.',
        };
        choice(
          'progress',
          'Remember my place',
          descriptions[mode],
          mode,
          [
            ['sync', 'Across devices'],
            ['local', 'On this device'],
            ['off', 'Off'],
          ],
          (v) =>
            v === 'off'
              ? { remember: false }
              : { remember: true, sync: v === 'sync' },
        );
      })
      .catch(report);

    const field = (title, key, desc, validate, message) =>
      new Setting(root)
        .setName(title)
        .setDesc(desc)
        .addText((t) => {
          t.setValue(cfg[key]);
          hint(t.inputEl, title);
          if (key === 'folder')
            this.suggest = new FolderSuggest(this.app, t.inputEl);
          t.inputEl.onblur = () => {
            const value = t.getValue().trim();
            if (value === cfg[key] || !main.isConnected) return;
            if (!validate(value)) {
              new Notice(message);
              t.setValue(cfg[key]);
              return;
            }
            save({ [key]: value, queueStatus: '', archive: '' });
          };
          t.inputEl.onkeydown = (e) => {
            if (e.defaultPrevented) return;
            if (e.key === 'Enter') t.inputEl.blur();
            if (e.key === 'Escape') {
              e.stopPropagation();
              t.setValue(cfg[key]);
              t.inputEl.blur();
            }
          };
        });
    field(
      'Clippings folder',
      'folder',
      'Where Web Clipper saves articles, including subfolders. Changing folders resets both status choices.',
      validFolder,
      'Enter a folder path in this vault.',
    );
    field(
      'Status property',
      'property',
      'The property your template uses for status. Changing it resets both status choices.',
      validKey,
      'Enter a valid property name for the article status.',
    );

    const footer = el(root, 'p', 'setting-item-description');
    const support = el(footer, 'a', 'external-link', 'Buy me a cuppa');
    support.href = fundingUrl;
    hint(support, 'Buy me a cuppa');
    support.target = '_blank';
    support.rel = 'noopener noreferrer';
  }
}
