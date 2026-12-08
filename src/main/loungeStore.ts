/**
 * Hive lounge briefings: agents append to lounge/inbox.md; tidy merges into index.md.
 */
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { appendHiveFile, emptyHiveFile, readHiveText, writeHiveFile } from './hiveFile';
import {
  nextLoungeId,
  parseLoungeIndex,
  parseLoungeInbox,
  pruneLoungeBriefings,
  renderLoungeIndex,
  type LoungeBriefing
} from '../shared/loungeBriefings';

const LOUNGE_DIR = 'lounge';
const INDEX_REL = `${LOUNGE_DIR}/index.md`;
const INBOX_REL = `${LOUNGE_DIR}/inbox.md`;
const PROCESSING_REL = `${LOUNGE_DIR}/inbox.processing.md`;
const MS_PER_DAY = 86_400_000;

const readText = (path: string): string | null => readHiveText(path);

const dropHeld = (root: string, file: string): void => {
  try {
    rmSync(file, { force: true });
  } catch {
    try {
      emptyHiveFile(root, file);
    } catch {
      /* left as is */
    }
  }
};

export class LoungeStore {
  constructor(private getHiveRoot: () => string | null) {}

  private root(): string | null {
    return this.getHiveRoot();
  }

  private indexPath(root: string): string {
    return join(root, INDEX_REL);
  }

  private inboxPath(root: string): string {
    return join(root, INBOX_REL);
  }

  private processingPath(root: string): string {
    return join(root, PROCESSING_REL);
  }

  ensure(): void {
    const root = this.root();
    if (!root) return;
    const lounge = join(root, LOUNGE_DIR);
    mkdirSync(lounge, { recursive: true });
    const index = this.indexPath(root);
    if (!existsSync(index)) {
      writeHiveFile(root, index, renderLoungeIndex([]));
    }
    const inbox = this.inboxPath(root);
    if (!existsSync(inbox)) {
      writeHiveFile(root, inbox, '');
    }
  }

  list(): LoungeBriefing[] {
    const root = this.root();
    if (!root) return [];
    const text = readText(this.indexPath(root));
    if (text === null) return [];
    return parseLoungeIndex(text);
  }

  appendInbox(block: string): void {
    const root = this.root();
    if (!root) return;
    this.ensure();
    const trimmed = block.trim();
    if (!trimmed) return;
    const prefix = existsSync(this.inboxPath(root)) && (readText(this.inboxPath(root)) ?? '').trim() ? '\n' : '';
    appendHiveFile(root, this.inboxPath(root), `${prefix}${trimmed}\n`);
  }

  tidyInbox(): { added: number } {
    const root = this.root();
    if (!root) return { added: 0 };
    this.ensure();
    const stranded = this.processingPath(root);
    if (existsSync(stranded)) {
      try {
        const text = readText(stranded);
        if (text !== null && text.trim()) {
          appendHiveFile(root, this.inboxPath(root), (existsSync(this.inboxPath(root)) ? '\n' : '') + text);
        }
        dropHeld(root, stranded);
      } catch {
        /* next pass */
      }
    }

    const inbox = this.inboxPath(root);
    const processing = this.processingPath(root);
    let held = '';
    try {
      if (existsSync(inbox)) {
        renameSync(inbox, processing);
        held = readText(processing) ?? '';
      }
    } catch {
      return { added: 0 };
    }

    const restore = () => {
      if (!held.trim()) {
        dropHeld(root, processing);
        return;
      }
      try {
        appendHiveFile(root, inbox, (existsSync(inbox) ? '\n' : '') + held);
      } catch {
        return;
      }
      dropHeld(root, processing);
    };

    const notes = parseLoungeInbox(held);
    if (!notes.length) {
      // Put unusable held text back if any; leave a concurrent inbox alone.
      restore();
      return { added: 0 };
    }

    const existing = this.list();
    const createdAt = new Date().toISOString();
    const added: LoungeBriefing[] = [];
    for (const note of notes) {
      const id = nextLoungeId([...existing, ...added]);
      added.push({ ...note, id, createdAt });
    }

    try {
      writeHiveFile(root, this.indexPath(root), renderLoungeIndex([...existing, ...added]));
    } catch {
      restore();
      return { added: 0 };
    }
    // Inbox was renamed away at the start; do not wipe a file that may have
    // been recreated by an agent append while we tidied.
    dropHeld(root, processing);
    return { added: added.length };
  }

  delete(id: string): boolean {
    const root = this.root();
    if (!root) return false;
    const items = this.list();
    const next = items.filter((b) => b.id !== id);
    if (next.length === items.length) return false;
    writeHiveFile(root, this.indexPath(root), renderLoungeIndex(next));
    return true;
  }

  prune(olderThanDays: number, now = Date.now()): number {
    const root = this.root();
    if (!root) return 0;
    const items = this.list();
    const kept = pruneLoungeBriefings(items, olderThanDays * MS_PER_DAY, now);
    const removed = items.length - kept.length;
    if (removed === 0) return 0;
    writeHiveFile(root, this.indexPath(root), renderLoungeIndex(kept));
    return removed;
  }
}