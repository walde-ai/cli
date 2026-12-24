import type { IToolPresenter, ToolCreatedOutput, ToolRunOutput } from '@/cli/domain/ports/presenters/i-tool-presenter';

/**
 * The JSON twin of the tool presenter, for `--format json`: a run as
 * `{"tool":"get_order","outcome":{"kind":"succeeded","output":{},"durationMs":14}}`
 * on one line, and a refusal as `{"error":"..."}`.
 */
export class ToolPresenterJson implements IToolPresenter {
  presentToolCreated(output: ToolCreatedOutput): void {
    console.log(JSON.stringify({ file: output.fileName, class: output.className, tool: output.toolName }));
  }

  presentRun(output: ToolRunOutput): void {
    console.log(JSON.stringify({ tool: output.toolName, outcome: output.outcome }));
    process.exitCode = output.outcome.kind === 'succeeded' ? 0 : 1;
  }

  presentUnknownTool(message: string): void {
    this.presentRefusal(message);
  }

  presentDevNotRunning(message: string): void {
    this.presentRefusal(message);
  }

  private presentRefusal(message: string): void {
    console.log(JSON.stringify({ error: message }));
    process.exitCode = 1;
  }
}
