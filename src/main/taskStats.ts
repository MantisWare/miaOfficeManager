/**
 * Readings for the task manager: this app's processes, system RAM and CPU,
 * and the local model's memory beside GPU memory still free.
 */
import { execFile } from 'node:child_process';
import { cpus, freemem, totalmem } from 'node:os';
import { app } from 'electron';
import { visionOffer } from '../shared/localCatalog';
import {
  cpuPercent,
  foldCpuTimes,
  parseIoregInUseBytes,
  parseNvidiaSmi,
  parsePsRows,
  rssOfTree,
  sumAppRam,
  toTaskProcesses,
  vramReading,
  type CpuTimes,
  type TaskSnapshot
} from '../shared/taskStats';
import { localEngineProcess } from './localRuntime';

let lastCpu: CpuTimes | null = null;

const run = (command: string, args: readonly string[]): Promise<string | null> => new Promise((resolve) => {
  execFile(command, [...args], { timeout: 1500, windowsHide: true, maxBuffer: 1024 * 1024, encoding: 'utf8' }, (error, stdout) => {
    if (error !== null) {
      resolve(null);
      return;
    }
    resolve(typeof stdout === 'string' ? stdout : null);
  });
});

const modelRss = async (pid: number): Promise<number | null> => {
  if (process.platform === 'win32') {
    const text = await run('powershell.exe', [
      '-NoProfile',
      '-Command',
      `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").WorkingSetSize`
    ]);
    if (text === null) return null;
    const value = Number(text.trim());
    if (!Number.isFinite(value) || value <= 0) return null;
    return value;
  }
  const text = await run('ps', ['-ax', '-o', 'pid=,ppid=,rss=']);
  if (text === null) return null;
  return rssOfTree(parsePsRows(text), pid);
};

const readCpu = (): number | null => {
  const next = foldCpuTimes(cpus());
  const percent = cpuPercent(lastCpu, next);
  lastCpu = next;
  return percent;
};

export const taskSnapshot = async (): Promise<TaskSnapshot> => {
  const engine = localEngineProcess();
  const offer = engine === null ? undefined : visionOffer(engine.modelId);
  const [nvidiaText, ioregText, modelBytes] = await Promise.all([
    run('nvidia-smi', ['--query-gpu=memory.used,memory.total', '--format=csv,noheader,nounits']),
    process.platform === 'darwin' ? run('ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator']) : Promise.resolve(null),
    engine === null ? Promise.resolve(null) : modelRss(engine.pid)
  ]);
  const ramTotalBytes = totalmem();
  const freeBytes = freemem();
  const ramGap = ramTotalBytes - freeBytes;
  const vram = vramReading({
    nvidia: nvidiaText === null ? null : parseNvidiaSmi(nvidiaText),
    appleInUseBytes: ioregText === null ? null : parseIoregInUseBytes(ioregText),
    freeBytes,
    modelBytes
  });
  let metrics: ReturnType<typeof app.getAppMetrics> = [];
  try {
    metrics = app.getAppMetrics();
  } catch {
    metrics = [];
  }
  const processes = toTaskProcesses(
    metrics.map((metric) => ({
      pid: metric.pid,
      type: metric.type,
      serviceName: metric.serviceName,
      name: metric.name,
      cpuPercent: metric.cpu.percentCPUUsage,
      workingSetKb: metric.memory.workingSetSize
    })),
    engine === null ? null : { pid: engine.pid, name: offer?.label ?? engine.modelId, ramBytes: modelBytes }
  );
  return {
    cpuPercent: readCpu(),
    ramUsedBytes: ramGap < 0 ? 0 : ramGap,
    ramTotalBytes,
    appRamBytes: sumAppRam(processes),
    vramUsedBytes: vram.usedBytes,
    vramAvailableBytes: vram.availableBytes,
    vramTotalBytes: vram.totalBytes,
    vramKind: vram.kind,
    localModel: engine === null ? null : { name: offer?.label ?? engine.modelId, ramBytes: modelBytes },
    processes
  };
};
