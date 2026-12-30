import { belongs, parse, summary } from './notes.js';

// Cache lightweight rows across the folder, but retain only one full clipping.
// A reader, sidebar and queue requesting the same revision share a single read.
export class Library {
  constructor(vault, metadata) {
    this.metadata = metadata;
    this.vault = vault;
    // Dirty files still need reading. Changed files need publishing to Queue.
    this.changed = new Set();
    this.rows = new Map();
    this.localRows = new WeakMap();
    this.pending = new Map();
    this.dirty = new Set();
    this.rescan = true;
  }
  // Only an inactive clipping's status is needed to exclude it from Queue
  // and list its status in Settings. Never use cached YAML for a write.
  indexInactive(file, cfg) {
    if (
      !this.metadata?.getFileCache ||
      this.rows.has(file) ||
      this.pending.has(file) ||
      this.changed.has(file)
    )
      return false;
    const meta = this.metadata.getFileCache(file)?.frontmatter;
    const status = meta?.[cfg.property];
    if (
      meta?.type !== 'clipping' ||
      typeof status !== 'string' ||
      !status.trim() ||
      status === cfg.queueStatus
    )
      return false;
    this.rows.set(file, {
      stamp: this.stamp(file),
      row: { file, status },
      partial: true,
    });
    this.changed.add(file);
    return true;
  }
  promote(status) {
    for (const [file, entry] of this.rows)
      if (entry.partial && entry.row.status === status)
        this.invalidate(file, false);
  }
  hasChanges() {
    return this.rescan || this.dirty.size || this.changed.size || this.running;
  }
  stamp(file) {
    return [file.path, file.stat.mtime, file.stat.size].join('|');
  }
  invalidate(file, structural, removed = false) {
    this.changed.add(file);
    if (structural) this.rescan = true;
    if (this.active?.file === file) this.active = null;
    this.pending.delete(file);
    this.rows.delete(file);
    if (removed) this.dirty.delete(file);
    else if (!this.rescan) this.dirty.add(file);
  }
  publish(record) {
    const { file, stamp, row } = record;
    const previous = this.rows.get(file);
    if (previous?.stamp !== stamp || previous.partial) this.changed.add(file);
    this.rows.set(file, { stamp, row });
    if (record.keep) this.active = record;
  }
  saved(file, note, row, activate = false) {
    if (activate) this.requested = file;
    this.pending.delete(file);
    const record = {
      file,
      stamp: this.stamp(file),
      note,
      row,
      keep: activate || !this.active || this.active.file === file,
    };
    this.publish(record);
    this.dirty.delete(file);
    this.changed.add(file);
    return record;
  }
  async read(file, cfg, keep = true) {
    if (keep) this.requested = file;
    const stamp = this.stamp(file);
    if (this.active?.file === file && this.active.stamp === stamp)
      return this.active;
    let job = this.pending.get(file);
    if (!job || job.stamp !== stamp) {
      job = { stamp, keep };
      this.pending.set(file, job);
      job.promise = this.vault
        .cachedRead(file)
        .then((raw) => {
          if (this.pending.get(file) !== job || this.stamp(file) !== stamp) {
            if (
              !belongs(file, cfg) ||
              (this.vault.getFileByPath &&
                this.vault.getFileByPath(file.path) !== file)
            )
              return {};
            return this.read(file, cfg, job.keep && this.requested === file);
          }
          const note = parse(raw);
          const cached = this.rows.get(file);
          // Always use the actual frontmatter for write eligibility. Reuse
          // only the word count when the file revision still matches.
          const row =
            note &&
            summary(
              file,
              note,
              cfg,
              cached?.stamp === stamp ? cached.row?.minutes : undefined,
            );
          const record = {
            file,
            stamp,
            note,
            row,
            keep: job.keep && this.requested === file,
          };
          this.publish(record);
          return record;
        })
        .finally(() => {
          if (this.pending.get(file) === job) this.pending.delete(file);
        });
    }
    if (keep) job.keep = true;
    return job.promise;
  }
  // Structural events and explicit refreshes reconcile the folder. Ordinary
  // edits only revisit the affected files, including edits during a scan.
  async refresh(cfg, full) {
    if (full && !this.scanning) this.rescan = true;
    if (!this.running && !this.rescan && !this.dirty.size) return;
    if (!this.running) {
      this.running = this.drain(cfg).finally(() => {
        this.running = null;
        this.scanning = false;
      });
    }
    await this.running;
    if (this.rescan || this.dirty.size) await this.refresh(cfg, false);
  }
  async drain(cfg) {
    while (this.rescan || this.dirty.size) {
      const cold = this.rescan && !this.indexed;
      const files = new Set(this.dirty);
      this.dirty.clear();
      if (this.rescan) {
        this.scanning = true;
        this.rescan = false;
        files.clear();
        const walk = (folder) => {
          for (const f of folder?.children || []) {
            if (f.children) walk(f);
            else if (belongs(f, cfg)) files.add(f);
          }
        };
        walk(this.vault.getAbstractFileByPath(cfg.folder));
        for (const file of this.rows.keys())
          if (!files.has(file)) {
            this.rows.delete(file);
            this.changed.add(file);
          }
      }
      const batch = [];
      for (const file of files) {
        if (this.rescan) break;
        if (
          !belongs(file, cfg) ||
          this.rows.get(file)?.stamp === this.stamp(file) ||
          (this.vault.getFileByPath &&
            this.vault.getFileByPath(file.path) !== file)
        )
          continue;
        if (cold && this.indexInactive(file, cfg)) continue;
        batch.push(
          this.read(file, cfg, false).catch(() => {
            if (this.rows.delete(file)) this.changed.add(file);
          }),
        );
        if (batch.length === 12) {
          await Promise.all(batch);
          batch.length = 0;
        }
      }
      if (batch.length) await Promise.all(batch);
      if (!this.rescan) this.indexed = true;
    }
  }
  // The settings tab only needs counts, never full rows or reading positions.
  async statusCounts(cfg) {
    await this.refresh(cfg, false);
    const counts = new Map();
    for (const { row } of this.rows.values()) {
      if (row?.status)
        counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
    }
    return counts;
  }
  setupHint(cfg) {
    if (!this.vault.getAbstractFileByPath(cfg.folder)?.children)
      return 'Choose a clippings folder in Rock Paper Reader settings.';
    if (!this.rows.size)
      return 'Save a Web Clipper article in ' + cfg.folder + '.';
    let hasClips = false;
    for (const { row } of this.rows.values()) {
      if (!row) continue;
      hasClips = true;
      if (row.status.trim()) return '';
    }
    if (!hasClips)
      return (
        'No clippings found in ' +
        cfg.folder +
        '. Check that your notes have type: clipping.'
      );
    return (
      'Add a text value for “' +
      cfg.property +
      '” to your clippings, or choose a different Status property in Rock Paper Reader settings.'
    );
  }
  item(file, cfg, local) {
    const row = this.rows.get(file)?.row;
    if (!row || cfg.sync) return row;
    const progress = local.positions?.[file.path];
    if (row.progress === progress) return row;
    // Local positions are replaced on save. Keep Queue's identity fast path
    // for highlight-only edits without ever mutating the synced record.
    let displayed = this.localRows.get(row);
    if (!displayed || displayed.progress !== progress) {
      displayed = { ...row, progress };
      this.localRows.set(row, displayed);
    }
    return displayed;
  }
  items(cfg, local) {
    const items = [];
    for (const file of this.rows.keys()) {
      const row = this.item(file, cfg, local);
      if (row) items.push(row);
    }
    return items;
  }
}
