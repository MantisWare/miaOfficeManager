/** Numbers the task manager shows. Gathering them stays in the main process. */

export type VramKind = 'dedicated' | 'unified' | 'unknown';

export interface CpuTimes {
  idle: number;
  total: number;
}

export interface PsRow {
  pid: number;
  ppid: number;
  rssBytes: number;
}

export interface AppProcessReading {
  pid: number;
  type: string;
  serviceName?: string;
  name?: string;
  cpuPercent: number;
  workingSetKb: number;
}

export interface TaskProcess {
  pid: number;
  kind: 'app' | 'model';
  type: string;
  label: string;
  ramBytes: number;
  cpuPercent: number | null;
}

export interface TaskModel {
  name: string;
  ramBytes: number | null;
}

export interface VramReading {
  usedBytes: number | null;
  availableBytes: number | null;
  totalBytes: number | null;
  kind: VramKind;
}

export interface TaskSnapshot {
  cpuPercent: number | null;
  ramUsedBytes: number;
  ramTotalBytes: number;
  appRamBytes: number;
  vramUsedBytes: number | null;
  vramAvailableBytes: number | null;
  vramTotalBytes: number | null;
  vramKind: VramKind;
  localModel: TaskModel | null;
  processes: TaskProcess[];
}

interface CpuSample {
  times: { user: number; nice: number; sys: number; idle: number; irq: number };
}

