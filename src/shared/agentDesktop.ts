/**
 * Pure rules for per-agent desktops: caps, idle stop, playbooks, and input.
 * The Electron service and the agent CLIs both follow this shape.
 */

export const DESKTOP_CAP = 2;
export const DESKTOP_IDLE_MS = 15 * 60 * 1000;
export const DESKTOP_WIDTH = 1280;
export const DESKTOP_HEIGHT = 800;
export const COMPUTER_IMAGE = 'miaofficemanager-computer:local';
/** OCI guest Micro Sandbox pulls. Debian trixie ships Chromium; Firefox is the fallback. */
export const DESKTOP_GUEST_IMAGE = 'debian:trixie-slim';
export const DESKTOP_LABEL = 'miaofficemanager.desktop=1';
export const MAX_TEACH_ACTIONS = 40;

export const DOCKER_MISSING = 'Docker is not running. Install Docker Desktop and start it, then try again.';
export const DESKTOP_BUSY = 'Two desktops are already in use. Close one before starting another.';
export const TAKE_CONTROL_BUSY = 'This agent is using the desktop. Take control when it hands the screen over, or after the task finishes.';

export function imageMissingDetail(image: string = DESKTOP_GUEST_IMAGE): string {
  return `Desktop guest ${image} is not available yet. The first start downloads it.`;
}

export type DesktopPhase = 'stopped' | 'starting' | 'running' | 'stopping';
export type DesktopMode = 'watch' | 'control' | 'teach';

export type DesktopInput =
  | { type: 'click'; x: number; y: number }
  | { type: 'move'; x: number; y: number }
  | { type: 'key'; key: string }
  | { type: 'type'; text: string }
  | { type: 'scroll'; dx: number; dy: number };

export interface Playbook {
  id: string;
  agentId: string;
  title: string;
  whenToUse: string;
  steps: string[];
  actions: DesktopInput[];
  checks: string[];
  createdAt: string;
}

export interface DesktopStatus {
  agentId: string;
  dockerOk: boolean;
  phase: DesktopPhase;
  detail: string;
  mode: DesktopMode;
  canTakeControl: boolean;
  takeControlBlock: string | null;
  runningCount: number;
  cap: number;
}

export type ComputerRpcOp = 'status' | 'ensure' | 'exec' | 'open' | 'shot' | 'handoff' | 'replay';

export interface ComputerRpcRequest {
  id: string;
  op: ComputerRpcOp;
  command?: string;
  url?: string;
  skillId?: string;
}

export interface ComputerRpcResponse {
  id: string;
  ok: boolean;
  code: number;
  detail: string;
  stdout: string;
  stderr: string;
}

export interface TeachStopResult {
  ok: boolean;
  error?: string;
  skillId?: string;
  docId?: string | null;
  memoryPath?: string;
  knowledgeError?: string;
}

export function isAgentId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(id);
}

export function isSkillId(id: string): boolean {
  return /^sk-[a-z0-9-]{1,80}$/.test(id);
}

export function containerName(agentId: string): string {
  return `mom-desk-${agentId}`;
}

/**
 * Docker writes a newline for a missing container and `[]` for a missing image,
 * then exits non-zero. The exit code is the result. Stdout is not.
 */
export function containerPresence(code: number, stdout: string): 'missing' | 'running' | 'stopped' {
  if (code !== 0) return 'missing';
  return stdout.trim() === 'true' ? 'running' : 'stopped';
}

export function imageInspectPresent(code: number): boolean {
  return code === 0;
}

export function dockerRunArgs(agentId: string, homeDir: string, image: string = COMPUTER_IMAGE): string[] {
  return [
    'run', '-d', '--name', containerName(agentId),
    '--label', DESKTOP_LABEL,
    '--memory', '1536m', '--cpus', '1', '--pids-limit', '256',
    '-v', `${homeDir}:/home/agent`,
    image
  ];
}

export function machineBusy(m: { viewers: number; execution: boolean; mode: DesktopMode }): boolean {
  return m.viewers > 0 || m.execution === true || m.mode === 'control' || m.mode === 'teach';
}

export function shouldIdleStop(
  m: { phase: DesktopPhase; busy: boolean; lastActiveAt: number },
  now: number,
  idleMs: number = DESKTOP_IDLE_MS
): boolean {
  return m.phase === 'running' && m.busy === false && now - m.lastActiveAt >= idleMs;
}

