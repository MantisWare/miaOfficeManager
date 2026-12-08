import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isSkillId, type Playbook } from '../../shared/agentDesktop';
import { skillFile, skillsDir } from './paths';

function isPlaybook(raw: unknown): raw is Playbook {
  if (raw === null || typeof raw !== 'object') return false;
  const o = raw as Record<string, unknown>;
  return typeof o.id === 'string' && isSkillId(o.id)
    && typeof o.agentId === 'string'
    && typeof o.title === 'string'
    && typeof o.whenToUse === 'string'
    && Array.isArray(o.steps)
    && Array.isArray(o.actions)
    && Array.isArray(o.checks)
    && typeof o.createdAt === 'string';
}

export class SkillsStore {
  constructor(private hiveRoot: () => string | null) {}

  list(): Playbook[] {
    const root = this.hiveRoot();
    if (!root) return [];
    const dir = skillsDir(root);
    let names: string[] = [];
    try { names = readdirSync(dir); } catch { return []; }
    const out: Playbook[] = [];
    for (const name of names) {
      if (!name.endsWith('.json') || name === 'index.json') continue;
      const book = this.read(root, name.slice(0, -5));
      if (book) out.push(book);
    }
    return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  get(id: string): Playbook | null {
    const root = this.hiveRoot();
    if (!root || !isSkillId(id)) return null;
    return this.read(root, id);
  }

  search(query: string, limit = 12): Playbook[] {
    const q = query.trim().toLowerCase();
    if (q.length < 1) return [];
    return this.list().filter((book) => {
      const hay = [book.title, book.whenToUse, book.agentId, ...book.steps].join('\n').toLowerCase();
      return hay.includes(q);
    }).slice(0, limit);
  }

  save(playbook: Playbook): Playbook {
    const root = this.hiveRoot();
    if (!root) throw new Error('No office is open.');
    if (!isSkillId(playbook.id)) throw new Error('Invalid skill id.');
    const dir = skillsDir(root);
    mkdirSync(dir, { recursive: true });
    let next = playbook;
    if (existsSync(skillFile(root, next.id))) {
      let n = 2;
      while (n < 50 && existsSync(skillFile(root, `${playbook.id}-${n}`))) n += 1;
      const id = `${playbook.id}-${n}`;
      if (!isSkillId(id)) throw new Error('Could not name the skill.');
      next = { ...playbook, id };
    }
    writeFileSync(skillFile(root, next.id), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    const index = this.list().map((book) => ({
      id: book.id, title: book.title, agentId: book.agentId, whenToUse: book.whenToUse, createdAt: book.createdAt
    }));
    writeFileSync(`${dir}/index.json`, `${JSON.stringify({ skills: index }, null, 2)}\n`, 'utf8');
    return next;
  }

  private read(root: string, id: string): Playbook | null {
    if (!isSkillId(id)) return null;
    const file = skillFile(root, id);
    try {
      const raw: unknown = JSON.parse(readFileSync(file, 'utf8'));
      return isPlaybook(raw) ? raw : null;
    } catch {
      return null;
    }
  }
}
