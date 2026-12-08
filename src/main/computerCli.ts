import { app } from 'electron';
import { join } from 'node:path';

function resource(packagedName: string, devRel: string): string {
  return app.isPackaged ? join(process.resourcesPath, packagedName) : join(app.getAppPath(), devRel);
}

export function computerCliPaths(): { computer: string; skills: string } {
  return {
    computer: resource('computer.cjs', 'resources/computer.cjs'),
    skills: resource('skills.cjs', 'resources/skills.cjs')
  };
}

export function computerSpawnEnv(): Record<string, string> {
  const paths = computerCliPaths();
  return { COMPUTER_CLI: paths.computer, SKILLS_CLI: paths.skills };
}