export function chooseReclaim(
  running: Array<{ agentId: string; busy: boolean; lastActiveAt: number }>,
  cap: number = DESKTOP_CAP
): { ok: true; stopId: string | null } | { ok: false; reason: string } {
  if (running.length < cap) return { ok: true, stopId: null };
  const free = running.filter((m) => m.busy === false).sort((a, b) => a.lastActiveAt - b.lastActiveAt);
  const victim = free[0];
  if (!victim) return { ok: false, reason: DESKTOP_BUSY };
  return { ok: true, stopId: victim.agentId };
}

export function takeControlBlock(m: { execution: boolean; waitingTakeover: boolean }): string | null {
  if (m.execution === true && m.waitingTakeover === false) return TAKE_CONTROL_BUSY;
  return null;
}

function clampCoord(n: number, max: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.round(n)));
}

const KEY_NAMES: Record<string, string> = {
  Enter: 'Return',
  Backspace: 'BackSpace',
  Escape: 'Escape',
  Tab: 'Tab',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Delete: 'Delete',
  ' ': 'space'
};

export function parseDesktopInput(raw: unknown): DesktopInput | null {
  if (raw === null || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.type === 'click' || o.type === 'move') {
    if (typeof o.x !== 'number' || typeof o.y !== 'number') return null;
    const point = { x: clampCoord(o.x, DESKTOP_WIDTH), y: clampCoord(o.y, DESKTOP_HEIGHT) };
    return o.type === 'click' ? { type: 'click', ...point } : { type: 'move', ...point };
  }
  if (o.type === 'key') {
    if (typeof o.key !== 'string' || o.key.length < 1 || o.key.length > 32) return null;
    return { type: 'key', key: o.key };
  }
  if (o.type === 'type') {
    if (typeof o.text !== 'string' || o.text.length < 1 || o.text.length > 500) return null;
    if (/[\u0000-\u001f]/.test(o.text)) return null;
    return { type: 'type', text: o.text };
  }
  if (o.type === 'scroll') {
    if (typeof o.dx !== 'number' || typeof o.dy !== 'number') return null;
    return {
      type: 'scroll',
      dx: Math.max(-2000, Math.min(2000, Math.round(o.dx))),
      dy: Math.max(-2000, Math.min(2000, Math.round(o.dy)))
    };
  }
  return null;
}

export function desktopInputToXdo(input: DesktopInput): string[] | null {
  switch (input.type) {
    case 'click':
      return ['mousemove', String(input.x), String(input.y), 'click', '1'];
    case 'move':
      return ['mousemove', String(input.x), String(input.y)];
    case 'type':
      return ['type', '--delay', '12', '--', input.text];
    case 'key': {
      if (input.key.length === 1 && input.key !== ' ') {
        return ['type', '--delay', '12', '--', input.key];
      }
      const name = KEY_NAMES[input.key] ?? input.key;
      if (!/^[A-Za-z0-9_]+$/.test(name)) return null;
      return ['key', '--', name];
    }
    case 'scroll': {
      const steps = Math.min(8, Math.max(1, Math.round(Math.abs(input.dy) / 40)));
      const button = input.dy > 0 ? '5' : '4';
      return ['click', '--repeat', String(steps), button];
    }
    default: {
      const neverInput: never = input;
      return neverInput;
    }
  }
}

export function describeAction(input: DesktopInput): string {
  switch (input.type) {
    case 'click':
      return `Click at ${input.x}, ${input.y}`;
    case 'move':
      return `Move to ${input.x}, ${input.y}`;
    case 'type':
      return `Type ${JSON.stringify(input.text)}`;
    case 'key':
      return `Press ${input.key}`;
    case 'scroll':
      return `Scroll by ${input.dx}, ${input.dy}`;
    default: {
      const neverInput: never = input;
      return String(neverInput);
    }
  }
}

export function cleanLine(value: string, max: number): string {
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, max);
}

export function skillId(title: string, nowIso: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
  const stamp = nowIso.replace(/[^0-9]/g, '').slice(0, 14);
  const base = slug.length > 0 ? slug : 'lesson';
  const tail = stamp.length > 0 ? stamp : '0';
  return `sk-${base}-${tail}`;
}

