import { MakeWaldeAdmin } from '@walde.ai/sdk';
import { CredentialsProvider } from '@walde.ai/sdk';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ICredentialsPresenterV1 } from '@/cli/domain/ports/presenters/i-credentials-presenter-v1';
import { ReportCredentialsFailure } from './report-credentials-failure';

/**
 * CLI interactor for get token command
 */
export class CommandGetToken {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly configLoader: ILoadConfig,
    private readonly presenter: ICredentialsPresenterV1
  ) {}

  /**
   * Execute the get token command
   * @param stage The `--stage` of the run, for the command a failure names
   */
  async execute(stage: string | undefined): Promise<void> {
    // A token about to expire is renewed here, by the environment of the run.
    const { settings } = await this.configLoader.execute();
    const walde = MakeWaldeAdmin({
      credentialsProvider: this.credentialsProvider,
      endpoint: settings.endpoint,
      clientId: settings.clientId,
      region: settings.region
    });

    const result = await walde.credentials().getToken().resolve();
    
    if (result.isOk()) {
      const token = result.unwrap();
      console.log(token);
    } else {
      await new ReportCredentialsFailure(this.credentialsProvider, this.presenter).execute({ failure: result, stage });
    }
  }
}
