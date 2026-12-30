import { hint } from './tooltip.js';
import { Modal } from 'obsidian';
import { el } from './ui.js';

// Always require an explicit choice, even if Obsidian's general confirmation
// preference is off. Dismissing the dialog by any other route cancels.
export class DeleteClipping extends Modal {
  constructor(app, path) {
    super(app);
    this.path = path;
    this.choice = new Promise((resolve) => (this.resolve = resolve));
  }
  onOpen() {
    this.titleEl.textContent = 'Delete clipping?';
    el(this.contentEl, 'div', 'rpr-delete-path', this.path);
    el(
      this.contentEl,
      'p',
      '',
      'This removes the clipping, highlights and footnotes from your vault and synced devices. Obsidian will use your file deletion settings.',
    );
    const controls = el(this.contentEl, 'div', 'modal-button-container');
    const cancel = el(controls, 'button', '', 'Cancel');
    const confirm = el(controls, 'button', 'mod-warning', 'Delete file');
    hint(cancel, 'Cancel and keep the file');
    hint(confirm, 'Delete file from vault');
    cancel.onclick = () => this.close();
    confirm.onclick = () => {
      this.resolve(true);
      this.close();
    };
    cancel.focus();
  }
  onClose() {
    this.resolve(false);
  }
}
