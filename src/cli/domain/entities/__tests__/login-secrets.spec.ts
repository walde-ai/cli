import { describe, expect, it } from 'vitest';

import { UserError } from '@/cli/domain/exceptions';
import {
  EMPTY_PASSWORD_MESSAGE,
  loginSecretsFromStdin,
  MISSING_NEW_PASSWORD_MESSAGE,
  TOO_MANY_LINES_MESSAGE,
  UNEXPECTED_SECOND_LINE_MESSAGE,
} from '../login-secrets';

const one = (stdin: string) => loginSecretsFromStdin({ stdin, newPasswordStdin: false });
const two = (stdin: string) => loginSecretsFromStdin({ stdin, newPasswordStdin: true });

describe('loginSecretsFromStdin', () => {
  it('reads one line as the password, with or without a line ending, CRLF included', () => {
    expect(one('s3cret pass')).toEqual({ kind: 'password-stdin', password: 's3cret pass' });
    expect(one('s3cret pass\n')).toEqual({ kind: 'password-stdin', password: 's3cret pass' });
    expect(one('s3cret pass\r\n')).toEqual({ kind: 'password-stdin', password: 's3cret pass' });
  });

  it('keeps a carriage return that does not end a line, and the spaces of a password', () => {
    expect(one(' a\rb \n')).toEqual({ kind: 'password-stdin', password: ' a\rb ' });
  });

  it('drops empty lines at the end', () => {
    expect(one('pw\n\n\r\n')).toEqual({ kind: 'password-stdin', password: 'pw' });
    expect(two('pw\nnew-Passw0rd\n\n')).toEqual({ kind: 'passwords-stdin', password: 'pw', newPassword: 'new-Passw0rd' });
  });

  it('reads two lines as the password and the new password under --new-password-stdin', () => {
    expect(two('pw\nnew-Passw0rd')).toEqual({ kind: 'passwords-stdin', password: 'pw', newPassword: 'new-Passw0rd' });
    expect(two('pw\r\nnew-Passw0rd\r\n')).toEqual({ kind: 'passwords-stdin', password: 'pw', newPassword: 'new-Passw0rd' });
  });

  it('refuses an empty stdin and an empty first line', () => {
    for (const stdin of ['', '\n', '\r\n', '\nnew']) {
      expect(() => one(stdin)).toThrow(EMPTY_PASSWORD_MESSAGE);
      expect(() => two(stdin)).toThrow(EMPTY_PASSWORD_MESSAGE);
    }
  });

  it('refuses a second line without --new-password-stdin, an empty one followed by text included', () => {
    expect(() => one('pw\nnew')).toThrow(UNEXPECTED_SECOND_LINE_MESSAGE);
    expect(() => one('pw\n\nnew')).toThrow(UNEXPECTED_SECOND_LINE_MESSAGE);
  });

  it('refuses one line, or an empty second line, under --new-password-stdin', () => {
    expect(() => two('pw')).toThrow(MISSING_NEW_PASSWORD_MESSAGE);
    expect(() => two('pw\n')).toThrow(MISSING_NEW_PASSWORD_MESSAGE);
    expect(() => two('pw\n\n')).toThrow(MISSING_NEW_PASSWORD_MESSAGE);
  });

  it('refuses a non-empty third line', () => {
    expect(() => two('pw\nnew\nmore')).toThrow(TOO_MANY_LINES_MESSAGE);
    expect(() => two('pw\n\nmore')).toThrow(TOO_MANY_LINES_MESSAGE);
  });

  it('refuses with UserErrors, which the error handler prints once', () => {
    expect(() => two('pw')).toThrow(UserError);
  });
});