export function buildPlaybook(input: {
  agentId: string;
  title: string;
  whenToUse: string;
  actions: DesktopInput[];
  nowIso: string;
  id?: string;
}): Playbook {
  const title = cleanLine(input.title, 80);
  const whenToUse = cleanLine(input.whenToUse, 400);
  const actions = input.actions.slice(0, MAX_TEACH_ACTIONS);
  const steps = actions.length > 0
    ? actions.map(describeAction)
    : [`Do the task: ${whenToUse}`];
  return {
    id: input.id ?? skillId(title, input.nowIso),
    agentId: input.agentId,
    title,
    whenToUse,
    steps,
    actions,
    checks: [`Confirm the outcome matches: ${whenToUse}`],
    createdAt: input.nowIso
  };
}

export function memoryNote(playbook: Playbook): string {
  const steps = playbook.steps.slice(0, 6).join('; ');
  return cleanLine(
    `Taught desktop skill "${playbook.title}" (${playbook.id}): ${playbook.whenToUse}. Steps: ${steps}.`,
    1500
  );
}

export function knowledgeSummary(playbook: Playbook): { title: string; text: string } {
  const steps = playbook.steps.slice(0, 8).map((step) => `- ${step}`).join('\n');
  return {
    title: `Desktop skill: ${playbook.title}`,
    text: `Taught by ${playbook.agentId}.\nWhen to use: ${playbook.whenToUse}\n\n${steps}\n\nPlaybook id: ${playbook.id}\n`
  };
}

export function procedureMarkdown(playbook: Playbook): string {
  const steps = playbook.steps.map((step, i) => `${i + 1}. ${step}`).join('\n');
  return `# ${playbook.title}\n\nWhen to use: ${playbook.whenToUse}\n\n${steps}\n\nPlaybook: ${playbook.id}\n`;
}

export function computerDesktopLine(node: string, computerCli: string, skillsCli: string): string {
  const computer = `"${node}" "${computerCli}"`;
  const skills = `"${node}" "${skillsCli}"`;
  return [
    'YOUR COMPUTER: you have a private Linux desktop, with its own screen, terminal, and browser. It is not the owner\'s computer and not their browser. It starts when a task needs it. Work there stays inside that machine, so you do not ask the owner for permission to use it, and you do not ask them to look at the screen for you.',
    'Use this Node path exactly. Bare `node` may not be on your PATH.',
    `Start it with \`${computer} ensure\`. Open a page with \`${computer} open <url>\` (http or https only). Run a command there with \`${computer} exec -- <command>\`.`,
    `To see the screen, run \`${computer} shot\`. It prints the path of a PNG in your own hive folder. Read that image file: that picture is the screen. After you open a page, wait a few seconds, take the shot, read the image, and answer from what the picture shows.`,
    'If a command fails, it says why. Only then do you continue without the desktop.',
    'These commands are your desktop only. They do not open a teammate\'s screen.',
    'You have this desktop, so you may also use the web tools and the internet from your shell.',
    'SHARED SKILLS: taught desktop tasks are office-wide playbooks, and a short summary is also in company knowledge.',
    `Run \`${skills} list\`, \`${skills} search "<words>"\`, \`${skills} get <id>\`, then \`${computer} replay <id>\` to run that playbook on your own desktop.`,
    'Follow the playbook when it fits. Your private memory notes stay yours; do not open another teammate\'s memory.'
  ].join(' ');
}

export function safeOpenUrl(url: string): string | null {
  const trimmed = url.trim();
  if (trimmed.length < 8 || trimmed.length > 2000) return null;
  if (/[\r\n\u0000]/.test(trimmed)) return null;
  if (!/^https?:\/\//.test(trimmed)) return null;
  return trimmed;
}

export function parseRpcRequest(raw: unknown): ComputerRpcRequest | null {
  if (raw === null || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(o.id)) return null;
  switch (o.op) {
    case 'status':
    case 'ensure':
    case 'shot':
    case 'handoff':
      return { id: o.id, op: o.op };
    case 'exec':
      if (typeof o.command !== 'string' || o.command.trim().length < 1 || o.command.length > 4000) return null;
      return { id: o.id, op: 'exec', command: o.command };
    case 'open':
      if (typeof o.url !== 'string') return null;
      return { id: o.id, op: 'open', url: o.url };
    case 'replay':
      if (typeof o.skillId !== 'string' || !isSkillId(o.skillId)) return null;
      return { id: o.id, op: 'replay', skillId: o.skillId };
    default:
      return null;
  }
}
