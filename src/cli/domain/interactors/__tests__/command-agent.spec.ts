import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserError } from '@/cli/domain/exceptions';
import { CommandAgentCheck, type CommandAgentCheckOptions } from '@/cli/domain/interactors/command-agent-check';
import { CommandAgentCreate } from '@/cli/domain/interactors/command-agent-create';
import { CommandAgentProfileCreate, type CommandAgentProfileCreateOptions } from '@/cli/domain/interactors/command-agent-profile-create';
import { createAgentCommandGroup } from '@/cli/infra/commands/agent/index';
import { AgentPresenterV1 } from '@/cli/infra/presenters/agent-presenter-v1';

const CLI_ROOT = path.resolve(__dirname, '../../../../..');
const CHECK_TIMEOUT_MS = 60_000;
const DESCRIPTION = 'Answers questions about orders and refunds.';

/** The example of the spec: one tool of the agent's own, one of its skill, and a store behind each. */
const PROJECT: Readonly<Record<string, string>> = {
  'stores/orders.ts': "import { WaldeStore } from '@walde.ai/sdk';\nexport class OrdersStore extends WaldeStore { static readonly partitionKey = 'id'; }",
  'stores/refunds.ts': "import { WaldeStore } from '@walde.ai/sdk';\nexport class RefundsStore extends WaldeStore { static readonly partitionKey = 'id'; }",
  'tools/get-order.ts': tool('GetOrder', 'OrdersStore', 'orders', 'read'),
  'tools/record-refund.ts': tool('RecordRefund', 'RefundsStore', 'refunds', 'write'),
  'skills/refunds.ts': "import { WaldeSkill } from '@walde.ai/sdk';\nimport { RecordRefund } from '../tools/record-refund';\nexport class Refunds extends WaldeSkill { readonly tools = [RecordRefund]; }",
  'skills/refunds/SKILL.md': '---\nname: refunds\ndescription: How to refund an order.\n---\n\nRefund it.\n',
  'agents/support.ts': [
    "import { WaldeAgent } from '@walde.ai/sdk';",
    "import { Refunds } from '../skills/refunds';",
    "import { GetOrder } from '../tools/get-order';",
    "export class Support extends WaldeAgent { readonly instructions = 'You help.'; readonly tools = [GetOrder]; readonly skills = [Refunds]; }",
  ].join('\n'),
};

/** An agent step with a tool of its own, as the example of its spec. */
const STEP_FILES: Readonly<Record<string, string>> = {
  'stores/customers.ts': "import { WaldeStore } from '@walde.ai/sdk';\nexport class CustomersStore extends WaldeStore { static readonly partitionKey = 'id'; }",
  'tools/find-customer.ts': tool('FindCustomer', 'CustomersStore', 'customers', 'read'),
  'steps/classify.ts': [
    "import { WaldeAgentStep } from '@walde.ai/sdk';",
    "import { z } from 'zod';",
    "import { SupportSteps } from '../agents/support-steps';",
    "import { FindCustomer } from '../tools/find-customer';",
    'export class Classify extends WaldeAgentStep<unknown, unknown> {',
    '  readonly inputSchema = z.object({ message: z.string(), senderPhone: z.string() });',
    '  readonly outputSchema = z.object({ kind: z.string(), items: z.array(z.string()), reason: z.string() });',
    '  readonly agent = SupportSteps;',
    "  readonly goal = 'Classify the request and extract the ordered items.';",
    '  readonly tools = [FindCustomer];',
    '}',
  ].join('\n'),
};

function tool(className: string, store: string, storeFile: string, access: string): string {
  return [
    "import { WaldeTool } from '@walde.ai/sdk';",
    "import { z } from 'zod';",
    `import { ${store} } from '../stores/${storeFile}';`,
    `export class ${className} extends WaldeTool<object, string> {`,
    "  readonly description = 'Works on orders.';",
    '  readonly inputSchema = z.object({});',
    '  readonly outputSchema = z.string();',
    `  readonly permissions = [${store}.grant().${access}()];`,
    "  async handler(): Promise<string> { return ''; }",
    '}',
  ].join('\n');
}

