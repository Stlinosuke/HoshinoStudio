// Only inactive edits live here. The active editor remains the source of truth.
export class Drafts {
  #items = new Map();
  #workspace = '';
  bind(workspace) {
    if (workspace === this.#workspace) return;
    if (this.#items.size) throw new Error('Pending drafts');
    this.#workspace = workspace;
  }
  has(file) { return this.#items.has(file); }
  get(file) { return this.#items.get(file); }
  hold(edit) { this.#items.set(edit.post.filename, edit); }
  take(file) {
    const value = this.get(file);
    this.#items.delete(file);
    return value;
  }
  clear() { this.#items.clear(); }
  files(current) {
    const files = [...this.#items.keys()];
    if (current && !this.has(current)) files.push(current);
    return files;
  }
  async flush(write) {
    const failures = [];
    for (const [file, edit] of [...this.#items]) {
      try {
        await write(file, edit.payload);
        if (this.get(file) === edit) this.take(file);
      } catch (error) {
        failures.push({ file, error });
      }
    }
    return failures;
  }
}

export function workspaceStatus(workspace, activeId) {
  if (!workspace?.valid) return 'missing';
  return workspace.id === activeId ? 'current' : 'standby';
}
