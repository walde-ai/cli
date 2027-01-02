import { WaldeAdminConfigFactory } from '@walde.ai/sdk';

import type { IStagePresenter } from '@/cli/domain/ports/presenters/i-stage-presenter';

/**
 * Says which endpoint a named stage uses when neither the environment nor a
 * file sets one for it. A stage is a name for a configuration, so the command
 * goes on: such a stage also keeps the sign-ins of two accounts apart (#2612).
 */
export class AnnounceStageEndpoint {
  constructor(
    private readonly presenter: IStagePresenter,
    /** The endpoint of `WALDE_API_ENDPOINT`, read at the composition root. */
    private readonly endpointOverride: string | undefined,
  ) {}

  public execute(stage: string | undefined): void {
    if (stage === undefined || stage === '') {
      return; // the files without a stage are read, and their default is the platform
    }
    const { endpoint, source } = WaldeAdminConfigFactory.resolveEndpoint({ endpoint: this.endpointOverride }, stage);
    if (source === 'default') {
      this.presenter.presentDefaultEndpoint({ stage, endpoint });
    }
  }
}
