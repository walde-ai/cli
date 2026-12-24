import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserError } from '@/cli/domain/exceptions';
import { CommandSkillCreate } from '@/cli/domain/interactors/command-skill-create';
import { SkillPresenterV1 } from '@/cli/infra/presenters/skill-presenter-v1';

describe('walde skill create', () => {
  let root: string;
  const output: string[] = [];
  const create = (targetPath?: string): Promise<void> => new CommandSkillCreate(new SkillPresenterV1())
    .execute({ name: 'Refunds', ...(targetPath !== undefined ? { targetPath } : {}) });

  beforeEach(() => {
    output.length = 0;
    vi.spyOn(console, 'log').mockImplementation((line: string) => { output.push(line); });
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-skill-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('writes the class and its SKILL.md and prints both', async () => {
    await create(root);
    expect(output).toEqual([
      "✓ Created skill 'Refunds'",
      '  Skill:        dev/cloud/src/skills/refunds.ts',
      '  Instructions: dev/cloud/src/skills/refunds/SKILL.md',
      '  Class:        Refunds',
    ]);
    expect(fs.existsSync(path.join(root, 'dev/cloud/src/skills/refunds/SKILL.md'))).toBe(true);
  });

  it('names the file it found and changes nothing', async () => {
    await create(root);
    await expect(create(root)).rejects.toThrow(new UserError('dev/cloud/src/skills/refunds.ts already exists.'));
    fs.rmSync(path.join(root, 'dev/cloud/src/skills/refunds.ts'));
    await expect(create(root)).rejects.toThrow(new UserError('dev/cloud/src/skills/refunds/SKILL.md already exists.'));
    expect(fs.existsSync(path.join(root, 'dev/cloud/src/skills/refunds.ts'))).toBe(false);
  });

  it('needs a workspace or a target path', async () => {
    const start = process.cwd();
    try {
      process.chdir(root);
      await expect(create()).rejects.toThrow(/^No walde\.json found/);
    } finally {
      process.chdir(start);
    }
  });
});
