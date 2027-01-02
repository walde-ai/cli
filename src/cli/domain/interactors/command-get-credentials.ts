import { MakeWaldeAdmin } from '@walde.ai/sdk';
import { CredentialsProvider } from '@walde.ai/sdk';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { CredentialParser } from '@/cli/domain/ports/out/credential-parser';
import { ICredentialsPresenterV1 } from '@/cli/domain/ports/presenters/i-credentials-presenter-v1';
import { loginCommand, ReportCredentialsFailure } from './report-credentials-failure';

/**
 * CLI interactor for get credentials command
 */
export class CommandGetCredentials {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly configLoader: ILoadConfig,
    private readonly credentialParser: CredentialParser,
    private readonly presenter: ICredentialsPresenterV1
  ) {}

  /**
   * Execute the get credentials command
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

    const result = await walde.credentials().get().resolve();
    
    if (result.isOk()) {
      const credentials = result.unwrap();
      
      if (!credentials.isComplete()) {
        this.presenter.displayNoCredentials(loginCommand(stage));
        return;
      }

      const parsedCredentials = await this.credentialParser.parse(credentials);
      this.presenter.displayCredentials(parsedCredentials);
    } else {
      await new ReportCredentialsFailure(this.credentialsProvider, this.presenter).execute({ failure: result, stage });
    }
  }
}
