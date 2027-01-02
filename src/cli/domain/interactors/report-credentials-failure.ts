import type { CredentialsFailure, CredentialsProvider } from '@walde.ai/sdk';
import { ICredentialsPresenterV1 } from '@/cli/domain/ports/presenters/i-credentials-presenter-v1';
import { commandOnSite } from '@/cli/domain/utils/command-on-site';

export interface CredentialsFailureReport {
  /** What a step of `credentials()` of the SDK answered. */
  readonly failure: CredentialsFailure;
  /** The `--stage` of the run, for the command it names. */
  readonly stage?: string;
}

/**
 * Says why a command has no token to give: nobody has signed in, the sign-in
 * is over, or the token could not be renewed. Only the first two ask for a
 * login, because a login mends neither a network that is down nor the run
 * token of a container (#2617).
 */
export class ReportCredentialsFailure {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: ICredentialsPresenterV1
  ) {}

  async execute({ failure, stage }: CredentialsFailureReport): Promise<void> {
    const stored = await this.credentialsProvider.retrieve();
    if (!stored.isComplete()) {
      this.presenter.displayNoCredentials(loginCommand(stage));
    } else if (failure.code === 'refresh-token-refused') {
      this.presenter.displaySignInOver(loginCommand(stage));
    } else {
      this.presenter.displayNotRenewed(failure.error);
    }
  }
}

/** The command that signs in on the stage of the run. */
export function loginCommand(stage: string | undefined): string {
  return commandOnSite(['walde', 'login'], { stage });
}
