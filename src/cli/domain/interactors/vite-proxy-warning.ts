/**
 * Warning printed by `walde dev` when the project declares a user pool or a
 * feed, whose manifests the frontend reads under `/_walde/manifests/`, and
 * `dev/ui/vite.config.ts` does not proxy the `/_walde` prefix.
 */
export const VITE_PROXY_WARNING =
  "dev/ui/vite.config.ts does not proxy /_walde to the local API server; change the '^/_walde/api' proxy key to '^/_walde' so the frontend reaches the manifests of the user pools and the feeds, and the local auth endpoints.";

const PROXY_KEY_PATTERN = /['"]\^?\/_walde['"]/;

/**
 * Pure check of `dev/ui/vite.config.ts` content. Returns null when the file
 * contains the key `^/_walde` or `/_walde` immediately closed by a single or
 * double quote; otherwise returns `VITE_PROXY_WARNING`.
 */
export function viteProxyWarning(viteConfigContent: string | null): string | null {
  if (viteConfigContent === null) {
    return VITE_PROXY_WARNING;
  }
  return PROXY_KEY_PATTERN.test(viteConfigContent) ? null : VITE_PROXY_WARNING;
}
