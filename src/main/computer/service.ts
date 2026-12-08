import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  DESKTOP_CAP,
  DESKTOP_IDLE_MS,
  buildPlaybook,
  chooseReclaim,
  cleanLine,
  desktopInputToXdo,
  isAgentId,
  machineBusy,
  parseDesktopInput,
  parseRpcRequest,
  safeOpenUrl,
  shouldIdleStop,
  takeControlBlock,
  type ComputerRpcResponse,
  type DesktopInput,
  type DesktopMode,
  type DesktopPhase,
  type DesktopStatus,
  type TeachStopResult
} from '../../shared/agentDesktop';
import { DESKTOP_TURNED_OFF } from '../../shared/desktopAccess';
import { desktopDevLog } from './devLog';
import { persistTaughtSkill } from './persistTaught';
import { computerHome, rpcInDir, rpcOutDir } from './paths';
import type { SandboxProvider } from './provider';
import { SkillsStore } from './skillsStore';

interface Machine {
  agentId: string;
  phase: DesktopPhase;
  detail: string;
  mode: DesktopMode;
  viewers: number;
  execution: boolean;
  waitingTakeover: boolean;
  lastActiveAt: number;
  actions: DesktopInput[];
}

export interface ComputerDeps {
  hiveRoot: () => string | null;
  provider: SandboxProvider;
  ingestText: (text: string, opts: { title?: string; tags?: string[] }) => { docId: string };
  /** False when this person's desktop switch is off. Absent means allowed, so
   *  tests that boot a fake machine are unchanged. */
  allowed?: (agentId: string) => boolean;
  now?: () => number;
  replayGapMs?: number;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'The desktop could not start.';
}

function writeJsonAtomic(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(value));
  renameSync(tmp, file);
}

function rpcResult(id: string, ok: boolean, detail: string, extra?: Partial<ComputerRpcResponse>): ComputerRpcResponse {
  return { id, ok, code: extra?.code ?? (ok ? 0 : 1), detail, stdout: extra?.stdout ?? '', stderr: extra?.stderr ?? '' };
}

