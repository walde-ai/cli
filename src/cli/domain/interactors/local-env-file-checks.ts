import { execFileSync } from 'child_process';
import { stat } from 'fs/promises';
import * as path from 'path';

const ENV_LOCAL_REL_PATH = 'dev/cloud/.env.local';

/**
 * Checks whether the workspace `.gitignore` contains a pattern that covers
 * `dev/cloud/.env.local`. Returns a warning string when uncovered, or null.
 */
export function gitignoreEnvLocalWarning(gitignoreContent: string | null): string | null {
  if (gitignoreContent !== null) {
    const lines = gitignoreContent
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'));

    const covered = lines.some((line) => {
      const normalized = line.replace(/^\//, '');
      return (
        normalized === 'dev/cloud/.env.local' ||
        normalized === '.env.local' ||
        normalized === '*.local' ||
        normalized === '.env*' ||
        normalized === 'dev/cloud/.env*' ||
        normalized === '**/.env.local'
      );
    });
    if (covered) {
      return null;
    }
  }

  return (
    `Warning: ${ENV_LOCAL_REL_PATH} is not ignored by your workspace .gitignore. ` +
    `Add "${ENV_LOCAL_REL_PATH}" to .gitignore so local secrets are never committed.`
  );
}

/**
 * On Unix systems, warns if `dev/cloud/.env.local` exists and is readable by
 * group or others, naming `chmod 600`.
 */
export async function checkEnvLocalPermissions(filePath: string): Promise<string | null> {
  if (process.platform === 'win32') {
    return null;
  }
  try {
    const info = await stat(filePath);
    if ((info.mode & 0o077) !== 0) {
      return (
        `Warning: ${ENV_LOCAL_REL_PATH} is readable by group or others. ` +
        `Restrict its permissions with: chmod 600 ${ENV_LOCAL_REL_PATH}`
      );
    }
    return null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    return null;
  }
}

/**
 * Runs `git ls-files` to check whether `dev/cloud/.env.local` is tracked by
 * git. Returns a prominent warning when tracked, or null otherwise.
 */
export function checkEnvLocalGitTracked(workspaceRoot: string): string | null {
  try {
    const output = execFileSync('git', ['ls-files', '--', ENV_LOCAL_REL_PATH], {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (output.length > 0) {
      return (
        `WARNING: ${ENV_LOCAL_REL_PATH} is tracked by git! ` +
        `Remove it from version control with "git rm --cached ${ENV_LOCAL_REL_PATH}" ` +
        'and rotate any secrets it contained.'
      );
    }
    return null;
  } catch {
    // Not a git repository or git not installed.
    return null;
  }
}

export function resolveLocalEnvFilePath(workspaceRoot: string): string {
  return path.resolve(workspaceRoot, ENV_LOCAL_REL_PATH);
}
