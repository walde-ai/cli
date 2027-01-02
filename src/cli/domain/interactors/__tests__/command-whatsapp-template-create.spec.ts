import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserError } from '@/cli/domain/exceptions';
import { CommandWhatsAppTemplateCreate } from '@/cli/domain/interactors/whatsapp/command-whatsapp-template-create';

describe('walde whatsapp template create', () => {
  let targetPath: string;

  beforeEach(() => { targetPath = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-template-create-')); });
  afterEach(() => fs.rmSync(targetPath, { recursive: true, force: true }));

  it('writes the file and names it, and says why it writes none', async () => {
    const presentTemplateCreated = vi.fn();
    const command = new CommandWhatsAppTemplateCreate({ presentTemplateCreated });
    await command.execute({ name: 'order-ready', targetPath });
    expect(presentTemplateCreated.mock.calls).toEqual([['dev/cloud/src/templates/order-ready.ts']]);
    expect(fs.existsSync(path.join(targetPath, 'dev/cloud/src/templates/order-ready.ts'))).toBe(true);
    await expect(command.execute({ name: 'order-ready', targetPath })).rejects.toThrow(UserError);
    expect(presentTemplateCreated).toHaveBeenCalledTimes(1);
  });
});
