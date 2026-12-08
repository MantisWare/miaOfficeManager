/** Dev-server terminal only. Packaged runs stay quiet. */
export function desktopDevLog(message: string): void {
  if (!process.env.ELECTRON_RENDERER_URL) return;
  console.log(`[desktop] ${message}`);
}
