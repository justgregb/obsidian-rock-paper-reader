// Minimum Obsidian API surface for a disposable browser fixture.
window.module = { exports: {} };
class Component {
  load() {}
  unload() {}
  constructor() {
    this.cleanup = [];
  }
  register(f) {
    this.cleanup.push(f);
  }
  registerDomEvent(target, name, fn, opts) {
    target.addEventListener(name, fn, opts);
    this.register(() => target.removeEventListener(name, fn, opts));
  }
  registerEvent() {}
  addChild(c) {
    c.onload();
    return c;
  }
  removeChild(c) {
    c.onunload();
    c.cleanup.forEach((f) => f());
  }
}
const commands = {},
  events = {},
  notes = new Map(),
  files = [];
window.errors = [];
window.notices = [];
window.changes = [];
window.addEventListener('error', (e) => errors.push(e.message));
const config = {
  folder: 'Clippings',
  property: 'status',
  inbox: ['pending'],
  archive: 'done',
  remember: true,
  sync: true,
};
function addFile(title, created, status = 'pending', progress = '') {
  const f = {
    path: 'Clippings/' + title + '.md',
    basename: title,
    extension: 'md',
    stat: { mtime: 1, size: 3000 },
  };
  files.push(f);
  notes.set(
    f,
    '---\ntype: clipping\nstatus: ' +
      status +
      '\ncreated: ' +
      created +
      '\npublished: 2026-05-22\nauthor: Alex Rivers\nurl: https://example.org/books\n' +
      progress +
      '---\n' +
      'Walking the same path every day allows you to notice the small things.\n\n' +
      'The **same** [path](https://example.org/path) and the same path.\n\n' +
      Array.from(
        { length: 45 },
        (_, i) =>
          'Along the shore ' +
          i +
          ' we stop and wait. The water is still and the island across the narrows is just coming into focus. We walk until the light begins to fade.',
      ).join('\n\n'),
  );
  return f;
}
const file = addFile('A walk before sunset', '2026-12-11');
const next = addFile('The notebook', '2026-12-06');
const other = addFile('Quiet places', '2025-01-01', 'done');
const emitter = {
  on(name, fn) {
    (events[name] ??= []).push(fn);
  },
};
const vault = {
  ...emitter,
  getName: () => 'Sample',
  getMarkdownFiles: () => files,
  getFileByPath: (path) => files.find((f) => f.path === path) ?? null,
  getAllFolders: () =>
    ['Clippings', 'Shelf/Clippings', 'Other'].map((path) => ({ path })),
  getAbstractFileByPath: (p) =>
    p === config.folder ? { children: files } : null,
  cachedRead: async (f) => notes.get(f),
  read: async (f) => notes.get(f),
  process: async (f, fn) => {
    const result = fn(notes.get(f));
    notes.set(f, result);
    changes.push(f.path);
    if (leaf.view?.file === f) leaf.view.render();
    f.stat.mtime++;
    events.modify.forEach((cb) => cb(f));
    return result;
  },
};
// Synthetic Obsidian preview. Only this test host creates note DOM.
class MarkdownView {
  constructor(leaf) {
    this.leaf = leaf;
    this.contentEl = leaf.containerEl;
    this.contentEl.innerHTML =
      '<div class="markdown-reading-view"><div class="markdown-preview-view" tabindex="0"><div class="markdown-preview-sizer"></div></div></div>';
    const page = this.contentEl.querySelector('.markdown-preview-view');
    const y = () => page.getBoundingClientRect().top;
    const blocks = () => [...page.querySelectorAll('[data-lines]')];
    this.previewMode = {
      containerEl: page,
      renderer: {
        previewEl: page,
        addBottomPadding: true,
        onResize() {
          const height = this.addBottomPadding
            ? Math.round(page.clientHeight / 2)
            : 0;
          page.querySelector('.markdown-preview-sizer').style.paddingBottom =
            height + 'px';
        },
      },
      getScroll() {
        const b = blocks().find(
          (el) => el.getBoundingClientRect().bottom > y(),
        );
        if (!b) return 0;
        const r = b.getBoundingClientRect();
        return +b.dataset.lines + Math.max(0, (y() - r.top) / r.height);
      },
      applyScroll(line) {
        const b = blocks().find((el) => +el.dataset.lines === Math.floor(line));
        if (!b) return;
        const r = b.getBoundingClientRect();
        page.scrollTop += r.top - y() + (line % 1) * r.height;
      },
    };
  }
  getMode() {
    return this.mode;
  }
  render() {
    const sizer = this.contentEl.querySelector('.markdown-preview-sizer');
    const raw = notes.get(this.file);
    sizer.innerHTML =
      '<div class="mod-header"><div class="inline-title">' +
      this.file.basename +
      '</div><div class="metadata-container">Properties</div></div>';
    const lines = raw.split('\n');
    const definitions = new Map(),
      references = new Map();
    const skip = new Set();
    if (raw.includes('[^')) {
      for (let i = 0; i < lines.length; i++) {
        const match = /^\[\^([\w-]+)\]: (.*)$/.exec(lines[i]);
        if (!match) continue;
        skip.add(i);
        const parts = [match[2]];
        while (lines[i + 1]?.startsWith('    ')) {
          skip.add(++i);
          parts.push(lines[i].slice(4));
        }
        definitions.set(match[1], parts.join('\n'));
      }
    }
    for (let i = lines.indexOf('---', 1) + 1; i < lines.length; i++) {
      if (!lines[i] || skip.has(i)) continue;
      const block = sizer.appendChild(document.createElement('div'));
      block.dataset.lines = i;
      block.innerHTML =
        '<p>' +
        lines[i]
          .replace(/==(.+?)==/g, '<mark>$1</mark>')
          .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
          .replace(/\[(.+?)\]\((.*?)\)/g, '<a href="$2">$1</a>')
          .replace(/\[\^([\w-]+)\]/g, (source, id) => {
            if (!definitions.has(id)) return source;
            if (!references.has(id)) references.set(id, references.size + 1);
            const number = references.get(id);
            return `<sup class="footnote-ref"><a class="footnote-link" data-footref="${id}" href="#fn-${number}-test">${number}</a></sup>`;
          }) +
        '</p>';
      app.processSection(block, {
        sourcePath: this.file.path,
        getSectionInfo: () => ({ lineStart: i, lineEnd: i, text: raw }),
      });
    }
    if (references.size) {
      const section = sizer.appendChild(document.createElement('section'));
      section.className = 'footnotes';
      section.innerHTML = '<hr><ol></ol>';
      for (const [id, number] of references) {
        const li = section.lastElementChild.appendChild(
          document.createElement('li'),
        );
        li.id = li.dataset.footnoteId = 'fn-' + number + '-test';
        li.textContent = definitions.get(id);
      }
    }
    sizer.insertAdjacentHTML('beforeend', '<div class="mod-footer"></div>');
    this.previewMode.renderer.onResize();
  }
}
const views = new Map();
const Platform = {
  get isMobile() {
    return innerWidth < 500;
  },
};
const right = {
  collapsed: true,
  collapse() {
    this.collapsed = true;
    side.containerEl.hidden = details.containerEl.hidden = true;
  },
  expand(target = side) {
    this.collapsed = false;
    for (const l of [side, details]) l.containerEl.hidden = l !== target;
  },
};
function makeLeaf(root, containerEl) {
  return {
    containerEl,
    getRoot: () => root,
    detach() {
      this.view.onClose();
      this.view.cleanup.forEach((f) => f());
      this.view = null;
      this.type = null;
      this.containerEl.hidden = true;
    },
    async setViewState(state) {
      this.type = state.type;
      this.view = views.get(state.type)(this);
      await this.view.onOpen();
      await this.view.setState(state.state || {}, {});
    },
    getViewState() {
      return { type: this.type, state: { mode: this.view?.mode } };
    },
    async openFile(f, opts) {
      this.type = 'markdown';
      this.view ??= new MarkdownView(this);
      this.view.file = f;
      this.view.mode = opts.state.mode;
      this.view.render();
      this.view.previewMode.containerEl.scrollTop = 0;
      window.opened = f.path;
    },
  };
}
const leaf = makeLeaf(null, document.querySelector('.view-content'));
const side = makeLeaf(
  right,
  document.body.appendChild(document.createElement('div')),
);
const details = makeLeaf(
  right,
  document.body.appendChild(document.createElement('div')),
);
side.containerEl.className = details.containerEl.className = 'view-content';
right.collapse();
Object.defineProperty(window, 'reader', { get: () => plugin.reader });
const app = (window.app = {
  vault,
  fileManager: {
    async trashFile(target) {
      if (!notes.has(target)) throw Error('Wrong file');
      notes.delete(target);
      files.splice(files.indexOf(target), 1);
      events.delete.forEach((cb) => cb(target));
      if (leaf.view.file === target) {
        leaf.view.file = null;
        events['file-open'].forEach((cb) => cb(null));
      }
      return true;
    },
  },
  loadLocalStorage: () => ({}),
  saveLocalStorage() {},
  workspace: {
    async openLinkText(...args) {
      window.lastLink = args;
    },
    ...emitter,
    activeLeaf: leaf,
    onLayoutReady: (f) => f(),
    getActiveFile: () => other,
    rightSplit: right,
    getLeavesOfType: (type) =>
      [leaf, side, details].filter((l) => l.type === type),
    getMostRecentLeaf: () => leaf,
    async ensureSideLeaf(type, direction, opts) {
      if (direction !== 'right' || opts.split) throw Error('wrong dock');
      const target = type.endsWith('-article') ? details : side;
      if (!target.view) await target.setViewState({ type });
      if (opts.reveal) right.expand(target);
      return target;
    },
    setActiveLeaf(l) {
      this.activeLeaf = l;
      l.view?.previewMode?.containerEl.focus();
    },
    requestSaveLayout() {},
    getLeaf: (pane) => {
      window.lastRequestedPane = pane;
      return leaf;
    },
    revealLeaf: async (target) => {
      if (target !== leaf) right.expand(target);
    },
  },
  metadataCache: {
    getFirstLinkpathDest: () => null,
    fileToLinktext: (file) => file.basename,
  },
});
class Plugin extends Component {
  app = app;
  async loadData() {
    return config;
  }
  async saveData(data) {
    Object.assign(config, data);
  }
  registerMarkdownPostProcessor(fn) {
    app.processSection = fn;
  }
  registerView(id, f) {
    views.set(id, f);
  }
  addCommand(c) {
    commands[c.id] = c;
  }
  addRibbonIcon() {
    return document.createElement('button');
  }
  registerObsidianProtocolHandler(k, fn) {
    app.protocol = fn;
  }
  addSettingTab(t) {
    app.tab = t;
  }
}
class ItemView extends Component {
  async setState() {}
  constructor(leaf) {
    super();
    this.leaf = leaf;
    this.app = app;
    this.contentEl = leaf.containerEl;
  }
}
window.require = (name) => ({
  Plugin,
  ItemView,
  Component,
  MarkdownView,
  MarkdownRenderer: {
    async render(app, text, container, path) {
      if (window.testRender) return window.testRender(text, container, path);
      if (
        text !== '**Read** [[The notebook#Quotes|my notes]]' ||
        path !== file.path
      )
        throw Error('Unexpected render');
      container.innerHTML =
        '<p><strong>Read</strong> <a class="internal-link" data-href="The notebook#Quotes">my notes</a></p>';
    },
  },
  Platform,
  Keymap: {
    isModEvent: (e) =>
      e.metaKey || e.ctrlKey || e.button === 1 ? 'tab' : false,
  },
  Menu: class {
    root = document.createElement('div');
    addItem(build) {
      const button = this.root.appendChild(document.createElement('button'));
      build({
        setTitle(title) {
          button.textContent = title;
          return this;
        },
        setIcon(name) {
          button.dataset.icon = name;
          return this;
        },
        onClick(run) {
          button.onclick = () => {
            this.root.remove();
            run();
          };
        },
        root: this.root,
      });
      return this;
    }
    addSeparator() {
      return this;
    }
    showAtPosition() {
      this.root.className = 'menu';
      this.root.style.cssText =
        'background:white;position:fixed;inset:0 auto auto 0;z-index:100;display:grid';
      document.body.append(this.root);
    }
  },
  Modal: class {
    open() {
      const root = (this.root = document.body.appendChild(
        document.createElement('div'),
      ));
      root.className = 'modal-container';
      root.style.cssText =
        'background:white;position:fixed;inset:0;z-index:100';
      this.titleEl = root.appendChild(document.createElement('h2'));
      this.contentEl = root.appendChild(document.createElement('div'));
      this.onOpen();
    }
    close() {
      this.root.remove();
      this.onClose();
    }
  },
  Notice: class {
    constructor(m, duration) {
      if (typeof m === 'string') notices.push(m);
      else {
        this.el = document.body.appendChild(document.createElement('div'));
        this.el.style.cssText =
          'position:fixed;bottom:5px;left:1px;z-index:200;background:#555;color:white';
        this.el.dataset.duration = duration;
        this.el.append(m);
      }
    }
    hide() {
      this.el?.remove();
    }
  },
  AbstractInputSuggest: class {
    constructor(app, field) {
      this.field = field;
    }
    setValue(value) {
      this.field.value = value;
    }
    close() {}
  },
  PluginSettingTab: class {
    constructor(app) {
      this.app = app;
      const root = (this.containerEl = document.createElement('section'));
      root.empty = () => root.replaceChildren();
      root.createDiv = () => root.appendChild(document.createElement('div'));
    }
  },
  Setting: class {
    constructor(el) {
      this.el = el.appendChild(document.createElement('label'));
    }
    setName(name) {
      this.el.dataset.name = name;
      this.el.textContent = name;
      return this;
    }
    setHeading() {
      return this;
    }
    setDesc(desc) {
      this.el.title = desc;
      return this;
    }
    addText(setup) {
      const field = this.el.appendChild(document.createElement('input'));
      setup({
        inputEl: field,
        setValue(v) {
          field.value = v;
          return this;
        },
        getValue() {
          return field.value;
        },
      });
      return this;
    }
    addDropdown(setup) {
      const select = this.el.appendChild(document.createElement('select'));
      setup({
        selectEl: select,
        addOption(value, name) {
          select.add(new Option(name, value));
        },
        setValue(value) {
          select.value = value;
          return this;
        },
        onChange(fn) {
          select.onchange = () => fn(select.value);
          return this;
        },
      });
      return this;
    }
  },
  setTooltip: (el, label, options) => {
    el.setAttribute('aria-label', label);
    el.setAttribute('data-tooltip-classes', options.classes.join(' '));
    el.setAttribute('data-tooltip-delay', options.delay);
    el.setAttribute('data-tooltip-position', options.placement);
    el.setAttribute('data-tooltip-gap', options.gap);
    el.testTooltip = { label, ...options };
  },
  setIcon: (el, i) => (el.innerHTML = '<svg data-i="' + i + '"></svg>'),
  normalizePath: (p) => p,
});
window.start = async () => {
  const p = (window.plugin = new module.exports());
  await p.onload();
  await p.open();
};

// Simulate Obsidian's native command dispatch. The plugin does not own
// the key-to-command bindings and must respect changes to them.
const overrides = {};
app.hotkeyManager = { getHotkeys: (id) => overrides[id] };
document.addEventListener('keydown', (e) => {
  if (
    e.defaultPrevented ||
    e.isComposing ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    e.altKey
  )
    return;
  for (const cmd of Object.values(commands)) {
    const bindings = overrides['rock-paper-reader:' + cmd.id] ?? cmd.hotkeys;
    if (
      bindings?.some((b) => b.key === e.key.toLowerCase()) &&
      cmd.checkCallback(false)
    ) {
      e.preventDefault();
      return;
    }
  }
});
