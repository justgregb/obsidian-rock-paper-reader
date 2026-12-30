import { footnotePerf } from './footnote-perf.mjs';
import { launch } from './browser.mjs';
import assert from 'node:assert/strict';

const browser = await launch();
try {
  const page = await browser.newPage();
  await page.setContent('<body><div class="view-content"></div></body>');
  await page.addStyleTag({
    content:
      '.markdown-preview-view {height:480px;overflow:auto} .rpr-results {height:360px;overflow:auto}',
  });
  await page.addScriptTag({ path: 'tests/host.js' });
  await page.addScriptTag({
    path: process.env.BUNDLE || 'main.js',
  });
  const metrics = await page.evaluate(async () => {
    for (let i = 0; i < 500; i++)
      addFile('Sample ' + i, '2025-03-08', i % 2 ? 'done' : 'pending');
    const metadata = new Map(
      files.map((f) => [
        f,
        {
          frontmatter: {
            type: 'clipping',
            status: notes.get(f).match(/status: (.+)/)[1],
          },
        },
      ]),
    );
    app.metadataCache.getFileCache = (f) => metadata.get(f);
    let requests = 0,
      reads = 0,
      walks = 0,
      rows = 0,
      visits = 0,
      sorts = 0,
      sessions = 0;
    const cached = vault.cachedRead;
    vault.cachedRead = async (f) => {
      reads++;
      return cached(f);
    };
    const folder = vault.getAbstractFileByPath;
    vault.getAbstractFileByPath = (p) => {
      walks++;
      return folder(p);
    };
    const create = document.createElement.bind(document);
    document.createElement = (...args) => {
      const elem = create(...args);
      if (args[0] === 'button') {
        const original = elem.setAttribute;
        elem.setAttribute = function (k, v) {
          if (
            k === 'aria-current' &&
            !this.hasAttribute(k) &&
            this.matches('.rpr-row')
          )
            rows++;
          return original.call(this, k, v);
        };
      }
      return elem;
    };
    const sort = Array.prototype.sort;
    Array.prototype.sort = function (...args) {
      if (this[0]?.file && 'savedAt' in this[0]) sorts++;
      return sort.apply(this, args);
    };
    const countVisits = () => {
      const list = plugin.list();
      const update = list.updateRow;
      list.updateRow = function (...args) {
        visits++;
        return update.apply(this, args);
      };
    };
    const metrics = {};
    const run = async (name, fn, settle = false) => {
      requests = reads = walks = rows = visits = sorts = sessions = 0;
      const before = changes.length;
      const start = performance.now();
      await fn();
      const elapsed = Math.round(performance.now() - start);
      if (settle) await new Promise((r) => setTimeout(r, 300));
      metrics[name] = {
        requests,
        reads,
        walks,
        rows,
        visits,
        sorts,
        sessions,
        writes: changes.length - before,
        ms: elapsed,
      };
    };
    await run('mount', async () => {
      await start();
      await commands.article.callback();
      countVisits();
      const read = plugin.library.read;
      plugin.library.read = function (...args) {
        requests++;
        return read.apply(this, args);
      };
      const attach = plugin.addChild;
      plugin.addChild = function (child) {
        if (child.session) sessions++;
        return attach.call(this, child);
      };
    });
    await run('open', () => plugin.open('note', file));
    await run('unchanged', () =>
      Promise.all([plugin.reload(), plugin.reload(), plugin.reload()]),
    );
    await run(
      'progress',
      async () => {
        reader.session.pending = { percent: 35, position: '', at: Date.now() };
        reader.page.scrollTop = 800;
        await reader.flush();
      },
      true,
    );
    if (!plugin.rows[0].progress?.percent || plugin.recent?.file !== file)
      throw Error('Queue progress was not updated');
    await run(
      'overlap',
      async () => {
        // Two identical snapshots arrive before the first vault operation settles.
        reader.page.scrollTop = 1200;
        const snapshot = () => {
          reader.session.pending = {
            percent: 45,
            position: '',
            at: Date.now(),
          };
          return reader.flush();
        };
        await Promise.all([snapshot(), snapshot()]);
      },
      true,
    );
    await run('resume', () => plugin.open('continue'), true);
    if (reader.session.row.file !== file) throw Error('Wrong resumed note');
    await run(
      'external',
      async () => {
        notes.set(next, notes.get(next).replace('Alex Rivers', 'Alex Miles'));
        next.stat.mtime++;
        events.modify.forEach((cb) => cb(next));
      },
      true,
    );
    await run(
      'archive',
      async () => {
        reader.session.pending = { percent: 75, position: '', at: Date.now() };
        await reader.archive();
      },
      true,
    );
    plugin.dismissUndos();
    if (
      reader.session.row.file !== next ||
      plugin.rows.length !== 251 ||
      !document.querySelector('.rpr-author').textContent.includes('Miles')
    )
      throw Error('Incorrect queue');
    const session = reader;
    await run('reopen', () =>
      Promise.all([plugin.open('note', next), plugin.open('note', next)]),
    );
    if (reader !== session) metrics.reopen.replaced = true;
    await run('rapid', async () => {
      await Promise.all([
        plugin.open('note', file),
        plugin.open('note', file),
        plugin.open('note', file),
      ]);
    });
    if (
      reader.session.row.file !== file ||
      document.querySelectorAll('.rpr-tools').length !== 1
    )
      throw Error('Duplicate or missing reading session');
    await run('switch', async () => {
      await plugin.open('note', next);
      await plugin.open('note', file);
      await plugin.open('note', next);
    });
    await run('prefs', async () => {
      await plugin.configure({ remember: false });
      await plugin.configure({ remember: true });
    });
    if (
      document.querySelectorAll('.rpr-tools').length !== 1 ||
      document.querySelectorAll('.rpr-footer').length !== 1
    )
      throw Error('Duplicate commands after settings change');
    await run('local', async () => {
      await plugin.configure({ sync: false });
    });
    await run(
      'localSave',
      async () => {
        reader.session.pending = { percent: 35, position: '', at: Date.now() };
        reader.page.scrollTop = 850;
        await reader.flush();
        await plugin.reload(false);
      },
      true,
    );
    if (!plugin.rows[0].progress?.percent || plugin.recent?.file !== next)
      throw Error('Missing local progress');
    await run('syncedSettings', () => plugin.onExternalSettingsChange());
    await run('add', async () => {
      const fresh = addFile('Zebra', '2027-01-01');
      events.create.forEach((cb) => cb(fresh));
      await plugin.reload(false);
      if (plugin.rows[0].file !== fresh || plugin.recent?.file !== next)
        throw Error('New clipping did not appear first');
    });
    await run('remove', async () => {
      const first = files.pop();
      notes.delete(first);
      events.delete.forEach((cb) => cb(first));
      await plugin.reload(false);
      if (
        plugin.rows[0].file !== next ||
        plugin.list().results.firstChild.querySelector('strong').textContent !==
          next.basename
      )
        throw Error('Deleted clipping still in queue');
    });
    await run('remount', async () => {
      side.detach();
      await commands.open.callback();
      countVisits();
    });
    await run('progressMode', async () => {
      const active = reader;
      const button = plugin.list().results.firstChild;
      const bar = () => button.style.getPropertyValue('--rpr-progress');
      if (
        !bar() ||
        !button.querySelector('.rpr-time').textContent.endsWith('min left')
      )
        throw Error('Missing local progress');
      await plugin.configure({ remember: false });
      if (
        button.querySelector('.rpr-time').textContent.endsWith('min left') ||
        plugin.recent ||
        bar()
      )
        throw Error('Progress not hidden');
      await plugin.configure({ remember: true });
      if (
        active !== reader ||
        !button.querySelector('.rpr-time').textContent.endsWith('min left') ||
        plugin.recent?.file !== next ||
        !bar()
      )
        throw Error('Progress not restored');
    });
    const queuePane = plugin.list();
    let counts = 0,
      selections = 0;
    const count = queuePane.updateCount.bind(queuePane);
    const select = queuePane.selectCurrent.bind(queuePane);
    queuePane.updateCount = () => {
      counts++;
      count();
    };
    queuePane.selectCurrent = (...args) => {
      selections++;
      select(...args);
    };
    await run('burst', async () => {
      const clips = [
        addFile('Last', '2025-01-03'),
        addFile('Newest', '2027-01-01'),
        addFile('Second', '2026-03-11'),
      ];
      for (const clip of clips) events.create.forEach((cb) => cb(clip));
      await plugin.reload(false);
      const buttons = [...plugin.list().results.children];
      if (
        buttons.length !== plugin.rows.length ||
        buttons.some(
          (b, i) =>
            b.querySelector('strong').textContent !== plugin.rows[i].title,
        ) ||
        plugin.rows[0].file !== clips[1]
      )
        throw Error('Incorrect order after burst');
    });
    Object.assign(metrics.burst, { counts, selections });
    // Exercise both panels together. A warm Archive only needs to read its
    // successor. Undo already has the verified pre-archive note in memory.
    await plugin.configure({ sync: true });
    await plugin.open('note', next);
    const pane = plugin.article();
    await commands.article.callback();
    await run(
      'panelArchive',
      async () => {
        reader.interact();
        reader.page.scrollTop = 740;
        reader.session.pending = { percent: 35, position: '', at: Date.now() };
        await pane.finishRow
          .querySelector('[aria-label="Archive and keep the file"]')
          .onclick();
      },
      true,
    );
    if (reader.session.row.file === next) throw Error('Panel did not advance');
    await run(
      'undo',
      async () => {
        await document
          .querySelector('.rpr-undo button')
          .onclick(new Event('click'));
      },
      true,
    );
    if (reader.session.row.file !== next || reader.page.scrollTop < 730)
      throw Error('Undo did not return to the original position');
    await run('panelToggle', async () => {
      for (let i = 0; i < 5; i++) {
        await commands.open.callback();
        await commands.article.callback();
      }
    });
    // Dispatch a repeatable burst without waiting for frame coalescing.
    // Count work, not machine-dependent wall-clock thresholds.
    await plugin.open('note', next);
    const scroller = reader.page;
    const steps = 120;
    const runScroll = async (name) => {
      let anchors = 0,
        samples = 0;
      const fixed = Number.prototype.toFixed;
      const get = reader.preview.getScroll;
      reader.preview.getScroll = function () {
        samples++;
        return get.call(this);
      };
      Number.prototype.toFixed = function (n) {
        if (n === 5) anchors++;
        return fixed.call(this, n);
      };
      try {
        await run(
          name,
          async () => {
            reader.interact();
            for (let i = 1; i <= steps; i++) {
              scroller.scrollTop = Math.round(
                ((scroller.scrollHeight - scroller.clientHeight) * i) / steps,
              );
              scroller.dispatchEvent(new Event('scroll'));
            }
            await reader.flush();
            await plugin.reload(false);
          },
          true,
        );
      } finally {
        Number.prototype.toFixed = fixed;
        reader.preview.getScroll = get;
      }
      Object.assign(metrics[name], { anchors, samples });
    };
    await runScroll('scroll');
    if (reader.session.row.progress?.percent !== 100)
      throw Error('Scroll failed to finish article');
    await runScroll('reread');
    await commands.article.callback();
    notes.set(
      next,
      notes
        .get(next)
        .replace('Walking', '==Walking==')
        .replace('Along the shore 1 ', '==Along the shore 1== '),
    );
    next.stat.mtime++;
    events.modify.forEach((cb) => cb(next));
    await plugin.reload(false);
    const details = pane.details;
    const first = pane.entries[0].quote;
    await run('quoteJump', async () => {
      for (let i = 0; i < 5; i++) await pane.jump(next, pane.marks[i % 2]);
    });
    await run('quoteEdit', async () => {
      await pane.removeHighlight(next, pane.marks[1]);
      await plugin.reload(false);
    });
    if (pane.marks.length !== 1 || !notes.get(next).includes('==Walking=='))
      throw Error('Wrong passage removed');
    metrics.quoteEdit.replacements =
      Number(details !== pane.details) +
      Number(first !== pane.entries[0].quote);
    // Inserting before an existing quote changes its index and source range.
    const reloaded = async (raw) => {
      notes.set(next, raw);
      next.stat.mtime++;
      events.modify.forEach((cb) => cb(next));
      await plugin.reload(false);
    };
    await reloaded(
      notes.get(next).replace('==Walking==', '==Before== and ==Walking=='),
    );
    if (pane.entries[1]?.quote.firstElementChild.dataset.index !== '1')
      throw Error('Stale action index');
    metrics.quoteEdit.replacements += Number(pane.entries[1].quote !== first);
    await pane.removeHighlight(next, pane.marks[0]);
    await plugin.reload(false);
    if (pane.entries[0]?.quote.firstElementChild.dataset.index !== '0')
      throw Error('Stale suffix index');
    metrics.quoteEdit.replacements += Number(pane.entries[0].quote !== first);
    await pane.removeHighlight(next, pane.marks[0]);
    await plugin.reload(false);
    if (
      pane.entries.length ||
      reader.passages ||
      notes.get(next).includes('==Walking==')
    )
      throw Error('Stale highlight or tracker');
    await reloaded(notes.get(next).replace('Walking', '==Walking=='));
    if (!reader.passages || pane.entries.length !== 1)
      throw Error('Missing tracker after first highlight');
    return metrics;
  });
  console.table(metrics);
  await footnotePerf(browser);
  await footnotePerf(browser, true);
  if (!process.env.BUNDLE) {
    for (const name of ['open', 'rapid', 'archive', 'panelArchive']) {
      assert.equal(metrics[name].requests, 1, name);
    }
    assert.equal(metrics.switch.requests, 3);
    for (const name of [
      'progress',
      'localSave',
      'overlap',
      'scroll',
      'reread',
    ]) {
      assert.equal(metrics[name].requests, 0, name);
      assert.equal(metrics[name].reads, 0, name);
      assert.equal(metrics[name].walks, 0, name);
    }
    assert.equal(metrics.scroll.writes, 1);
    assert.equal(metrics.scroll.anchors, 1);
    assert.equal(metrics.scroll.visits, 1);
    assert.equal(metrics.reread.writes, 0);
    assert.equal(metrics.reread.anchors, 0);
    assert.equal(metrics.reread.visits, 0);
    assert.equal(metrics.reread.samples, 0);
    assert.equal(metrics.mount.rows, 252);
    assert.equal(metrics.mount.reads, 252);
    assert.equal(metrics.mount.walks, 1);
    for (const name of [
      'progress',
      'overlap',
      'external',
      'localSave',
      'add',
    ]) {
      assert.equal(metrics[name].visits, 1, name);
      assert.equal(metrics[name].sorts, 0, name);
      assert.equal(metrics[name].walks, 0, name);
    }
    assert.equal(metrics.overlap.writes, 1);
    assert.equal(metrics.panelArchive.reads, 1);
    assert.equal(metrics.undo.reads, 0);
    for (const name of ['panelArchive', 'undo']) {
      assert.equal(metrics[name].writes, 1, name);
      assert.equal(metrics[name].sessions, 1, name);
      assert.equal(metrics[name].walks, 0, name);
      assert.equal(metrics[name].sorts, 0, name);
    }
    for (const key of [
      'reads',
      'writes',
      'walks',
      'sessions',
      'rows',
      'visits',
      'sorts',
    ])
      assert.equal(metrics.panelToggle[key], 0, key);
    assert.equal(metrics.resume.walks, 0);
    assert.equal(metrics.resume.sessions, 0);
    assert.equal(metrics.resume.reads, 0);
    assert.equal(metrics.resume.writes, 0);
    assert.equal(metrics.localSave.writes, 0);
    assert.equal(metrics.remove.reads, 0);
    assert.equal(metrics.remove.walks, 0);
    assert.equal(metrics.remove.visits, 0);
    assert.equal(metrics.burst.counts, 1);
    assert.equal(metrics.burst.selections, 1);
    assert.equal(metrics.quoteJump.requests, 0);
    assert.equal(metrics.quoteJump.writes, 0);
    assert.equal(metrics.quoteEdit.replacements, 0);
    assert.equal(metrics.quoteEdit.reads, 0);
    assert.equal(metrics.quoteEdit.visits, 0);
    assert.equal(metrics.quoteEdit.writes, 1);
    assert.equal(metrics.burst.reads, 3);
    assert.equal(metrics.burst.visits, 3);
    assert.equal(metrics.burst.walks, 0);
    assert.equal(metrics.burst.sorts, 0);
    assert.equal(metrics.remount.walks, 0);
    assert.equal(metrics.remount.sorts, 0);
    assert.equal(metrics.remount.reads, 0);
    assert.equal(metrics.progressMode.visits, 2);
    assert.equal(metrics.progressMode.sessions, 0);
    assert.equal(metrics.progressMode.sorts, 0);
    assert.equal(metrics.progressMode.writes, 0);
    assert.equal(metrics.add.reads, 1);
    assert.equal(metrics.add.rows, 1);
    assert.equal(metrics.archive.sorts, 0);
    assert.equal(metrics.archive.visits, 0);
    for (const name of ['prefs', 'local', 'syncedSettings']) {
      assert.equal(metrics[name].sessions, 0, name);
      assert.equal(metrics[name].visits, 0, name);
      assert.equal(metrics[name].sorts, 0, name);
      assert.equal(metrics[name].writes, 0, name);
    }
    assert.equal(metrics.open.reads, 1);
    assert.equal(metrics.unchanged.rows, 0);
    assert.equal(metrics.unchanged.walks, 1);
    assert.equal(metrics.progress.writes, 1);
    assert.equal(metrics.progress.reads, 0);
    assert.equal(metrics.progress.walks, 0);
    assert.equal(metrics.progress.rows, 0);
    assert.equal(metrics.external.reads, 1);
    assert.equal(metrics.external.walks, 0);
    assert.equal(metrics.archive.writes, 1);
    assert.equal(metrics.archive.rows, 0);
    assert.equal(metrics.archive.reads, 1);
    assert.equal(metrics.archive.walks, 0);
    assert.ok(!metrics.reopen.replaced);
    assert.equal(metrics.reopen.reads, 0);
    assert.equal(metrics.rapid.reads, 1);
    assert.equal(metrics.switch.reads, 3);
    assert.equal(metrics.switch.writes, 0);
    assert.equal(metrics.prefs.reads, 0);
    assert.equal(metrics.prefs.walks, 0);
    assert.equal(metrics.prefs.rows, 0);
  }
} finally {
  await browser.close();
}
