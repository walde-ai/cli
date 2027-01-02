import { describe, expect, it } from 'vitest';

import { viteAddressOf } from '@/cli/domain/interactors/local-site-address';

describe('viteAddressOf', () => {
  it.each([
    ['the usual line', '  ➜  Local:   http://localhost:5173/', 'http://localhost:5173'],
    ['another port', '  ➜  Local:   http://localhost:5174/', 'http://localhost:5174'],
    ['HTTPS', '  ➜  Local:   https://localhost:5173/', 'https://localhost:5173'],
    ['a base path', '  ➜  Local:   http://localhost:5173/shop/', 'http://localhost:5173/shop'],
    ['colors', '  \u001b[32m➜\u001b[39m  \u001b[1mLocal\u001b[22m:   \u001b[36mhttp://localhost:\u001b[1m5173\u001b[22m/\u001b[39m', 'http://localhost:5173'],
  ])('reads the address from %s', (_, line, address) => {
    expect(viteAddressOf(line)).toBe(address);
  });

  it.each(['  ➜  Network: http://192.168.1.20:5173/', '  ➜  Network: use --host to expose', '  VITE v8.0.1  ready in 320 ms', 'Local: nothing', 'see http://localhost:5173/', ''])(
    'reads nothing from %j', (line) => {
      expect(viteAddressOf(line)).toBeNull();
    },
  );
});
