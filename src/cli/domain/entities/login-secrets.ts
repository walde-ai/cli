import { UserError } from '@/cli/domain/exceptions';

/**
 * Where `walde login` takes the password, and the new password when Cognito
 * asks for one:
 * - `prompts`: the presenter asks for both (a terminal, or piped prompt lines);
 * - `password-stdin`: the password came from stdin (`--password-stdin`), and
 *   a new-password challenge cannot be answered;
 * - `passwords-stdin`: both came from stdin (`--password-stdin
 *   --new-password-stdin`), and the new password answers the challenge.
 */
export type LoginSecrets =
  | { readonly kind: 'prompts' }
  | { readonly kind: 'password-stdin'; readonly password: string }
  | { readonly kind: 'passwords-stdin'; readonly password: string; readonly newPassword: string };

export const EMPTY_PASSWORD_MESSAGE = '--password-stdin received an empty password on stdin.';
export const UNEXPECTED_SECOND_LINE_MESSAGE =
  '--password-stdin received a second line. Pass --new-password-stdin to set it as the new password, or pipe the password only.';
export const MISSING_NEW_PASSWORD_MESSAGE =
  '--new-password-stdin needs two lines on stdin: the password and the new password.';
export const TOO_MANY_LINES_MESSAGE =
  'walde login reads at most two lines on stdin: the password and the new password.';

/**
 * Applies the stdin rule of `walde login`: stdin is split into lines at each
 * `\n` (a `\r` right before it belongs to the line ending), empty lines at
 * the end are dropped, the first line is the password and must not be
 * empty, and `--new-password-stdin` requires exactly one more line, the new
 * password; without it there must be no second line.
 */
export function loginSecretsFromStdin(input: { stdin: string; newPasswordStdin: boolean }): LoginSecrets {
  const lines = input.stdin.split('\n').map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  const [password, newPassword, ...rest] = lines;
  if (password === undefined || password === '') {
    throw new UserError(EMPTY_PASSWORD_MESSAGE);
  }
  if (!input.newPasswordStdin) {
    if (lines.length > 1) {
      throw new UserError(UNEXPECTED_SECOND_LINE_MESSAGE);
    }
    return { kind: 'password-stdin', password };
  }
  if (rest.length > 0) {
    throw new UserError(TOO_MANY_LINES_MESSAGE);
  }
  if (newPassword === undefined || newPassword === '') {
    throw new UserError(MISSING_NEW_PASSWORD_MESSAGE);
  }
  return { kind: 'passwords-stdin', password, newPassword };
}
