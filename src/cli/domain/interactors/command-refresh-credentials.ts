import { MakeWaldeAdmin } from '@walde.ai/sdk';
import { CredentialsProvider } from '@walde.ai/sdk';
import { ICredentialsPresenterV1 } from '@/cli/domain/ports/presenters/i-credentials-presenter-v1';
import { ReportCredentialsFailure } from './report-credentials-failure';

/**
 * CLI interactor for refresh credentials command
 */
export class CommandRefreshCredentials {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: ICredentialsPresenterV1,
    private readonly clientId: string,
    private readonly region?: string,
    private readonly endpoint?: string
  ) {}

  /**
   * Execute the refresh credentials command
   * @param stage The `--stage` of the run, for the command a failure names
   */
  async execute(stage: string | undefined): Promise<void> {
    const walde = MakeWaldeAdmin({
      credentialsProvider: this.credentialsProvider,
      clientId: this.clientId,
      region: this.region,
      endpoint: this.endpoint
    });

    this.presenter.startRefreshLoading();
    const result = await walde.credentials().refresh().resolve();

    if (result.isOk()) {
      this.presenter.showRefreshSuccess();
    } else {
      this.presenter.stopRefreshLoading();
      await new ReportCredentialsFailure(this.credentialsProvider, this.presenter).execute({ failure: result, stage });
    }
  }
}
