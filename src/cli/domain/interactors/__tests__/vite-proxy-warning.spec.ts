import { describe, expect, it } from 'vitest';

import { VITE_PROXY_WARNING, viteProxyWarning } from '@/cli/domain/interactors/vite-proxy-warning';

describe('viteProxyWarning', () => {
  it('returns null when proxy key is ^/_walde or /_walde in single or double quotes', () => {
    expect(viteProxyWarning("proxy: { '^/_walde': { target: 'http://localhost:3001' } }")).toBeNull();
    expect(viteProxyWarning('proxy: { "^/_walde": { target: "http://localhost:3001" } }')).toBeNull();
    expect(viteProxyWarning("proxy: { '/_walde': { target: 'http://localhost:3001' } }")).toBeNull();
    expect(viteProxyWarning('proxy: { "/_walde": { target: "http://localhost:3001" } }')).toBeNull();
  });

  it('returns the warning when proxy key is still ^/_walde/api or file is missing', () => {
    expect(viteProxyWarning("proxy: { '^/_walde/api': { target: 'http://localhost:3001' } }")).toBe(
      VITE_PROXY_WARNING,
    );
    expect(viteProxyWarning('export default defineConfig({})')).toBe(VITE_PROXY_WARNING);
    expect(viteProxyWarning(null)).toBe(VITE_PROXY_WARNING);
  });
});
