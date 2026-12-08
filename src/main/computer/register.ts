import type { IpcMain } from 'electron';
import { DESKTOP_CAP, isAgentId, type DesktopStatus } from '../../shared/agentDesktop';
import type { ComputerService } from './service';

function agentId(raw: unknown): string | null {
  return typeof raw === 'string' && isAgentId(raw) ? raw : null;
}

function rejected(): DesktopStatus {
  return {
    agentId: '',
    dockerOk: false,
    phase: 'stopped',
    detail: 'Unknown agent.',
    mode: 'watch',
    canTakeControl: false,
    takeControlBlock: 'Unknown agent.',
    runningCount: 0,
    cap: DESKTOP_CAP
  };
}

export function registerComputerIpc(ipcMain: IpcMain, service: ComputerService): void {
  ipcMain.handle('computer:status', (_evt, id: unknown) => {
    const agent = agentId(id);
    if (!agent) return rejected();
    return service.status(agent);
  });
  ipcMain.handle('computer:ensure', (_evt, id: unknown) => {
    const agent = agentId(id);
    if (!agent) return rejected();
    return service.ensure(agent);
  });
  ipcMain.handle('computer:stop', (_evt, id: unknown) => {
    const agent = agentId(id);
    if (!agent) return rejected();
    return service.stop(agent);
  });
  ipcMain.handle('computer:frame', (_evt, id: unknown) => {
    const agent = agentId(id);
    if (!agent) return { ok: false, pngBase64: null, error: 'Unknown agent.' };
    return service.frame(agent);
  });
  ipcMain.handle('computer:input', (_evt, id: unknown, event: unknown) => {
    const agent = agentId(id);
    if (!agent) return { ok: false, error: 'Unknown agent.' };
    return service.input(agent, event);
  });
  ipcMain.handle('computer:watch', (_evt, id: unknown, on: unknown) => {
    const agent = agentId(id);
    if (!agent) return { ok: false };
    return service.watch(agent, on === true);
  });
  ipcMain.handle('computer:takeControl', (_evt, id: unknown) => {
    const agent = agentId(id);
    if (!agent) return rejected();
    return service.takeControl(agent);
  });
  ipcMain.handle('computer:release', (_evt, id: unknown) => {
    const agent = agentId(id);
    if (!agent) return rejected();
    return service.release(agent);
  });
  ipcMain.handle('computer:teachStart', (_evt, id: unknown) => {
    const agent = agentId(id);
    if (!agent) return rejected();
    return service.teachStart(agent);
  });
  ipcMain.handle('computer:teachStop', (_evt, id: unknown, body: unknown) => {
    const agent = agentId(id);
    const record = body !== null && typeof body === 'object' ? body as { title?: unknown; whenToUse?: unknown } : {};
    if (!agent) return { ok: false, error: 'Unknown agent.' };
    return service.teachStop(agent, record);
  });
}
