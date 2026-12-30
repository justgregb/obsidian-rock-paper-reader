import { setup } from './fixture.mjs';
import { patch, progressPatch } from '../src/notes.js';
import { capture } from '../src/position.js';
import { launch } from './browser.mjs';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1180, height: 760 } });
page.setDefaultTimeout(4000);
page.on('pageerror', (err) => console.error(err.message));
page.on('console', (msg) => {
  if (msg.type() === 'error') console.log(msg.text());
});
mkdirSync('.build', { recursive: true });
try {
  await page.evaluate(() => {
    window.clipboardCalls = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: new Proxy(
        {},
        {
          get(_, name) {
            window.clipboardCalls.push(name);
            if (name !== 'writeText')
              throw Error('Unexpected clipboard access');
            return async (text) => {
              window.copied = text;
            };
          },
        },
      ),
    });
  });
  await setup(page);
  // Match Hider even when its stylesheet loads after ours.
  assert.deepEqual(
    await page.evaluate(() => {
      const css = document.head.appendChild(document.createElement('style'));
      css.textContent = '.hider-tooltips .tooltip { display: none; }';
      const host = document.body.appendChild(document.createElement('div'));
      host.className = 'hider-tooltips';
      const probe = (cls) => {
        const tip = host.appendChild(document.createElement('div'));
        tip.className = cls;
        tip.textContent = 'Edit footnote';
        return tip.offsetHeight > 0;
      };
      const result = [probe('tooltip rpr-tooltip'), probe('tooltip')];
      host.remove();
      css.remove();
      return result;
    }),
    [true, false],
  );
  const count = () => page.locator('.rpr-row').count();
  const writes = () => page.evaluate(() => changes.length);
  // Legacy synced data loads into two single-select settings. Switching the
  // destination must not edit clippings or leak archived notes into Queue.
  await page.evaluate(() => {
    document.body.append(app.tab.containerEl);
    app.tab.display();
  });
  const queueChoice = page.getByLabel('Show in Queue', { exact: true });
  const archiveChoice = page.getByLabel('When I archive', { exact: true });
  const progressChoice = page.getByLabel('Remember my place', { exact: true });
  await queueChoice.waitFor();
  const checkHints = async (selector) => {
    const hints = await page
      .locator(selector)
      .evaluateAll((controls) =>
        controls.map(
          (el) =>
            !!el.ariaLabel &&
            !el.title &&
            el.dataset.tooltipClasses === 'rpr-tooltip' &&
            el.dataset.tooltipDelay === '650' &&
            el.dataset.tooltipPosition === 'top',
        ),
      );
    assert.ok(hints.length && hints.every(Boolean), selector);
  };
  await checkHints('section select, section input, section a');
  assert.equal(await page.locator('section select:visible').count(), 3);
  assert.equal(
    await page.locator('section details, section summary').count(),
    0,
  );
  assert.equal(await progressChoice.inputValue(), 'sync');
  assert.equal(
    await archiveChoice.locator('option:checked').textContent(),
    'Mark as Done',
  );
  assert.match(
    await page.locator('[data-name="Show in Queue"]').getAttribute('title'),
    /2 articles/,
  );
  const settings = page.locator('section');
  assert.deepEqual(
    await page.evaluate(() => {
      const suggest = app.tab.suggest;
      const label = document.createElement('span');
      const matches = suggest.getSuggestions('sHeLf');
      suggest.renderSuggestion(matches[0], label);
      suggest.selectSuggestion(matches[0]);
      const field = app.tab.containerEl.querySelector('input');
      const result = [matches.length, label.textContent, field.value];
      field.value = config.folder;
      return result;
    }),
    [1, 'Shelf/Clippings', 'Shelf/Clippings'],
  );
  const support = settings.getByRole('link', {
    name: 'Buy me a cuppa',
    exact: true,
  });
  assert.equal(await support.count(), 1);
  assert.equal(
    await support.getAttribute('href'),
    'https://ko-fi.com/iamgregb',
  );
  assert.equal(await support.getAttribute('target'), '_blank');
  assert.equal(await support.getAttribute('rel'), 'noopener noreferrer');
  assert.equal(await page.locator('section input[type=checkbox]').count(), 0);
  assert.equal(await settings.locator('input:visible').count(), 2);
  assert.equal(
    await settings.locator('[data-name="Clippings folder"] input').inputValue(),
    'Clippings',
  );
  assert.equal(
    await settings.locator('[data-name="Status property"] input').inputValue(),
    'status',
  );
  for (const [mode, remember, sync] of [
    ['local', true, false],
    ['off', false, false],
    ['sync', true, true],
  ]) {
    await progressChoice.selectOption(mode);
    await page.waitForFunction(
      ([r, s]) => plugin.cfg.remember === r && plugin.cfg.sync === s,
      [remember, sync],
    );
    assert.deepEqual(
      await page.evaluate(() => [config.remember, config.sync]),
      [remember, sync],
    );
    assert.equal(await progressChoice.inputValue(), mode);
    assert.equal(await support.count(), 1);
    assert.equal(await settings.locator('input:visible').count(), 2);
  }
  assert.equal(await page.locator('section [data-name*="Inbox"]').count(), 0);
  assert.equal(await queueChoice.inputValue(), 'pending');
  assert.equal(await archiveChoice.inputValue(), 'done');
  assert.equal(await archiveChoice.locator('option[value=pending]').count(), 0);
  await archiveChoice.selectOption('');
  await page.waitForFunction(() => plugin.cfg.archive === '');
  await queueChoice.selectOption('done');
  await page.waitForFunction(
    () => plugin.rows.length === 1 && plugin.rows[0].file === other,
  );
  assert.equal(await archiveChoice.locator('option[value=done]').count(), 0);
  await queueChoice.selectOption('pending');
  await page.waitForFunction(() => plugin.rows.length === 2);
  await archiveChoice.selectOption('done');
  await page.waitForFunction(() => plugin.cfg.archive === 'done');
  assert.deepEqual(await page.evaluate(() => config.inbox), ['pending']);
  assert.equal(await writes(), 0);
  await page.evaluate(() => app.tab.containerEl.remove());
  assert.equal(await count(), 2);
  assert.equal(await page.evaluate(() => !!reader), false);
  assert.ok(
    await page.evaluate(async () => {
      const initial = side.view;
      await plugin.open();
      return side.view === initial && side.getRoot() === right;
    }),
  );
  const showPane = (name) =>
    page.evaluate(
      (n) => commands[n === 'Article' ? 'article' : 'open'].callback(),
      name,
    );
  assert.equal(
    await page.evaluate(() => side.view.getDisplayText()),
    'Rock Paper Reader — Queue',
  );
  assert.equal(
    await page.evaluate(() => side.view.getIcon()),
    'gallery-vertical-end',
  );
  assert.equal(
    await page.locator('.rpr-toolbar strong').textContent(),
    'Queue',
  );
  const checkAlignment = async (selectors) => {
    const positions = await page.evaluate(
      (selectors) =>
        selectors.map(
          (s) => document.querySelector(s).getBoundingClientRect().left,
        ),
      selectors,
    );
    assert.ok(
      Math.max(...positions) - Math.min(...positions) < 1,
      JSON.stringify({ selectors, positions }),
    );
  };
  await checkAlignment([
    '.rpr-toolbar strong',
    '.rpr-row strong',
    '.rpr-author',
  ]);
  // Themes often give navigation items the same muted colour as bylines.
  await page.locator('.rpr-results').evaluate((list) => {
    const pane = list.parentElement;
    pane.style.setProperty('--nav-item-color', 'var(--text-muted)');
    pane.style.setProperty('--text-normal', '#333');
    pane.style.setProperty('--text-muted', '#777');
    const color = (selector) =>
      getComputedStyle(list.querySelector(selector)).color;
    if (
      color('strong') !== 'rgb(51, 51, 51)' ||
      color('.rpr-author') !== 'rgb(119, 119, 119)'
    )
      throw Error('Queue titles must use normal text and keep bylines muted');
    for (const key of ['--nav-item-color', '--text-normal', '--text-muted'])
      pane.style.removeProperty(key);
  });
  await showPane('Article');
  assert.equal(
    await page.locator('.rpr-list:visible .rpr-toolbar').textContent(),
    'Article',
  );
  assert.match(
    await page.locator('.rpr-article').textContent(),
    /Open a clipping/,
  );
  assert.equal(
    await page.evaluate(() => details.view.getDisplayText()),
    'Rock Paper Reader — Article',
  );
  assert.equal(await page.evaluate(() => details.view.getIcon()), 'file-text');
  assert.ok(
    await page.evaluate(async () => {
      const article = details.view;
      side.detach();
      if (plugin.list() || plugin.article() !== article) return false;
      await commands.open.callback();
      const queue = side.view;
      details.detach();
      return !plugin.article() && !!queue && plugin.list() === queue;
    }),
  );
  await showPane('Queue');
  await page.screenshot({ path: '.build/queue.png' });
  await page.locator('.rpr-row').first().click();
  await page.waitForSelector('.rpr-reading');
  const previewPadding = () =>
    page.locator('.markdown-preview-sizer').evaluate((sizer) => {
      leaf.view.previewMode.renderer.onResize();
      return parseFloat(getComputedStyle(sizer).paddingBottom);
    });
  assert.equal(await previewPadding(), 0);
  assert.equal(await page.locator('.rpr-list:visible').count(), 1);
  assert.equal(await page.locator('.rpr-main .rpr-list,aside').count(), 0);
  assert.ok(
    await page.evaluate(
      () =>
        leaf.type === 'markdown' &&
        leaf.view.file === file &&
        leaf.view.getMode() === 'preview' &&
        !views.has('rock-paper-reader'),
    ),
  );
  const subheader = page.locator('.mod-header .rpr-subheader');
  assert.equal(await subheader.count(), 1);
  const timeLabel = subheader.locator('.rpr-read-time');
  const fields = (header) =>
    header.locator('.rpr-info-pair > *').allTextContents();
  assert.deepEqual(await fields(subheader), [
    'Alex Rivers',
    '22 May 2026',
    'example.org',
    '6 min read',
  ]);
  const divider = (link) =>
    link.evaluate((a) => getComputedStyle(a, '::before').content);
  assert.equal(await divider(subheader.locator('.rpr-byline')), 'none');
  for (const selector of ['.rpr-published', 'a', '.rpr-read-time'])
    assert.equal(await divider(subheader.locator(selector)), '""');
  assert.equal(
    await subheader.locator('a').getAttribute('href'),
    'https://example.org/books',
  );
  await page.evaluate(() => leaf.view.render());
  await subheader.waitFor();
  assert.equal(await subheader.count(), 1);
  assert.ok(await page.locator('.metadata-container').isHidden());
  // Native global hotkeys can consume characters even if checkCallback returns false.
  assert.deepEqual(
    await page.evaluate(() =>
      Object.values(commands).flatMap((c) => c.hotkeys ?? []),
    ),
    [],
  );
  const typeLetters = async () => {
    await page.evaluate(() => {
      const field = leaf.view.contentEl.appendChild(
        document.createElement('div'),
      );
      field.contentEditable = 'true';
      field.className = 'cm-content';
      field.focus();
    });
    await page.keyboard.type('hjek High');
    assert.equal(await page.locator('.cm-content').textContent(), 'hjek High');
    await page.locator('.cm-content').evaluate((el) => el.remove());
    assert.equal(await writes(), 0);
  };
  await typeLetters();
  await page.evaluate(async () => {
    leaf.view.mode = 'source';
    await plugin.syncView();
  });
  assert.equal(await previewPadding(), 380);
  assert.equal(
    await page
      .locator(
        '.rpr-tools,.rpr-reading,.rpr-footer,.rpr-reader-host,.rpr-subheader',
      )
      .count(),
    0,
  );
  await typeLetters();
  await page.keyboard.press('e');
  assert.equal(await writes(), 0);
  await page.evaluate(async () => {
    leaf.view.mode = 'preview';
    app.workspace.activeLeaf = side;
    await plugin.syncView();
    if (!reader?.valid() || app.workspace.activeLeaf !== side)
      throw Error(
        'A focused Queue must allow a visible clipping to attach without stealing focus',
      );
    const attached = reader;
    app.workspace.activeLeaf = leaf;
    await plugin.syncView();
    if (reader !== attached)
      throw Error('Refocusing the clipping recreated its reader');
  });
  await page.waitForSelector('.rpr-reading');
  await page.evaluate(() => reader.page.querySelector('.mod-footer').remove());
  assert.equal(await page.locator('.rpr-footer').count(), 0);
  await page.evaluate(() =>
    reader.page
      .querySelector('.markdown-preview-sizer')
      .insertAdjacentHTML('beforeend', '<div class="mod-footer"></div>'),
  );
  await page.waitForSelector('.mod-footer .rpr-footer');
  await page.keyboard.press('j');
  await page.waitForFunction(() => reader?.session?.row.file === next);
  await page.keyboard.press('k');
  await page.waitForFunction(() => reader?.session?.row.file === file);
  // Another tab is active in the expanded right dock.
  await page.evaluate(() => (side.containerEl.hidden = true));
  await page.keyboard.press('f');
  assert.equal(await page.locator('.rpr-list:visible').count(), 0);
  await showPane('Queue');
  await page.waitForSelector('.rpr-list:visible');
  assert.ok(await page.evaluate(() => !right.collapsed));
  assert.equal(await writes(), 0);
  await page.screenshot({ path: '.build/desktop.png' });
  await page.keyboard.down('Shift');
  assert.equal(await page.locator('.rpr-hints').count(), 0);
  await page.keyboard.up('Shift');
  await page.keyboard.press('f');
  assert.equal(await page.locator('.rpr-list:visible').count(), 1);
  await page.evaluate(() => right.collapse());
  await page.click('.inline-title');
  await page.keyboard.press('/');
  assert.equal(await page.locator('.rpr-search,input[type=search]').count(), 0);
  assert.ok(await page.evaluate(() => right.collapsed));
  assert.equal(await count(), 2);
  await showPane('Article');
  await page.waitForSelector('.rpr-credit .rpr-original');
  assert.equal(
    await page.locator('.rpr-credit .rpr-original').getAttribute('href'),
    'https://example.org/books',
  );
  assert.equal(
    await page.locator('.rpr-credit .rpr-byline').textContent(),
    'Alex Rivers',
  );
  assert.equal(
    await page.locator('.rpr-none,.rpr-highlights,.rpr-passage').count(),
    0,
  );
  await showPane('Queue');
  await page.click('.inline-title');
  assert.equal(await count(), 2);
  assert.equal(await writes(), 0);
  await page.locator('.rpr-reading').evaluate((el) => {
    app.workspace.activeLeaf = side;
    el.dispatchEvent(new Event('wheel', { bubbles: true }));
    el.scrollTop = 950;
  });
  await page.waitForFunction(() => reader?.session.pending);
  const peak = await page.evaluate(() => {
    if (app.workspace.activeLeaf !== side)
      throw Error('Scroll stole sidebar focus');
    app.workspace.activeLeaf = leaf;
    return reader.session.pending.line;
  });
  await page.evaluate(() => {
    reader.page.scrollTop = 0;
  });
  await page.waitForFunction(() => reader.session.top === 0);
  await page.evaluate(() => reader.flush());
  const anchor = await page.evaluate(
    () => reader.session.row.progress.position,
  );
  const [bodyLine, fraction] = anchor.split(':').map(Number);
  assert.ok(Math.abs(bodyLine + fraction - peak) < 0.00001);
  assert.equal(await page.evaluate(() => reader.page.scrollTop), 0);
  assert.equal(await writes(), 1);
  const saved = await page.evaluate(() => reader.session.note.meta);
  assert.ok(saved['reading-progress'] > 0 && saved['reading-progress'] < 100);
  assert.ok(saved['reading-position']);
  const expectedTime =
    Math.ceil((6 * (100 - saved['reading-progress'])) / 100) + ' min left';
  assert.equal(await timeLabel.textContent(), expectedTime);
  assert.deepEqual(Object.keys(saved).slice(-3), [
    'reading-progress',
    'reading-position',
    'last-read',
  ]);
  await page.setViewportSize({ width: 390, height: 808 });
  await page.evaluate(() => document.body.classList.add('is-mobile'));
  await page.evaluate(() => right.collapse());
  await page.evaluate(() => plugin.open('continue'));
  await page.waitForSelector('.inline-title');
  await page.waitForFunction(() => reader.page.scrollTop > 0);
  const resumed = await page.evaluate(() => {
    const y = reader.page.getBoundingClientRect().top;
    return (
      +[...reader.body.querySelectorAll('[data-lines]')].find(
        (el) => el.getBoundingClientRect().bottom > y,
      ).dataset.lines - reader.session.map.header
    );
  });
  assert.equal(resumed, +saved['reading-position'].split(':')[0]);
  assert.equal(await timeLabel.textContent(), expectedTime);
  assert.ok(
    await subheader.evaluate((node) => node.scrollWidth <= node.clientWidth),
  );
  await page.screenshot({ path: '.build/phone.png' });
  await showPane('Queue');
  await page.waitForSelector('.rpr-list:visible');
  assert.match(
    await page.locator('.rpr-time').first().textContent(),
    /min left$/,
  );
  assert.equal(await page.locator('.rpr-section').count(), 0);
  const bar = () =>
    page
      .locator('.rpr-row')
      .first()
      .evaluate((b) => b.style.getPropertyValue('--rpr-progress'));
  assert.equal(await bar(), saved['reading-progress'] + '%');
  await page.evaluate(() =>
    document.body.style.setProperty('--interactive-accent', 'rgb(27, 105, 98)'),
  );
  await checkHints('.rpr-row');
  const line = await page
    .locator('.rpr-row .rpr-meta')
    .first()
    .evaluate((el) => {
      const rule = getComputedStyle(el, '::after');
      return {
        width: parseFloat(rule.width),
        color: rule.backgroundColor,
        height: rule.height,
        available: el.getBoundingClientRect().width,
      };
    });
  assert.equal(line.color, 'rgb(27, 105, 98)');
  assert.equal(line.height, '2px');
  assert.ok(
    Math.abs(line.width - (line.available * saved['reading-progress']) / 100) <
      1,
  );
  // A new same-day save appears above the unfinished note without stealing focus.
  await page.evaluate(() => {
    window.fresh = addFile('Zebra', '2026-12-11');
    fresh.stat.ctime = new Date(2026, 11, 11, 19, 45).getTime();
    events.create.forEach((cb) => cb(fresh));
  });
  await page.waitForFunction(
    () => document.querySelector('.rpr-row strong')?.textContent === 'Zebra',
  );
  assert.ok(
    await page.evaluate(
      () => plugin.recent?.file === file && reader.session.row.file === file,
    ),
  );
  assert.equal(
    await page.locator('.rpr-row').nth(1).getAttribute('aria-current'),
    'true',
  );
  await page.evaluate(() => {
    files.splice(files.indexOf(fresh), 1);
    notes.delete(fresh);
    events.delete.forEach((cb) => cb(fresh));
  });
  await page.waitForFunction(() => plugin.rows.length === 2);
  await page.screenshot({ path: '.build/phone-list.png' });
  assert.equal(await count(), 2);
  await page.locator('.rpr-row').first().click();
  await page.waitForSelector('.rpr-list:visible', { state: 'hidden' });
  assert.equal(await writes(), 1);
  await page.locator('.rpr-reading').evaluate((el) => {
    el.dispatchEvent(new Event('wheel'));
    el.scrollTop = 0;
  });
  await page.waitForFunction(() => reader?.session.top === 0);
  await page.evaluate(() => reader.flush());
  assert.equal(await writes(), 1);
  assert.equal(await timeLabel.textContent(), expectedTime);
  const tops = await subheader.evaluate((h) => {
    h.style.width = '285px';
    const result = [...h.querySelectorAll('.rpr-info-pair > *')].map((e) =>
      Math.round(e.getBoundingClientRect().top),
    );
    if (h.scrollWidth > h.clientWidth) throw Error('Overflowing mobile byline');
    h.style.removeProperty('width');
    return result;
  });
  assert.equal(tops[0], tops[1]);
  assert.ok(tops[1] < tops[2]);
  assert.equal(tops[2], tops[3]);
  await page.evaluate(() => {
    const t = reader.body.querySelector('p').firstChild;
    getSelection().setBaseAndExtent(t, 0, t, 7);
  });
  const checkIcon = async (target, name) => {
    await target.waitFor();
    assert.equal(await target.textContent(), '');
    assert.equal(await target.getAttribute('aria-label'), name);
    assert.deepEqual(await target.evaluate((b) => b.testTooltip), {
      label: name,
      delay: 650,
      placement: 'top',
      gap: 7,
      classes: ['rpr-tooltip'],
    });
  };
  await checkIcon(page.locator('.rpr-tip button').first(), 'Highlight');
  await checkIcon(page.locator('.rpr-tip button').last(), 'Add footnote');
  await page.keyboard.press('h');
  await page.waitForSelector('.rpr-reading mark');
  assert.equal(
    await page.locator('.rpr-reading mark').textContent(),
    'Walking',
  );
  const inlineMark = page.locator('.rpr-reading mark').first();
  await inlineMark.hover();
  await checkHints('.rpr-reading mark');
  await page.mouse.move(0, 0);
  assert.equal(await inlineMark.getAttribute('aria-label'), null);
  // A foreign tooltip can supply only a delay. Never overwrite or remove it.
  await inlineMark.evaluate((el) => (el.dataset.tooltipDelay = '900'));
  await inlineMark.hover();
  await page.mouse.move(0, 0);
  assert.equal(await inlineMark.getAttribute('data-tooltip-delay'), '900');
  await inlineMark.evaluate((el) => delete el.dataset.tooltipDelay);
  await page.click('.rpr-reading mark');
  assert.deepEqual(await page.evaluate(() => window.clipboardCalls), []);
  const checkActions = async (selector) => {
    const actions = page.locator(selector).first();
    await checkIcon(
      actions.locator('button').first(),
      selector === '.rpr-tip' ? 'Remove highlight' : 'Show in article',
    );
    await checkIcon(actions.locator('button').last(), 'Copy with source');
    const boxes = await actions.locator('button').evaluateAll((bs) =>
      bs.map((b) => {
        const rect = b.getBoundingClientRect();
        const svg = b.querySelector('svg').getBoundingClientRect();
        return {
          y: rect.y,
          height: rect.height,
          icon: svg.width,
          dy: svg.y + svg.height / 2 - rect.y - rect.height / 2,
          title: b.title,
        };
      }),
    );
    assert.equal(boxes.length, selector === '.rpr-tip' ? 3 : 2);
    for (const box of boxes) {
      assert.ok(Math.abs(box.dy) < 1);
      assert.equal(box.icon, 16);
      assert.equal(box.title, '');
      assert.equal(box.y, boxes[0].y);
      assert.equal(box.height, boxes[0].height);
    }
  };
  await checkActions('.rpr-tip');
  await page.click('[aria-label="Copy with source"]');
  await page.waitForSelector('.rpr-tip [data-i="check"]');
  assert.equal(
    await page.evaluate(() => notices.some((n) => n.startsWith('Copied'))),
    false,
  );
  assert.ok(
    (await page.evaluate(() => window.copied)).includes('example.org/books'),
  );
  await page.click('.rpr-reading mark');
  await page.click('[aria-label="Remove highlight"]');
  await page.waitForSelector('.rpr-reading mark', { state: 'detached' });
  await page.evaluate(() => {
    const p = reader.body.querySelectorAll('p')[1];
    const range = document.createRange();
    range.selectNodeContents(p);
    window.testRanges = { p, range };
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  await page.click('[aria-label="Highlight"]');
  await page.waitForFunction(() =>
    notes
      .get(file)
      .includes('**==same==** [==path==](https://example.org/path)'),
  );
  assert.ok(
    await page.evaluate(() =>
      notes.get(file).includes('==and the same path.=='),
    ),
  );
  await showPane('Article');
  assert.equal(await page.locator('.rpr-highlights button').count(), 0);
  const archiveAction = page.locator(
    '.rpr-details [aria-label="Archive and keep the file"]',
  );
  assert.equal(await archiveAction.textContent(), 'Archive');
  assert.equal(
    await archiveAction.getAttribute('aria-label'),
    'Archive and keep the file',
  );
  assert.equal(await page.locator('.rpr-intro button').count(), 0);
  await checkHints('.rpr-finish button, .rpr-original, .rpr-quote');
  const position = await archiveAction.boundingBox();
  assert.ok(position.height >= 44);
  const facts = await page.locator('.rpr-data').boundingBox();
  const highlights = await page.locator('.rpr-highlights').boundingBox();
  assert.ok(position.y >= facts.y + facts.height);
  assert.ok(position.y + position.height <= highlights.y);
  assert.equal(position.x, facts.x);
  const secondary = await page
    .locator('.rpr-details .rpr-delete')
    .boundingBox();
  assert.equal(secondary.y, position.y);
  assert.equal(secondary.height, position.height);
  assert.equal(secondary.x + secondary.width, facts.x + facts.width);
  await page.evaluate(() => plugin.configure({ archive: '' }));
  assert.equal(
    await page.locator('.rpr-details button,.rpr-footer button').count(),
    0,
  );
  await page.evaluate(() => plugin.configure({ archive: 'done' }));
  assert.equal(await archiveAction.count(), 1);
  assert.equal(await page.locator('.rpr-footer button').count(), 2);
  const sidebarQuote = page.locator('.rpr-quote').first();
  assert.equal(await page.locator('.rpr-actions').count(), 0);
  assert.ok((await sidebarQuote.boundingBox()).height >= 44);
  await sidebarQuote.waitFor();
  assert.equal(
    await sidebarQuote.textContent(),
    'The same path and the same path.',
  );
  const menuItem = (name) =>
    page.locator('.menu').getByRole('button', { name, exact: true });
  await sidebarQuote.click({ button: 'right' });
  await menuItem('Copy with source').click();
  assert.ok(
    await page.evaluate(
      () =>
        copied.includes('The same path and the same path.') &&
        copied.includes('Alex Rivers'),
    ),
  );
  await page
    .locator('.rpr-list:visible')
    .screenshot({ path: '.build/phone-details.png' });
  await sidebarQuote.click();
  await page.waitForSelector('.rpr-list:visible', { state: 'hidden' });
  await page.evaluate(() => reader.flush());

  // Archive with a pending scroll. Undo must restore the exact revision that
  // a standalone progress save would have produced without that extra write.
  await page.evaluate(async () => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    reader.interact();
    reader.page.scrollTop = reader.page.scrollHeight;
  });
  await page.waitForFunction(() => reader.session.pending?.percent === 100);
  const beforeFinish = await writes();
  const snapshot = await page.evaluate(() => ({
    raw: notes.get(file),
    at: reader.session.pending.at,
    map: reader.session.map,
    scroll: reader.preview.getScroll(),
    height: reader.page.clientHeight,
    y: reader.page.scrollTop,
    total: reader.page.scrollHeight,
  }));
  const expected = patch(
    snapshot.raw,
    progressPatch({
      ...capture(
        {
          scrollHeight: snapshot.total,
          clientHeight: snapshot.height,
          scrollTop: snapshot.y,
        },
        { getScroll: () => snapshot.scroll },
        snapshot.map,
      ),
      at: snapshot.at,
    }),
  );
  await page.click('.rpr-footer [aria-label="Archive and keep the file"]');
  await page.waitForFunction(
    () => reader?.session?.row.title === 'The notebook',
  );
  assert.equal(await count(), 1);
  assert.ok(
    await page.evaluate(
      () =>
        notes.get(file).includes('status: "done"') &&
        !/^(?:reading-position|reading-progress|last-read):/m.test(
          notes.get(file),
        ),
    ),
  );
  await page.waitForSelector('.rpr-undo button');
  assert.equal(
    await page
      .locator('.rpr-undo')
      .evaluate((n) => n.parentElement.dataset.duration),
    '8000',
  );
  await page.click('.rpr-undo button');
  await page.waitForFunction(() => plugin.rows.length === 2);
  assert.equal(await writes(), beforeFinish + 2);
  assert.equal(await page.evaluate(() => notes.get(file)), expected);
  await page.waitForFunction(
    () =>
      reader?.session.row.file === file &&
      reader.page.scrollTop + reader.page.clientHeight >=
        reader.page.scrollHeight - 2,
  );
  assert.equal(await page.locator('.rpr-row .rpr-finished').count(), 1);
  await showPane('Queue');
  await page.locator('.rpr-finished').evaluate((tick) => {
    const list = plugin.list();
    const node = list.nodes.get(file);
    const { row, title, button } = node;
    for (const text of ['Short', 'A long title '.repeat(15)]) {
      list.updateRow(node, { ...row, title: text });
      const t = title.getBoundingClientRect();
      const c = tick.getBoundingClientRect();
      if (
        !c.width ||
        Math.abs(c.left - t.right - 5) > 1 ||
        Math.abs(c.top + c.height / 2 - t.top - t.height / 2) > 1 ||
        c.right > button.getBoundingClientRect().right ||
        button.scrollWidth > button.clientWidth
      )
        throw Error('Finished checkmark must stay next to the title');
    }
    list.updateRow(node, { ...row, progress: null });
    if (button.querySelector('.rpr-finished') || !node.time.textContent)
      throw Error('Resetting progress should restore reading time');
    list.updateRow(node, row);
  });
  assert.equal(await bar(), '');
  assert.equal(await timeLabel.textContent(), '6 min read');
  assert.equal(await page.locator('.rpr-percent').count(), 0);
  await showPane('Article');
  await page.evaluate(() => (app.workspace.activeLeaf = details));
  await page.click('.rpr-details [aria-label="Archive and keep the file"]');
  await page.waitForFunction(() => reader?.session.row.file === next);
  assert.ok(await page.evaluate(() => right.collapsed));
  await page.evaluate(() => {
    reader.interact();
    reader.page.scrollTop = 320;
  });
  await page.waitForFunction(() => reader.session.pending);
  await page.click('.rpr-undo button');
  await page.waitForFunction(() => plugin.rows.length === 2);
  assert.ok(
    await page.evaluate(
      () => reader.session.row.file === next && reader.page.scrollTop === 320,
    ),
  );
  await page.evaluate(() => plugin.open('note', file));
  await page.keyboard.press('e');
  await page.waitForFunction(() => reader?.session.row.file === next);
  await page.evaluate(() => plugin.dismissUndos());
  // The pending position on the successor was saved when we navigated away.
  assert.match(await page.evaluate(() => notes.get(next)), /reading-progress:/);
  assert.equal(await page.locator('.rpr-section').count(), 0);
  assert.match(await page.locator('.rpr-time').textContent(), /min left$/);
  const lastOriginal = await page.evaluate(() => notes.get(next));
  await page.keyboard.press('e');
  await page.waitForSelector('.rpr-undo button');
  assert.ok(await page.evaluate(() => right.collapsed));
  assert.doesNotMatch(
    await page.evaluate(() => notes.get(next)),
    /^(?:reading-position|reading-progress|last-read):/m,
  );
  await page.click('.rpr-undo button');
  await page.waitForFunction(
    () => reader?.archiveButton && plugin.rows.length === 1,
  );
  assert.equal(await page.evaluate(() => notes.get(next)), lastOriginal);
  await page.click('.inline-title');
  await page.keyboard.press('e');
  await page.waitForSelector('.rpr-undo button');
  const edits = await writes();
  await page.evaluate(() =>
    notes.set(next, notes.get(next) + '\nEdit from another device'),
  );
  await page.click('.rpr-undo button');
  await page.waitForFunction(() =>
    notices.some((n) => n.includes('clipping changed')),
  );
  assert.equal(await writes(), edits);
  assert.ok(
    await page.evaluate(() =>
      notes.get(next).endsWith('Edit from another device'),
    ),
  );
  await page.evaluate(() => (notices.length = 0));
  await showPane('Queue');
  await page.waitForSelector('.rpr-results .rpr-empty');
  assert.equal(
    await page.locator('.rpr-results .rpr-empty').textContent(),
    'All caught up',
  );
  await page.evaluate(() => plugin.open('note', other));
  assert.equal(
    await page.locator('.inline-title').textContent(),
    'Quiet places',
  );
  assert.equal(await page.locator('.rpr-footer').count(), 0);
  await page.setViewportSize({ width: 1180, height: 760 });
  await page.evaluate(() => document.body.classList.remove('is-mobile'));
  await page.evaluate(async () => {
    const sample = notes
      .get(other)
      .replace(
        'author: Alex Rivers',
        'author: ["[[Alex Rivers]]", "[[Sam|Sam Carter]]"]\ntags: [places, travel]',
      )
      .replace('Along the shore 40', '==Along the shore 40==')
      .replace('Along the shore 34', '==Along the shore 34')
      .replace(
        'Along the shore 35',
        'At the edge of the water, I can see the outline of a small boat bobbing up and down in the distance.==\n\nAlong the shore 35',
      );
    notes.set(
      other,
      sample.replace('fade.\n\nAt the edge', 'fade. At the edge'),
    );
    other.stat.mtime++;
    await plugin.open('note', other);
    await commands.open.callback();
  });
  await showPane('Article');
  await sidebarQuote.waitFor();
  assert.equal(await page.locator('.rpr-name').textContent(), 'Quiet places');
  assert.equal(
    await page.locator('.rpr-credit .rpr-byline').textContent(),
    'Alex Rivers, Sam Carter',
  );
  assert.match(await page.locator('.rpr-tags').textContent(), /#places/);
  assert.ok(
    await page.locator('.rpr-list:has(.rpr-article) .rpr-toolbar').isHidden(),
  );
  assert.deepEqual(await page.locator('.rpr-data dt').allTextContents(), [
    'Published',
    'Saved',
    'Read time',
  ]);
  assert.match(await sidebarQuote.textContent(), /in the distance\.$/);
  const copyAll = page.locator('.rpr-highlights button');
  await checkIcon(copyAll, 'Copy all highlights with source');
  assert.equal(
    await page
      .locator('.rpr-details [aria-label="Archive and keep the file"]')
      .count(),
    0,
  );
  await copyAll.click();
  await copyAll.locator('[data-i="check"]').waitFor();
  await copyAll.locator('[data-i="copy"]').waitFor();
  const allQuotes = await page.evaluate(() => copied);
  assert.ok(allQuotes.startsWith('> Along the shore 34'));
  assert.ok(allQuotes.includes('\n\n> Along the shore 40'));
  assert.equal(allQuotes.split('example.org/books').length, 2);
  assert.equal(allQuotes.split('Alex Rivers').length, 2);
  // The text itself is the target. Hover and focus must not change its layout.
  const secondQuote = page.locator('.rpr-quote').nth(1);
  const beforeHover = await secondQuote.boundingBox();
  await sidebarQuote.hover();
  assert.equal(await page.locator('.rpr-passage button').count(), 0);
  assert.deepEqual(await secondQuote.boundingBox(), beforeHover);
  await secondQuote.click({ button: 'right' });
  assert.deepEqual(await page.locator('.menu button').allTextContents(), [
    'Add footnote',
    'Copy highlight',
    'Copy with source',
    'Select text',
    'Remove highlight',
  ]);
  assert.equal(
    await menuItem('Add footnote').getAttribute('data-icon'),
    'asterisk',
  );
  await menuItem('Copy highlight').click();
  assert.equal(
    await page.evaluate(() => copied),
    await secondQuote.textContent(),
  );
  await sidebarQuote.focus();
  await page.keyboard.press('Shift+F10');
  await menuItem('Select text').click();
  await page.waitForFunction(
    () =>
      getSelection().toString() ===
      document.querySelector('.rpr-quote').textContent,
  );
  const selectedAt = await page.evaluate(() => reader.page.scrollTop);
  await sidebarQuote.evaluate((q) => q.click());
  assert.equal(await page.evaluate(() => reader.page.scrollTop), selectedAt);
  await page.keyboard.press('Escape');
  await copyAll.focus();
  for (const width of [210, 280, 310, 400]) {
    await page
      .locator('.rpr-list:visible')
      .evaluate((node, w) => (node.style.flexBasis = w + 'px'), width);
    await sidebarQuote.hover();
    assert.equal(await sidebarQuote.getAttribute('role'), 'button');
    const positions = await page
      .locator('.rpr-data dt')
      .evaluateAll((nodes) =>
        nodes.map((el) => el.getBoundingClientRect().top),
      );
    if (width >= 310) assert.equal(new Set(positions).size, 1);
    if (width === 210) assert.equal(new Set(positions).size, 3);
    if (width === 210)
      await page
        .locator('.rpr-list:visible')
        .screenshot({ path: '.build/narrow.png' });
    await checkAlignment([
      '.rpr-credit .rpr-byline',
      '.rpr-name',
      '.rpr-data dt',
      '.rpr-passage',
    ]);
    assert.ok(
      await page
        .locator('.rpr-article')
        .evaluate((node) => node.scrollWidth <= node.clientWidth),
    );
  }
  await page
    .locator('.rpr-list:visible')
    .evaluate((node) => node.style.removeProperty('flex-basis'));
  await page
    .locator('.rpr-list:visible')
    .screenshot({ path: '.build/article.png' });
  await page.evaluate(async () => {
    const target = document.querySelector('.rpr-quote');
    getSelection().selectAllChildren(target);
    other.stat.mtime++;
    await plugin.reload();
  });
  assert.equal(
    await page.evaluate(() => getSelection().toString()),
    await sidebarQuote.textContent(),
  );
  await page.evaluate(() => getSelection().removeAllRanges());
  await sidebarQuote.click();
  await page.waitForFunction(() => reader.page.scrollTop > 1000);
  const currentPassage = page.locator(
    '.rpr-passage[aria-current="location"] .rpr-quote',
  );
  await page.waitForFunction(() =>
    document
      .querySelector('.rpr-passage[aria-current]')
      ?.textContent.includes('shore 34'),
  );
  assert.equal(await currentPassage.count(), 1);
  await page
    .locator('.rpr-reading mark')
    .last()
    .evaluate((n) => n.scrollIntoView({ block: 'center' }));
  await page.waitForFunction(() =>
    document
      .querySelector('.rpr-passage[aria-current]')
      ?.textContent.includes('shore 40'),
  );

  assert.ok(
    await page
      .locator('.rpr-reading mark')
      .first()
      .evaluate((n) => n.getBoundingClientRect().top < innerHeight),
  );
  await page.evaluate(async () => {
    reader.page.scrollTop = 0;
  });
  await page.waitForFunction(
    () => !document.querySelector('.rpr-passage[aria-current]'),
  );
  await page.evaluate(async () => {
    await plugin.open('note', file);
    await commands.open.callback();
  });
  await page.waitForFunction(
    () =>
      document.querySelector('.rpr-name')?.textContent ===
      'A walk before sunset',
  );
  await page.evaluate(async () => {
    await plugin.open('note', other);
    right.collapse();
  });
  await page.waitForFunction(
    () => document.querySelector('.rpr-name')?.textContent === 'Quiet places',
  );
  const before = await writes();
  await page.evaluate(async () => {
    notes.set(other, notes.get(other) + '\nExternal edit');
    const t = reader.body.querySelector('p').firstChild;
    getSelection().setBaseAndExtent(t, 0, t, 7);
  });
  await page.click('[aria-label="Highlight"]');
  await page.waitForFunction(() =>
    notices.some((n) => n.includes('clipping changed')),
  );
  assert.equal(await writes(), before);
  await page.evaluate(async () => {
    side.detach();
    await plugin.open('note', file);
    await commands.article.callback();
    right.collapse();
    await commands.article.callback();
  });
  await page.waitForSelector('.rpr-article');
  assert.equal(
    await page.locator('.rpr-name').textContent(),
    'A walk before sunset',
  );
  assert.equal(await page.locator('.rpr-results').count(), 0);
  assert.equal(await writes(), before);
  // Local-only progress is also restored by Undo, without reviving closed panes.
  await page.evaluate(async () => {
    notes.set(
      file,
      notes.get(file).replace('status: "done"', 'status: pending'),
    );
    file.stat.mtime++;
    config.sync = false;
    plugin.cfg.sync = false;
    plugin.local.positions = {
      [file.path]: { percent: 41, position: '', at: 10 },
    };
    await plugin.open('note', file);
    await reader.archive();
  });
  assert.ok(await page.evaluate(() => !plugin.local.positions[file.path]));
  await page.click('.rpr-undo button');
  await page.waitForFunction(
    () => plugin.local.positions[file.path]?.percent === 41,
  );
  assert.equal(await page.locator('.rpr-results').count(), 0);
  await showPane('Queue');
  await page
    .locator('.rpr-row')
    .first()
    .click({ modifiers: ['Meta'] });
  await page.waitForFunction(() => window.lastRequestedPane === 'tab');
  // Missing bylines and narrow layouts should use real metadata and never clip the title.
  await page.evaluate(async () => {
    const list = plugin.list();
    const row = plugin.rows[0];
    const node = list.nodes.get(row.file);
    list.updateRow(node, { ...row, author: '', site: 'example.org' });
    if (node.author.textContent !== 'example.org')
      throw Error('Missing source fallback');
    list.updateRow(node, { ...row, author: '', site: '' });
    if (node.author.textContent) throw Error('Unexpected placeholder');
    list.updateRow(node, row);
    const panel = plugin.article();
    await commands.article.callback();
    panel.showArticle(
      {
        ...row,
        title: 'Very long title '.repeat(8),
        author: 'Alex Rivers, Sam Carter, Kim James, Jo Lee, Evelyn Wells',
      },
      { tags: ['#reading', '#longform'], marks: [] },
    );
    panel.contentEl.style.flexBasis = '210px';
  });
  assert.ok(
    await page.locator('.rpr-article').evaluate((panel) => {
      const name = panel.querySelector('.rpr-name'),
        credit = panel.querySelector('.rpr-byline'),
        archive = panel.querySelector('.rpr-tags + .rpr-finish');
      return (
        archive?.offsetWidth === name.offsetWidth &&
        panel.querySelectorAll('.rpr-details button').length === 2 &&
        [panel, name, credit].every((el) => el.scrollWidth <= el.clientWidth) &&
        name.offsetHeight > 40 &&
        credit.offsetHeight > 30
      );
    }),
  );
  assert.deepEqual(await page.evaluate(() => window.clipboardCalls), [
    'writeText',
    'writeText',
    'writeText',
    'writeText',
  ]);
  // Delete only disposable in-memory files and exercise both entry points.
  const sandbox = await browser.newPage({
    viewport: { width: 1100, height: 750 },
  });
  sandbox.setDefaultTimeout(4000);
  await setup(sandbox);
  await sandbox.evaluate(async () => {
    await plugin.open('note', file);
    await commands.article.callback();
    plugin.local.positions = { [file.path]: { percent: 5 } };
  });
  const secondaryHeader = sandbox.locator('.rpr-subheader');
  // Cross the vertical overflow threshold in both directions. Neither
  // the metadata nor the action buttons should shift or rewrap.
  await sandbox.locator('.rpr-article').evaluate((panel) => {
    const pane = panel.parentElement;
    const geometry = () =>
      [
        ...panel.querySelectorAll('.rpr-name, .rpr-fact, .rpr-finish button'),
      ].map((el) => [
        el.offsetLeft,
        el.offsetTop,
        el.offsetWidth,
        el.offsetHeight,
      ]);
    const before = geometry();
    if (before.length < 3 || panel.scrollHeight > panel.clientHeight)
      throw Error('Expected article details to fit');
    pane.style.maxHeight = '100px';
    if (
      panel.scrollHeight <= panel.clientHeight ||
      JSON.stringify(geometry()) !== JSON.stringify(before)
    )
      throw Error('Article shifted when the scrollbar appeared');
    pane.style.removeProperty('max-height');
    if (JSON.stringify(geometry()) !== JSON.stringify(before))
      throw Error('Article shifted after expanding');
  });
  const secondaryTime = secondaryHeader.locator('.rpr-read-time');
  await sandbox.evaluate(() => plugin.configure({ sync: false }));
  assert.equal(await secondaryTime.textContent(), '6 min left');
  await sandbox.evaluate(() => {
    reader.interact();
    reader.page.scrollTop = 20;
  });
  await sandbox.waitForFunction(() => reader.session.pending?.percent < 5);
  await sandbox.evaluate(() => reader.flush());
  assert.equal(
    await sandbox.evaluate(() => plugin.local.positions[file.path].percent),
    5,
  );
  assert.equal(await sandbox.evaluate(() => changes.length), 0);
  await sandbox.evaluate(() => plugin.configure({ remember: false }));
  assert.equal(await secondaryTime.textContent(), '6 min read');
  await sandbox.evaluate(() =>
    plugin.configure({ remember: true, sync: true }),
  );
  assert.equal(await secondaryTime.textContent(), '6 min read');
  await sandbox.evaluate(async () => {
    notes.set(
      file,
      notes
        .get(file)
        .replace('author: Alex Rivers', 'author: github.io')
        .replace(
          'https://example.org/books',
          'https://burkeholland.github.io/post',
        ),
    );
    file.stat.mtime++;
    events.modify.forEach((cb) => cb(file));
    await plugin.reload(false);
  });
  await sandbox.waitForFunction(
    () =>
      document.querySelector('.rpr-credit .rpr-domain')?.textContent ===
      'burkeholland.github.io',
  );
  assert.equal(
    await sandbox
      .locator('.rpr-credit .rpr-byline, .rpr-subheader .rpr-byline')
      .count(),
    0,
  );
  assert.equal(
    await secondaryHeader.locator('a').getAttribute('href'),
    'https://burkeholland.github.io/post',
  );
  const remove = sandbox.locator('.rpr-details .rpr-delete');
  const confirm = sandbox.locator('.modal-container .mod-warning');
  const footerDelete = sandbox.locator('.rpr-footer .rpr-delete');
  await remove.click();
  assert.equal(
    await sandbox.locator('.rpr-delete-path').textContent(),
    'Clippings/A walk before sunset.md',
  );
  await sandbox.getByRole('button', { name: 'Cancel' }).click();
  assert.ok(
    await sandbox.evaluate(
      () => notes.has(file) && plugin.local.positions[file.path].percent === 5,
    ),
  );
  await remove.click();
  await sandbox.evaluate(() => notes.set(file, notes.get(file) + '\nNew edit'));
  await confirm.click();
  await sandbox.waitForFunction(() =>
    notices.some((n) => n.includes('clipping changed')),
  );
  assert.ok(await sandbox.evaluate(() => notes.has(file)));
  await sandbox.evaluate(async () => {
    notes.set(
      file,
      notes
        .get(file)
        .replace('published: 2026-05-22', '')
        .replace('author: github.io', '')
        .replace(
          'https://burkeholland.github.io/post',
          'https://example.org/books',
        ),
    );
    file.stat.mtime++;
    events.modify.forEach((f) => f(file));
    await plugin.reload(false);
  });
  assert.deepEqual(await fields(secondaryHeader), [
    'example.org',
    '6 min read',
  ]);
  assert.equal(await divider(sandbox.locator('.rpr-subheader a')), 'none');
  await remove.click();
  await confirm.click();
  await sandbox.waitForFunction(
    () => !notes.has(file) && plugin.rows.length === 1,
  );
  assert.ok(
    await sandbox.evaluate(
      () =>
        !plugin.local.positions[file.path] &&
        notes.has(next) &&
        notes.has(other),
    ),
  );
  await sandbox.evaluate(async () => {
    right.collapse();
    await plugin.open('note', next);
  });
  await footerDelete.click();
  await confirm.click();
  await sandbox.waitForFunction(() => !notes.has(next) && !plugin.rows.length);
  assert.ok(await sandbox.evaluate(() => notes.size === 1 && notes.has(other)));
  // An edit between preflight and native open must supersede the shared
  // snapshot even when mtime and size stay identical.
  await sandbox.evaluate(async () => {
    const open = leaf.openFile;
    leaf.openFile = async function (f, opts) {
      notes.set(f, notes.get(f).replace('Alex Rivers', 'Alex Fields'));
      events.modify.forEach((cb) => cb(f));
      await open.call(this, f, opts);
    };
    await plugin.open('note', other);
    leaf.openFile = open;
  });
  await sandbox.locator('.rpr-subheader').waitFor();
  assert.equal(
    await sandbox.locator('.rpr-subheader .rpr-byline').textContent(),
    'Alex Fields',
  );
  assert.equal(
    await sandbox.locator('.rpr-credit .rpr-byline').textContent(),
    'Alex Fields',
  );
  assert.equal(await sandbox.locator('.rpr-delete').count(), 0);
  await sandbox.evaluate(async () => {
    notes.set(
      other,
      notes
        .get(other)
        .replace('published: 2026-05-22', '')
        .replace('author: Alex Fields', '')
        .replace('https://example.org/books', 'javascript:void(0)'),
    );
    other.stat.mtime++;
    events.modify.forEach((f) => f(other));
    await plugin.reload(false);
  });
  assert.deepEqual(await fields(secondaryHeader), ['6 min read']);
  assert.equal(await divider(secondaryTime), 'none');
  assert.deepEqual(await sandbox.evaluate(() => errors), []);
  await sandbox.close();
  console.log(
    'Subheader refresh, Delete from both locations, cancellation and stale-file protection passed.',
  );
  assert.deepEqual(await page.evaluate(() => errors), []);
  console.log(
    'WebKit fixture passed independent Queue and Article views, keyboard, native mode switching, resume across widths, highlighting, copy, removal, archive, conflict and archived reading.',
  );
} catch (e) {
  console.log(
    await page.evaluate(() => ({
      notices: window.notices,
      errors: window.errors,
      text: document.body.innerText.slice(0, 130),
    })),
  );
  throw e;
} finally {
  await browser.close();
}
