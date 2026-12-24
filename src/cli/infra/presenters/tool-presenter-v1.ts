import { formatIssueList, modelTextOf } from '@walde.ai/sdk';
import type { ToolOutcomeDocument } from '@walde.ai/sdk';

import type { IToolPresenter, ToolCreatedOutput, ToolRunOutput } from '@/cli/domain/ports/presenters/i-tool-presenter';

const INDENT = '  ';
/** An array of plain values stays on one line up to this many characters. */
const INLINE_ARRAY_MAX_CHARACTERS = 80;

function isPlainValue(value: unknown): boolean {
  return typeof value !== 'object' || value === null;
}

/** JSON over several lines, with a short array of plain values kept on one. */
function renderJson(value: unknown, indent: string): string {
  if (isPlainValue(value)) {
    return JSON.stringify(value) ?? 'null';
  }
  const inner = indent + INDENT;
  if (Array.isArray(value)) {
    const inline = `[${value.map((entry) => JSON.stringify(entry)).join(', ')}]`;
    if (value.every(isPlainValue) && inline.length <= INLINE_ARRAY_MAX_CHARACTERS) {
      return inline;
    }
    return `[\n${value.map((entry) => `${inner}${renderJson(entry, inner)}`).join(',\n')}\n${indent}]`;
  }
  const members = Object.entries(value as Record<string, unknown>);
  if (members.length === 0) {
    return '{}';
  }
  return `{\n${members.map(([key, entry]) => `${inner}${JSON.stringify(key)}: ${renderJson(entry, inner)}`).join(',\n')}\n${indent}}`;
}

function describeRun(toolName: string, outcome: ToolOutcomeDocument): readonly string[] {
  switch (outcome.kind) {
    case 'succeeded':
      return [`${toolName}: succeeded in ${outcome.durationMs} ms`, renderJson(outcome.output, '')];
    case 'invalid-input':
      return [`${toolName}: the input is not valid: ${formatIssueList(outcome.issues)}`];
    case 'invalid-output':
      return [
        `${toolName}: the result does not match its output schema: ${formatIssueList(outcome.issues)}`,
        `The model would receive: ${modelTextOf(outcome)}`,
      ];
    case 'failed':
      return [
        `${toolName}: failed in ${outcome.durationMs} ms: ${outcome.message}`,
        `The model would receive: ${modelTextOf(outcome)}`,
      ];
    default:
      throw new Error(`Unknown tool outcome kind: ${String((outcome as { kind?: unknown }).kind)}`);
  }
}

/** The human presenter of `walde tool`. */
export class ToolPresenterV1 implements IToolPresenter {
  presentToolCreated(output: ToolCreatedOutput): void {
    console.log(`✓ Created tool '${output.name}'`);
    console.log(`  Tool:  ${output.fileName}`);
    console.log(`  Class: ${output.className}`);
    console.log(`  Name:  ${output.toolName}`);
  }

  presentRun(output: ToolRunOutput): void {
    for (const line of describeRun(output.toolName, output.outcome)) {
      console.log(line);
    }
    process.exitCode = output.outcome.kind === 'succeeded' ? 0 : 1;
  }

  presentUnknownTool(message: string): void {
    console.error(message);
    process.exitCode = 1;
  }

  presentDevNotRunning(message: string): void {
    console.error(message);
    process.exitCode = 1;
  }
}