export const foldCpuTimes = (samples: readonly CpuSample[]): CpuTimes => {
  let idle = 0;
  let total = 0;
  for (const sample of samples) {
    const times = sample.times;
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { idle, total };
};

/** Null until a second sample exists. 0 and 100 are the ends of the machine. */
export const cpuPercent = (previous: CpuTimes | null, next: CpuTimes): number | null => {
  if (previous === null) return null;
  const idle = next.idle - previous.idle;
  const total = next.total - previous.total;
  if (total <= 0) return null;
  const used = (1 - idle / total) * 100;
  if (used < 0) return 0;
  if (used > 100) return 100;
  return used;
};

export const parsePsRows = (text: string): PsRow[] => {
  const rows: PsRow[] = [];
  for (const line of text.split('\n')) {
    const match = /^(\d+)\s+(\d+)\s+(\d+)$/.exec(line.trim());
    if (match === null) continue;
    const pid = Number(match[1]);
    const ppid = Number(match[2]);
    const rssKb = Number(match[3]);
    if (!Number.isFinite(pid) || !Number.isFinite(ppid) || !Number.isFinite(rssKb)) continue;
    rows.push({ pid, ppid, rssBytes: rssKb * 1024 });
  }
  return rows;
};

/** Resident memory of a process and the processes it started. Null when the pid is gone. */
export const rssOfTree = (rows: readonly PsRow[], rootPid: number): number | null => {
  const rss = new Map<number, number>();
  const children = new Map<number, number[]>();
  for (const row of rows) {
    rss.set(row.pid, row.rssBytes);
    const list = children.get(row.ppid) ?? [];
    list.push(row.pid);
    children.set(row.ppid, list);
  }
  if (!rss.has(rootPid)) return null;
  let total = 0;
  const stack = [rootPid];
  const seen = new Set<number>();
  while (stack.length > 0) {
    const pid = stack.pop();
    if (pid === undefined || seen.has(pid)) continue;
    seen.add(pid);
    total += rss.get(pid) ?? 0;
    const kids = children.get(pid);
    if (kids === undefined) continue;
    for (const kid of kids) stack.push(kid);
  }
  return total;
};

/** nvidia-smi CSV of used and total MiB. Several GPUs add together. */
export const parseNvidiaSmi = (text: string): { usedBytes: number; totalBytes: number } | null => {
  const mib = 1024 * 1024;
  let used = 0;
  let total = 0;
  let count = 0;
  for (const line of text.split('\n')) {
    const parts = line.split(',').map((part) => Number(part.trim()));
    const usedMib = parts[0];
    const totalMib = parts[1];
    if (usedMib === undefined || totalMib === undefined) continue;
    if (!Number.isFinite(usedMib) || !Number.isFinite(totalMib) || totalMib <= 0) continue;
    used += usedMib;
    total += totalMib;
    count += 1;
  }
  if (count === 0) return null;
  return { usedBytes: used * mib, totalBytes: total * mib };
};

/** Apple GPU "In use system memory", in bytes. The driver key is a different field. */
export const parseIoregInUseBytes = (text: string): number | null => {
  let total = 0;
  let found = false;
  for (const match of text.matchAll(/"In use system memory"=(\d+)/g)) {
    const value = Number(match[1]);
    if (!Number.isFinite(value)) continue;
    total += value;
    found = true;
  }
  return found ? total : null;
};

export const vramReading = (input: {
  nvidia: { usedBytes: number; totalBytes: number } | null;
  appleInUseBytes: number | null;
  freeBytes: number;
  modelBytes: number | null;
}): VramReading => {
  const nvidia = input.nvidia;
  if (nvidia !== null && nvidia.totalBytes > 0) {
    const available = nvidia.totalBytes - nvidia.usedBytes;
    return {
      usedBytes: nvidia.usedBytes,
      availableBytes: available < 0 ? 0 : available,
      totalBytes: nvidia.totalBytes,
      kind: 'dedicated'
    };
  }
  if (input.appleInUseBytes !== null) {
    return {
      usedBytes: input.appleInUseBytes,
      availableBytes: input.freeBytes,
      totalBytes: null,
      kind: 'unified'
    };
  }
  if (input.modelBytes !== null) {
    return {
      usedBytes: input.modelBytes,
      availableBytes: input.freeBytes,
      totalBytes: null,
      kind: 'unified'
    };
  }
  return { usedBytes: null, availableBytes: null, totalBytes: null, kind: 'unknown' };
};

export const toTaskProcesses = (
  rows: readonly AppProcessReading[],
  model: { pid: number; name: string; ramBytes: number | null } | null
): TaskProcess[] => {
  const processes: TaskProcess[] = rows.map((row) => ({
    pid: row.pid,
    kind: 'app',
    type: row.type,
    label: row.serviceName ?? row.name ?? row.type,
    ramBytes: row.workingSetKb * 1024,
    cpuPercent: row.cpuPercent
  }));
  if (model !== null) {
    processes.push({
      pid: model.pid,
      kind: 'model',
      type: 'model',
      label: model.name,
      ramBytes: model.ramBytes ?? 0,
      cpuPercent: null
    });
  }
  processes.sort((a, b) => b.ramBytes - a.ramBytes);
  return processes;
};

export const sumAppRam = (processes: readonly TaskProcess[]): number => {
  let total = 0;
  for (const process of processes) {
    if (process.kind === 'app') total += process.ramBytes;
  }
  return total;
};

export const sharePercent = (used: number, total: number): number | null => {
  if (total <= 0) return null;
  const percent = (used / total) * 100;
  if (percent < 0) return 0;
  if (percent > 100) return 100;
  return percent;
};

export const vramPercent = (reading: VramReading): number | null => {
  if (reading.usedBytes === null) return null;
  if (reading.totalBytes !== null) return sharePercent(reading.usedBytes, reading.totalBytes);
  if (reading.availableBytes === null) return null;
  return sharePercent(reading.usedBytes, reading.usedBytes + reading.availableBytes);
};

const trimFixed = (value: number, digits: number): string => {
  const text = value.toFixed(digits);
  if (!text.includes('.')) return text;
  return text.replace(/0+$/, '').replace(/\.$/, '');
};

export const formatBytes = (bytes: number): string => {
  const gb = 1024 * 1024 * 1024;
  const mb = 1024 * 1024;
  if (bytes >= gb) {
    const value = bytes / gb;
    const digits = value >= 10 ? 1 : 2;
    return `${trimFixed(value, digits)} GB`;
  }
  if (bytes >= mb) return `${Math.round(bytes / mb)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
};

export const formatPercent = (value: number): string => {
  const rounded = value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded}%`;
};
