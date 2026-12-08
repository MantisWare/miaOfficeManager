import { appendFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { knowledgeSummary, memoryNote, procedureMarkdown, type Playbook } from '../../shared/agentDesktop';
import { procedureSlug } from '../../shared/memoryIndex';

export function appendMemoryNote(hiveRoot: string, agentId: string, note: string): string {
  const inbox = join(hiveRoot, 'agents', agentId, 'memory', 'inbox.md');
  mkdirSync(dirname(inbox), { recursive: true });
  let prefix = '';
  try {
    if (existsSync(inbox) && statSync(inbox).size > 0) prefix = '\n';
  } catch { /* write a new file */ }
  appendFileSync(inbox, `${prefix}- ${note}\n`, 'utf8');
  return inbox;
}

export function writeProcedure(hiveRoot: string, agentId: string, playbook: Playbook): string {
  const slug = procedureSlug(playbook.id);
  const file = join(hiveRoot, 'agents', agentId, 'memory', 'procedures', `${slug}.md`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, procedureMarkdown(playbook), 'utf8');
  return file;
}

export interface TeachPersistResult {
  skillId: string;
  memoryPath: string;
  procedurePath: string;
  docId: string | null;
  knowledgeError?: string;
}

export function persistTaughtSkill(
  hiveRoot: string,
  playbook: Playbook,
  save: (playbook: Playbook) => Playbook,
  ingestText: (text: string, opts: { title?: string; tags?: string[] }) => { docId: string }
): TeachPersistResult {
  const saved = save(playbook);
  const memoryPath = appendMemoryNote(hiveRoot, saved.agentId, memoryNote(saved));
  const procedurePath = writeProcedure(hiveRoot, saved.agentId, saved);
  const summary = knowledgeSummary(saved);
  try {
    const doc = ingestText(summary.text, { title: summary.title, tags: ['desktop-skill', saved.agentId] });
    return { skillId: saved.id, memoryPath, procedurePath, docId: doc.docId };
  } catch (err) {
    const knowledgeError = err instanceof Error ? err.message : 'Company knowledge could not be updated.';
    return { skillId: saved.id, memoryPath, procedurePath, docId: null, knowledgeError };
  }
}
