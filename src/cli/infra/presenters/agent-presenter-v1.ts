import type { AgentModelNeed, AgentToolSource, CheckedAgents, ScaffoldedAgent, ScaffoldedAgentProfile, WaldeNoteRecipient } from '@walde.ai/sdk';

import type { AgentProfileCheckedOutput, AgentStepCheckedOutput, IAgentPresenter } from '@/cli/domain/ports/presenters/i-agent-presenter';

/** The width of the names of the fields of a profile, with the space behind them. */
const FIELD_WIDTH = 9;
const NOTHING = ['none'];
/** The name under which the model sees the tool that Walde itself runs. */
const NOTE_TOOL_NAME = 'leave_note';
const MODEL_NOTE = 'The model is checked when you push.';
const SOUND = 'No problems found.';

/** A field with its lines, the first beside its name and the others under it. */
function field(name: string, lines: readonly string[]): readonly string[] {
  return (lines.length === 0 ? NOTHING : lines).map((line, index) => `  ${(index === 0 ? name : '').padEnd(FIELD_WIDTH)}${line}`);
}

function sourceOf(source: AgentToolSource): string {
  return source.kind === 'own' ? 'own list' : `${source.kind} ${source.name}`;
}

function readerOf(recipient: WaldeNoteRecipient): string {
  switch (recipient.kind) {
    case 'root':
      return 'the root user';
    case 'all':
      return 'every user';
    case 'email':
      return recipient.email;
    case 'input':
      return `the user in "${recipient.field}"`;
  }
}

const CAPABILITY_NAMES: Readonly<Record<AgentModelNeed['needs'][number], string>> = { images: 'images', pdfs: 'PDFs' };

/** What the model must be able to read, and for what. */
function needOf({ tool, needs, required }: AgentModelNeed): string {
  return `${needs.map((need) => CAPABILITY_NAMES[need]).join(' and ')}, for ${tool ?? 'the viewing of files'}${required ? '' : ' (optional)'}`;
}

/** What the agent can use and reach, for a chat or for a step. */
function meansOf({ tools: classes, note, permissions, modelNeeds = [] }: Pick<CheckedAgents['agents'][number], 'tools' | 'note' | 'permissions' | 'modelNeeds'>, skills: readonly string[]): readonly string[] {
  const tools = [
    ...classes.map(({ toolName, source }) => ({ toolName, source: sourceOf(source) })),
    ...(note === null ? [] : [{ toolName: NOTE_TOOL_NAME, source: `${sourceOf(note.source)}  to ${readerOf(note.recipient)}` }]),
  ];
  const toolWidth = Math.max(0, ...tools.map(({ toolName }) => toolName.length)) + 3;
  return [
    ...field('Tools', tools.map(({ toolName, source }) => `${toolName.padEnd(toolWidth)}${source}`)),
    ...(modelNeeds.length === 0 ? [] : field('Needs', modelNeeds.map(needOf))),
    ...field('Skills', skills),
    ...field('Data', permissions.map((grant) => `${grant.kind} ${grant.name}: ${grant.capabilities.join(', ')}`)),
  ];
}

/** The human presenter of `walde agent`. */
export class AgentPresenterV1 implements IAgentPresenter {
  presentAgentCreated({ fileName, className }: ScaffoldedAgent): void {
    this.print([`✓ Created agent '${className}'`, `  Agent: ${fileName}`, `  Class: ${className}`]);
  }

  presentAgentProfileCreated({ fileName, className, chat }: ScaffoldedAgentProfile): void {
    this.print([
      `✓ Created profile '${className}'`,
      `  Profile: ${fileName}`,
      `  Class:   ${className}`,
      ...(chat === null ? [] : [`  Chat:    ${chat.name} (@${chat.handle})`]),
    ]);
  }

  presentAgentProfileChecked({ profile, agent }: AgentProfileCheckedOutput): void {
    const { name, model, runtime, chat, voice } = profile;
    this.print([
      `${name}  (agent ${agent.name})`,
      ...field('Model', [model]),
      ...field('Runtime', [`job ${runtime.size}`]),
      ...field('Chat', chat === null ? [] : [`${chat.name} (@${chat.handle}): ${chat.description}`]),
      ...(chat?.userPools === undefined ? [] : field('Pools', [`${chat.userPools.join(', ')}, who know the business as ${chat.businessName}`])),
      ...(voice === undefined ? [] : field('Voice', [voice.speaker ?? 'default'])),
      ...meansOf(agent, agent.skills),
      MODEL_NOTE,
      SOUND,
    ]);
  }

  presentAgentStepChecked({ step, profile, agent, firstMessage }: AgentStepCheckedOutput): void {
    const resultFields = Object.keys((step.outputJsonSchema.properties ?? {}) as object);
    this.print([
      `${step.name}  (agent ${agent.name}, profile ${profile.name})`,
      ...field('Model', [profile.model]),
      ...field('Runtime', [`job ${profile.runtime.size}`]),
      ...meansOf(step, agent.skills),
      ...field('Result', resultFields.length === 0 ? [] : [resultFields.join(', ')]),
      ...(firstMessage === null ? [] : ['', ...firstMessage.split('\n')]),
      MODEL_NOTE,
      SOUND,
    ]);
  }

  presentAgentsChecked({ profiles, steps }: { readonly profiles: readonly string[]; readonly steps: readonly string[] }): void {
    this.print([...profiles.map((name) => `${name}  ok`), ...steps.map((name) => `step ${name}  ok`), SOUND]);
  }

  private print(lines: readonly string[]): void {
    lines.forEach((line) => console.log(line));
  }
}
