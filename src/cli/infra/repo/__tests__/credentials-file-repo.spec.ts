import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Credentials } from '@/cli/domain/entities/credentials';
import { CredentialsFileRepo } from '@/cli/infra/repo/credentials-file-repo';

describe.skipIf(process.platform === 'win32')('CredentialsFileRepo file mode', () => {
  let root: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-cli-credentials-'));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('creates the credentials file readable by its owner only', async () => {
    const file = path.join(root, '.walde', 'credentials.beta.json');
    await new CredentialsFileRepo(() => file).save(new Credentials('access', 'refresh', 'id'));
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ accessToken: 'access', refreshToken: 'refresh', idToken: 'id' });
  });

  it('leaves the mode of a file that exists', async () => {
    const file = path.join(root, 'credentials.json');
    fs.writeFileSync(file, '{}');
    fs.chmodSync(file, 0o644);
    await new CredentialsFileRepo(() => file).save(new Credentials('access', 'refresh', 'id'));
    expect(fs.statSync(file).mode & 0o777).toBe(0o644);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).accessToken).toBe('access');
  });
});
