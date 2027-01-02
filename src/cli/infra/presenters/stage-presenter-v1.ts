import type { IStagePresenter } from '@/cli/domain/ports/presenters/i-stage-presenter';

export class StagePresenterV1 implements IStagePresenter {
  /** On stderr, so the output of a command stays what a script reads. */
  public presentDefaultEndpoint({ stage, endpoint }: { readonly stage: string; readonly endpoint: string }): void {
    console.error(`No endpoint is set for the stage "${stage}", so it uses ${endpoint}.`);
  }
}