export class ComputerService {
  private readonly now: () => number;
  private readonly replayGapMs: number;
  private readonly skills: SkillsStore;
  private readonly machines = new Map<string, Machine>();
  private readonly boots = new Map<string, Promise<void>>();
  private dockerOk = false;
  private dockerDetail = 'Docker has not been checked yet.';
  private dockerCheckedAt = 0;
  private reconciled = false;
  private rpcTimer: ReturnType<typeof setInterval> | null = null;
  private idleTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly deps: ComputerDeps, opts?: { loop?: boolean }) {
    this.now = deps.now ?? (() => Date.now());
    this.replayGapMs = deps.replayGapMs ?? 120;
    this.skills = new SkillsStore(deps.hiveRoot);
    if (opts?.loop !== false) this.startLoops();
  }

  startLoops(): void {
    this.rpcTimer = setInterval(() => { void this.pollOnce(); }, 400);
    this.idleTimer = setInterval(() => { void this.tickIdle(); }, 30_000);
    this.rpcTimer.unref?.();
    this.idleTimer.unref?.();
  }

  async dispose(): Promise<void> {
    if (this.rpcTimer) clearInterval(this.rpcTimer);
    if (this.idleTimer) clearInterval(this.idleTimer);
    this.rpcTimer = null;
    this.idleTimer = null;
    const listed = await this.deps.provider.listRunning().catch(() => [] as string[]);
    const ids = new Set<string>([...listed, ...[...this.machines.values()].filter((m) => m.phase === 'running').map((m) => m.agentId)]);
    for (const id of ids) {
      try { await this.deps.provider.stop(id); } catch { /* quitting */ }
      const m = this.machines.get(id);
      if (m) m.phase = 'stopped';
    }
  }

  async status(agentId: string): Promise<DesktopStatus> {
    if (!isAgentId(agentId)) return this.toStatus(agentId, this.fresh(agentId), 'Unknown agent.');
    await this.refreshDocker(false);
    return this.toStatus(agentId, this.machine(agentId));
  }

  async ensure(agentId: string): Promise<DesktopStatus> {
    if (!isAgentId(agentId)) return this.toStatus(agentId, this.fresh(agentId), 'Unknown agent.');
    const existing = this.boots.get(agentId);
    if (existing) {
      await existing;
      return this.status(agentId);
    }
    const job = this.boot(agentId).finally(() => { this.boots.delete(agentId); });
    this.boots.set(agentId, job);
    await job;
    return this.status(agentId);
  }

  async stop(agentId: string): Promise<DesktopStatus> {
    if (!isAgentId(agentId)) return this.toStatus(agentId, this.fresh(agentId), 'Unknown agent.');
    const m = this.machine(agentId);
    if (m.phase !== 'running' && m.phase !== 'starting') return this.status(agentId);
    m.phase = 'stopping';
    try { await this.deps.provider.stop(agentId); } catch (err) { m.detail = errorMessage(err); }
    m.phase = 'stopped';
    m.mode = 'watch';
    m.execution = false;
    m.waitingTakeover = false;
    m.detail = 'Desktop is off.';
    return this.status(agentId);
  }

  async watch(agentId: string, on: boolean): Promise<{ ok: boolean }> {
    if (!isAgentId(agentId)) return { ok: false };
    const m = this.machine(agentId);
    if (on === true) m.viewers += 1;
    else {
      m.viewers = Math.max(0, m.viewers - 1);
      if (m.viewers === 0) m.lastActiveAt = this.now();
    }
    return { ok: true };
  }

  async frame(agentId: string): Promise<{ ok: boolean; pngBase64: string | null; error?: string }> {
    if (!isAgentId(agentId)) return { ok: false, pngBase64: null, error: 'Unknown agent.' };
    const m = this.machine(agentId);
    if (m.phase !== 'running') return { ok: false, pngBase64: null, error: m.detail };
    const buf = await this.deps.provider.frame(agentId);
    if (!buf) return { ok: false, pngBase64: null, error: 'No frame yet.' };
    return { ok: true, pngBase64: buf.toString('base64') };
  }

  async input(agentId: string, raw: unknown): Promise<{ ok: boolean; error?: string }> {
    if (!isAgentId(agentId)) return { ok: false, error: 'Unknown agent.' };
    const event = parseDesktopInput(raw);
    if (!event) return { ok: false, error: 'That input is not valid.' };
    const m = this.machine(agentId);
    if (m.phase !== 'running') return { ok: false, error: 'The desktop is not running.' };
    if (m.mode !== 'control' && m.mode !== 'teach') return { ok: false, error: 'Take control before typing.' };
    const args = desktopInputToXdo(event);
    if (!args) return { ok: false, error: 'That key is not supported.' };
    try {
      await this.deps.provider.input(agentId, args);
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
    m.lastActiveAt = this.now();
    if (m.mode === 'teach' && m.actions.length < 40) m.actions.push(event);
    return { ok: true };
  }

  async takeControl(agentId: string): Promise<DesktopStatus> {
    if (!isAgentId(agentId)) return this.toStatus(agentId, this.fresh(agentId), 'Unknown agent.');
    const m = this.machine(agentId);
    const block = m.phase === 'running' ? takeControlBlock(m) : 'Start the desktop first.';
    if (block !== null) {
      m.detail = block;
      return this.toStatus(agentId, m, block);
    }
    m.mode = 'control';
    m.detail = 'You have the desktop.';
    m.lastActiveAt = this.now();
    return this.status(agentId);
  }

  async release(agentId: string): Promise<DesktopStatus> {
    if (!isAgentId(agentId)) return this.toStatus(agentId, this.fresh(agentId), 'Unknown agent.');
    const m = this.machine(agentId);
    m.mode = 'watch';
    m.waitingTakeover = false;
    m.detail = m.phase === 'running' ? 'Desktop is running.' : 'Desktop is off.';
    return this.status(agentId);
  }

  async teachStart(agentId: string): Promise<DesktopStatus> {
    const status = await this.takeControl(agentId);
    if (status.mode !== 'control') return status;
    const m = this.machine(agentId);
    if (m.mode !== 'control' && m.mode !== 'teach') return this.status(agentId);
    m.mode = 'teach';
    m.actions = [];
    m.detail = 'Teaching. Show the task, then save it.';
    return this.status(agentId);
  }

  async teachStop(agentId: string, body: { title?: unknown; whenToUse?: unknown }): Promise<TeachStopResult> {
    if (!isAgentId(agentId)) return { ok: false, error: 'Unknown agent.' };
    const m = this.machine(agentId);
    if (m.mode !== 'teach') return { ok: false, error: 'Start teaching before saving.' };
    const title = typeof body.title === 'string' ? cleanLine(body.title, 80) : '';
    const whenToUse = typeof body.whenToUse === 'string' ? cleanLine(body.whenToUse, 400) : '';
    if (title.length < 1 || whenToUse.length < 1) return { ok: false, error: 'Name the lesson and say when to use it.' };
    const root = this.deps.hiveRoot();
    if (!root) return { ok: false, error: 'No office is open.' };
    const playbook = buildPlaybook({
      agentId,
      title,
      whenToUse,
      actions: m.actions,
      nowIso: new Date(this.now()).toISOString()
    });
    try {
      const saved = persistTaughtSkill(root, playbook, (book) => this.skills.save(book), this.deps.ingestText);
      m.mode = 'watch';
      m.actions = [];
      m.detail = 'Desktop is running.';
      return {
        ok: true,
        skillId: saved.skillId,
        docId: saved.docId,
        memoryPath: saved.memoryPath,
        ...(saved.knowledgeError ? { knowledgeError: saved.knowledgeError } : {})
      };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }

  async tickIdle(): Promise<string[]> {
    await this.reconcileOnce();
    const stopped: string[] = [];
    const now = this.now();
    for (const m of this.machines.values()) {
      if (shouldIdleStop({ phase: m.phase, busy: machineBusy(m), lastActiveAt: m.lastActiveAt }, now, DESKTOP_IDLE_MS)) {
        await this.stop(m.agentId);
        stopped.push(m.agentId);
      }
    }
    return stopped;
  }

  async pollOnce(): Promise<number> {
    const root = this.deps.hiveRoot();
    if (!root) return 0;
    await this.reconcileOnce();
    let names: string[] = [];
    try { names = readdirSync(join(root, 'agents')); } catch { return 0; }
    let handled = 0;
    for (const agentId of names) {
      if (!isAgentId(agentId)) continue;
      const dir = rpcInDir(root, agentId);
      let files: string[] = [];
      try { files = readdirSync(dir); } catch { continue; }
      for (const file of files) {
        if (!file.endsWith('.json') || file.includes('.tmp')) continue;
        const full = join(dir, file);
        let text = '';
        try { text = readFileSync(full, 'utf8'); } catch { continue; }
        if (text.length > 64_000) {
          try { unlinkSync(full); } catch { /* gone */ }
          continue;
        }
        let raw: unknown;
        try { raw = JSON.parse(text); } catch { continue; }
        const req = parseRpcRequest(raw);
        if (!req) {
          try { unlinkSync(full); } catch { /* gone */ }
          continue;
        }
        const outFile = join(rpcOutDir(root, agentId), `${req.id}.json`);
        if (existsSync(outFile)) {
          try { unlinkSync(full); } catch { /* gone */ }
          continue;
        }
        const res = await this.handleRpc(agentId, req);
        writeJsonAtomic(outFile, res);
        try { unlinkSync(full); } catch { /* gone */ }
        handled += 1;
      }
    }
    return handled;
  }

  async handleRpc(agentId: string, raw: unknown): Promise<ComputerRpcResponse> {
    const req = parseRpcRequest(raw);
    if (!req) return rpcResult('invalid', false, 'Invalid desktop request.');
    if (!isAgentId(agentId)) return rpcResult(req.id, false, 'Unknown agent.');
    switch (req.op) {
      case 'status': {
        const st = await this.status(agentId);
        return rpcResult(req.id, true, `${st.phase}: ${st.detail}`, { code: 0 });
      }
      case 'ensure': {
        const st = await this.ensure(agentId);
        return rpcResult(req.id, st.phase === 'running', st.detail, { code: st.phase === 'running' ? 0 : 1 });
      }
      case 'exec':
        return this.agentExec(agentId, req.id, req.command ?? '');
      case 'open':
        return this.agentOpen(agentId, req.id, req.url ?? '');
      case 'shot':
        return this.agentShot(agentId, req.id);
      case 'handoff': {
        const m = this.machine(agentId);
        m.waitingTakeover = true;
        return rpcResult(req.id, true, 'The owner can take the screen.', { code: 0 });
      }
      case 'replay':
        return this.replay(agentId, req.id, req.skillId ?? '');
      default: {
        const neverOp: never = req.op;
        return rpcResult(req.id, false, `Unknown op ${String(neverOp)}`);
      }
    }
  }

  private async agentExec(agentId: string, id: string, command: string): Promise<ComputerRpcResponse> {
    const gate = this.agentGate(agentId);
    if (gate) return rpcResult(id, false, gate);
    const m = this.machine(agentId);
    m.execution = true;
    m.waitingTakeover = false;
    try {
      const res = await this.deps.provider.exec(agentId, command);
      m.lastActiveAt = this.now();
      return rpcResult(id, res.code === 0, res.code === 0 ? 'Command finished.' : 'Command failed.', res);
    } finally {
      m.execution = false;
    }
  }

  private async agentOpen(agentId: string, id: string, url: string): Promise<ComputerRpcResponse> {
    const gate = this.agentGate(agentId);
    if (gate) return rpcResult(id, false, gate);
    const safe = safeOpenUrl(url);
    if (!safe) return rpcResult(id, false, 'Only http and https addresses can be opened.');
    const m = this.machine(agentId);
    m.execution = true;
    try {
      await this.deps.provider.openUrl(agentId, safe);
      m.lastActiveAt = this.now();
      return rpcResult(id, true, `Opened ${safe}`);
    } catch (err) {
      return rpcResult(id, false, errorMessage(err));
    } finally {
      m.execution = false;
    }
  }

  private async agentShot(agentId: string, id: string): Promise<ComputerRpcResponse> {
    const gate = this.agentGate(agentId);
    if (gate) return rpcResult(id, false, gate);
    const root = this.deps.hiveRoot();
    if (!root) return rpcResult(id, false, 'No office is open.');
    const hostPng = join(computerHome(root, agentId), 'last-shot.png');
    const m = this.machine(agentId);
    m.execution = true;
    try {
      await this.deps.provider.shot(agentId, hostPng);
      m.lastActiveAt = this.now();
      return rpcResult(id, true, hostPng, { stdout: hostPng });
    } catch (err) {
      return rpcResult(id, false, errorMessage(err));
    } finally {
      m.execution = false;
    }
  }

  private async replay(agentId: string, id: string, skillId: string): Promise<ComputerRpcResponse> {
    const book = this.skills.get(skillId);
    if (!book) return rpcResult(id, false, `No skill ${skillId}.`);
    const st = await this.ensure(agentId);
    if (st.phase !== 'running') return rpcResult(id, false, st.detail);
    const gate = this.agentGate(agentId);
    if (gate) return rpcResult(id, false, gate);
    const m = this.machine(agentId);
    m.execution = true;
    m.waitingTakeover = false;
    let done = 0;
    try {
      for (const raw of book.actions) {
        if (m.mode === 'control' || m.mode === 'teach') break;
        const action = parseDesktopInput(raw);
        if (!action) continue;
        const args = desktopInputToXdo(action);
        if (!args) continue;
        await this.deps.provider.input(agentId, args);
        done += 1;
        if (this.replayGapMs > 0) await new Promise((r) => setTimeout(r, this.replayGapMs));
      }
      m.lastActiveAt = this.now();
      const detail = book.actions.length === 0
        ? `No recorded actions in ${book.title}. Steps: ${book.steps.join(' | ')}`
        : `Replayed ${done} actions from ${book.title}.`;
      return rpcResult(id, true, detail, { stdout: book.steps.join('\n') });
    } catch (err) {
      return rpcResult(id, false, errorMessage(err));
    } finally {
      m.execution = false;
    }
  }

  private agentGate(agentId: string): string | null {
    const m = this.machine(agentId);
    if (m.phase !== 'running') return 'The desktop is not running. Run ensure first.';
    if (m.mode === 'control' || m.mode === 'teach') return 'The owner has the desktop. Wait until they release it.';
    return null;
  }

  private async boot(agentId: string): Promise<void> {
    desktopDevLog(`${agentId}: boot`);
    await this.reconcileOnce();
    const m = this.machine(agentId);
    if (this.deps.allowed?.(agentId) === false) {
      desktopDevLog(`${agentId}: desktop is turned off`);
      if (m.phase === 'running') {
        try { await this.deps.provider.stop(agentId); } catch { /* already gone */ }
      }
      m.phase = 'stopped';
      m.mode = 'watch';
      m.execution = false;
      m.detail = DESKTOP_TURNED_OFF;
      return;
    }
    if (m.phase === 'running') {
      desktopDevLog(`${agentId}: already running`);
      m.lastActiveAt = this.now();
      return;
    }
    await this.refreshDocker(true);
    if (this.dockerOk !== true) {
      desktopDevLog(`${agentId}: runtime unavailable: ${this.dockerDetail}`);
      m.phase = 'stopped';
      m.detail = this.dockerDetail;
      return;
    }
    const image = await this.deps.provider.ensureImage();
    if (image.ok !== true) {
      desktopDevLog(`${agentId}: guest unavailable: ${image.detail}`);
      m.phase = 'stopped';
      m.detail = image.detail;
      return;
    }
    const running = [...this.machines.values()]
      .filter((x) => x.phase === 'running' && x.agentId !== agentId)
      .map((x) => ({ agentId: x.agentId, busy: machineBusy(x), lastActiveAt: x.lastActiveAt }));
    const decision = chooseReclaim(running, DESKTOP_CAP);
    if (decision.ok !== true) {
      desktopDevLog(`${agentId}: not started: ${decision.reason}`);
      m.phase = 'stopped';
      m.detail = decision.reason;
      return;
    }
    if (decision.stopId) {
      desktopDevLog(`${agentId}: stopping idle desktop ${decision.stopId}`);
      await this.stop(decision.stopId);
    }
    const root = this.deps.hiveRoot();
    if (!root) {
      desktopDevLog(`${agentId}: no office is open`);
      m.phase = 'stopped';
      m.detail = 'No office is open.';
      return;
    }
    m.phase = 'starting';
    m.detail = 'Starting desktop…';
    try {
      const home = computerHome(root, agentId);
      mkdirSync(home, { recursive: true });
      desktopDevLog(`${agentId}: starting guest, home ${home}`);
      await this.deps.provider.start(agentId, home);
      m.phase = 'running';
      m.mode = 'watch';
      m.detail = 'Desktop is running.';
      m.lastActiveAt = this.now();
      desktopDevLog(`${agentId}: running`);
    } catch (err) {
      const message = errorMessage(err);
      desktopDevLog(`${agentId}: failed: ${message}`);
      m.phase = 'stopped';
      m.detail = message;
    }
  }

  private async reconcileOnce(): Promise<void> {
    if (this.reconciled) return;
    this.reconciled = true;
    const ids = await this.deps.provider.listRunning().catch(() => [] as string[]);
    for (const id of ids) {
      if (this.machines.has(id)) continue;
      const m = this.fresh(id);
      m.phase = 'running';
      m.detail = 'Desktop is running.';
      this.machines.set(id, m);
    }
  }

  private async refreshDocker(force: boolean): Promise<void> {
    const now = this.now();
    if (force !== true && this.dockerCheckedAt !== 0 && now - this.dockerCheckedAt < 15_000) return;
    const docker = await this.deps.provider.detect();
    this.dockerOk = docker.ok;
    this.dockerDetail = docker.detail;
    this.dockerCheckedAt = now;
  }

  private fresh(agentId: string): Machine {
    return {
      agentId,
      phase: 'stopped',
      detail: 'Desktop is off.',
      mode: 'watch',
      viewers: 0,
      execution: false,
      waitingTakeover: false,
      lastActiveAt: this.now(),
      actions: []
    };
  }

  private machine(agentId: string): Machine {
    let m = this.machines.get(agentId);
    if (!m) {
      m = this.fresh(agentId);
      this.machines.set(agentId, m);
    }
    return m;
  }

  private runningCount(): number {
    let n = 0;
    for (const m of this.machines.values()) if (m.phase === 'running') n += 1;
    return n;
  }

  private toStatus(agentId: string, m: Machine, detailOverride?: string): DesktopStatus {
    const block = m.phase === 'running' ? takeControlBlock(m) : 'Start the desktop first.';
    return {
      agentId,
      dockerOk: this.dockerOk,
      phase: m.phase,
      detail: detailOverride ?? m.detail,
      mode: m.mode,
      canTakeControl: m.phase === 'running' && block === null,
      takeControlBlock: m.phase === 'running' ? block : block,
      runningCount: this.runningCount(),
      cap: DESKTOP_CAP
    };
  }
}