describe('walde agent', () => {
  let root: string;
  const output: string[] = [];
  const presenter = new AgentPresenterV1();
  const profile = (overrides: Partial<CommandAgentProfileCreateOptions> = {}): Promise<void> => new CommandAgentProfileCreate(presenter)
    .execute({ name: 'SupportChat', agent: 'Support', model: 'anthropic/claude-opus-5-5', targetPath: root, ...overrides });
  const chat = { chatName: 'Support', chatDescription: DESCRIPTION };
  const check = (name?: string): Promise<void> => new CommandAgentCheck(presenter).execute({ targetPath: root, ...(name !== undefined ? { profile: name } : {}) });
  const checkStep = (options: CommandAgentCheckOptions): Promise<void> => new CommandAgentCheck(presenter).execute({ targetPath: root, ...options });
  const write = (file: string, text: string): void => {
    const filePath = path.join(root, 'dev/cloud/src', file);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, text);
  };

  beforeEach(() => {
    output.length = 0;
    vi.spyOn(console, 'log').mockImplementation((line: string) => { output.push(line); });
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-agent-')));
    const modules = path.join(root, 'dev/cloud/node_modules');
    fs.mkdirSync(path.join(modules, '@walde.ai'), { recursive: true });
    fs.writeFileSync(path.join(root, 'dev/cloud/package.json'), JSON.stringify({ name: 'cloud', private: true }));
    const sdk = fs.realpathSync(path.join(CLI_ROOT, 'node_modules/@walde.ai/sdk'));
    fs.symlinkSync(sdk, path.join(modules, '@walde.ai/sdk'), 'dir');
    fs.symlinkSync(path.join(sdk, 'node_modules/zod'), path.join(modules, 'zod'), 'dir');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('creates an agent and a profile with a chat', async () => {
    await new CommandAgentCreate(presenter).execute({ name: 'Support', targetPath: root });
    await profile(chat);
    expect(output).toEqual([
      "✓ Created agent 'Support'",
      '  Agent: dev/cloud/src/agents/support.ts',
      '  Class: Support',
      "✓ Created profile 'SupportChat'",
      '  Profile: dev/cloud/src/agents/support-chat.ts',
      '  Class:   SupportChat',
      '  Chat:    Support (@support)',
    ]);
    await expect(new CommandAgentCreate(presenter).execute({ name: 'Support', targetPath: root }))
      .rejects.toThrow(new UserError('dev/cloud/src/agents/support.ts already exists.'));
    await expect(profile()).rejects.toThrow(new UserError('dev/cloud/src/agents/support-chat.ts already exists.'));
  });

  it.each([{ chatName: 'Support' }, { chatDescription: DESCRIPTION }])('refuses half a chat: %j', async (half) => {
    await expect(profile(half)).rejects.toThrow(new UserError('--chat-name and --chat-description go together.'));
  });

  it('shows a profile as a run would see it', async () => {
    Object.entries(PROJECT).forEach(([file, text]) => write(file, text));
    await profile(chat);
    output.length = 0;
    await check('support-chat');
    expect(output.join('\n')).toBe(`support-chat  (agent support)
  Model    anthropic/claude-opus-5-5
  Runtime  job c1.medium
  Chat     Support (@support): Answers questions about orders and refunds.
  Tools    get_order       own list
           record_refund   skill refunds
  Skills   refunds
  Data     store orders: read
           store refunds: write
The model is checked when you push.
No problems found.`);
  }, CHECK_TIMEOUT_MS);

  it('shows what the agent needs of its model, and for which tool', async () => {
    Object.entries(PROJECT).forEach(([file, text]) => write(file, text));
    const [tool, agent] = [PROJECT['tools/get-order.ts'], PROJECT['agents/support.ts']];
    write('tools/get-order.ts', `import { WaldeModel } from '@walde.ai/sdk';\n${tool.replace("  async handler", "  readonly needs = [WaldeModel.IMAGES, WaldeModel.PDFS];\n  async handler")}`);
    write('agents/support.ts', `import { WaldeFileView } from '@walde.ai/sdk';\n${agent.replace('[GetOrder]', '[GetOrder.optional(), WaldeFileView.images()]')}`);
    await profile(chat);
    output.length = 0;
    await check('support-chat');
    expect(output.join('\n')).toContain('\n  Needs    images and PDFs, for get_order (optional)\n           images, for the viewing of files\n  Skills   refunds\n');
  }, CHECK_TIMEOUT_MS);

  it('shows the note tool with the list it is on and who receives the notes', async () => {
    Object.entries({ ...PROJECT, ...STEP_FILES }).forEach(([file, text]) => write(file, text));
    await profile({ name: 'SupportSteps' });
    const toolsWith = async (file: string, listed: string, recipient: string, options: CommandAgentCheckOptions): Promise<string[]> => {
      const source = { ...PROJECT, ...STEP_FILES }[file];
      write(file, `import { WaldeInbox, WaldeUser } from '@walde.ai/sdk';\n${source.replace(`[${listed}]`, `[${listed}, WaldeInbox.note({ to: WaldeUser.${recipient} })]`)}`);
      output.length = 0;
      await checkStep(options);
      write(file, source);
      return output.filter((line) => line.includes('leave_note'));
    };
    expect(await toolsWith('agents/support.ts', 'GetOrder', 'root()', { profile: 'support-steps' })).toEqual(['           leave_note      own list  to the root user']);
    expect(await toolsWith('skills/refunds.ts', 'RecordRefund', 'all()', { profile: 'support-steps' })).toEqual(['           leave_note      skill refunds  to every user']);
    expect(await toolsWith('steps/classify.ts', 'FindCustomer', "email('anna@example.com')", { step: 'classify' })).toEqual(['           leave_note      step classify  to anna@example.com']);
    expect(await toolsWith('steps/classify.ts', 'FindCustomer', "fromInput('message')", { step: 'classify' })).toEqual(['           leave_note      step classify  to the user in "message"']);
  }, CHECK_TIMEOUT_MS);

  it('checks every profile, and names those there are for one there is not', async () => {
    await check();
    expect(output).toEqual(['No problems found.']);
    await expect(check('support-chat')).rejects.toThrow(new UserError('dev/cloud/src/agents has no profile "support-chat". The project has no profile.'));

    await new CommandAgentCreate(presenter).execute({ name: 'Support', targetPath: root });
    await profile(chat);
    await profile({ name: 'SupportSteps', size: 'm1.large' });
    output.length = 0;
    await check();
    expect(output).toEqual(['support-chat  ok', 'support-steps  ok', 'No problems found.']);
    await expect(check('support')).rejects.toThrow('has no profile "support". The profiles are: support-chat, support-steps.');

    output.length = 0;
    await check('support-steps');
    expect(output.slice(0, 7)).toEqual([
      'support-steps  (agent support)', '  Model    anthropic/claude-opus-5-5', '  Runtime  job m1.large', '  Chat     none', '  Tools    none', '  Skills   none', '  Data     none',
    ]);
  }, CHECK_TIMEOUT_MS);

  it('shows the speaker that a profile declares, and refuses a voice that breaks a rule', async () => {
    Object.entries(PROJECT).forEach(([file, text]) => write(file, text));
    await profile(chat);
    const file = 'dev/cloud/src/agents/support-chat.ts';
    const silent = fs.readFileSync(path.join(root, file), 'utf8');
    const speaking = (voice: string): void => write('agents/support-chat.ts', silent.replace(/\}\s*$/, `  readonly voice = ${voice};\n}\n`));

    speaking("{ speaker: 'masculine', instructions: 'Speak slowly.' } as const");
    output.length = 0;
    await check('support-chat');
    expect(output).toContain('  Voice    masculine');

    speaking("{ instructions: 'Speak slowly.' }");
    output.length = 0;
    await check('support-chat');
    expect(output).toContain('  Voice    default');

    speaking("{ speaker: 'robot' }");
    await expect(check('support-chat')).rejects.toThrow(`${file}: "voice" of profile "support-chat" needs the "speaker" "feminine" or "masculine", or none.`);
  }, CHECK_TIMEOUT_MS * 3);

  it('shows the user pools that a profile answers, and refuses them without the name of the business', async () => {
    Object.entries({ ...PROJECT, 'user-pools/members.ts': "import { WaldeUserPool } from '@walde.ai/sdk';\n\nexport class MembersUserPool extends WaldeUserPool {}\n" })
      .forEach(([file, text]) => write(file, text));
    await profile(chat);
    const file = 'dev/cloud/src/agents/support-chat.ts';
    const forAccount = fs.readFileSync(path.join(root, file), 'utf8');
    const forMembers = (members: string): void => write(
      'agents/support-chat.ts',
      `import { MembersUserPool } from '../user-pools/members';\n${forAccount.replace('readonly chat = {', `readonly chat = {\n    userPools: [MembersUserPool],${members}`)}`,
    );

    forMembers(" businessName: 'Riverside Tennis',");
    output.length = 0;
    await check('support-chat');
    expect(output).toContain('  Pools    members, who know the business as Riverside Tennis');

    forMembers('');
    await expect(check('support-chat')).rejects.toThrow(`${file}: the chat of profile "support-chat" names user pools, so it needs a "businessName" of 1 to 60 characters.`);
  }, CHECK_TIMEOUT_MS * 2);

  it('shows an agent step as a run would see it, with the first message of an input', async () => {
    Object.entries({ ...PROJECT, ...STEP_FILES }).forEach(([file, text]) => write(file, text));
    await profile({ name: 'SupportSteps' });
    output.length = 0;
    const input = JSON.stringify({ message: 'Two blue coats, please', senderPhone: '+44 7700 900123' });
    await checkStep({ step: 'classify', input });
    const step = `classify  (agent support, profile support-steps)
  Model    anthropic/claude-opus-5-5
  Runtime  job c1.medium
  Tools    get_order       own list
           record_refund   skill refunds
           find_customer   step classify
  Skills   refunds
  Data     store customers: read
           store orders: read
           store refunds: write
  Result   kind, items, reason
`;
    const end = 'The model is checked when you push.\nNo problems found.';
    expect(output.join('\n')).toBe(`${step}
Goal:
Classify the request and extract the ordered items.

Input:
{"message":"Two blue coats, please","senderPhone":"+44 7700 900123"}
${end}`);

    output.length = 0;
    await checkStep({ step: 'classify' });
    expect(output.join('\n')).toBe(`${step}${end}`);
    output.length = 0;
    await check();
    expect(output).toEqual(['support-steps  ok', 'step classify  ok', 'No problems found.']);

    await expect(checkStep({ step: 'classify', input: '{"message":"Hi"}' }))
      .rejects.toThrow(new UserError('The input is not valid: senderPhone (Invalid input: expected string, received undefined)'));
    await expect(checkStep({ step: 'reply' })).rejects.toThrow(new UserError('dev/cloud/src/steps has no agent step "reply". The agent steps are: classify.'));
  }, CHECK_TIMEOUT_MS);

  it.each<[string, CommandAgentCheckOptions, string]>([
    ['a profile and a step', { profile: 'support-chat', step: 'classify' }, 'Name a profile or a step with --step, not both.'],
    ['an input without a step', { input: '{}' }, '--input goes with --step, whose input it is.'],
    ['an input that is not JSON', { step: 'classify', input: 'hello' }, '--input is not JSON: '],
    ['a step of a project without any', { step: 'classify' }, 'dev/cloud/src/steps has no agent step "classify". The project has no agent step.'],
  ])('refuses %s', async (_label, options, message) => {
    await expect(checkStep(options)).rejects.toThrow(message);
  });

  it('prints a broken rule in its own words, as a mistake of the user', async () => {
    write('agents/support.ts', PROJECT['agents/support.ts'].replace(/import \{ (Refunds|GetOrder).*\n/g, '').replace(/readonly (tools|skills) = \[\w+\];/g, '').replace("'You help.'", "''"));
    await expect(check()).rejects.toThrow(new UserError('dev/cloud/src/agents/support.ts: "instructions" of agent "support" must have 1 to 100000 characters.'));
  }, CHECK_TIMEOUT_MS);

  it('reads the options of the command line', async () => {
    const program = new Command().addCommand(createAgentCommandGroup({ create: {}, profile: { create: {} }, check: {} }));
    const run = (...args: string[]): Promise<Command> => program.parseAsync(['node', 'walde', 'agent', ...args, '--target-path', root]);
    await run('create', '--name', 'Support');
    await run('profile', 'create', '--name', 'SupportChat', '--agent', 'Support', '--model', 'zai/glm-5-3', '--size', 'm1.medium', '--chat-name', 'Help desk', '--chat-description', 'Helps.');
    expect(output.at(-1)).toBe('  Chat:    Help desk (@help-desk)');
    expect(fs.readFileSync(path.join(root, 'dev/cloud/src/agents/support-chat.ts'), 'utf8')).toContain("WaldeRuntime.job({ size: 'm1.medium' })");
  });
});
