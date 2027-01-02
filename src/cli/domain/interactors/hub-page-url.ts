/**
 * A page of the hub of the environment the endpoint belongs to: the API host
 * `api.<domain>` serves the hub at `hub.<domain>` (`api.walde.ai` and
 * `hub.walde.ai`, `api.gamma.walde.ai` and `hub.gamma.walde.ai`). An endpoint
 * without such a host answers Production's hub.
 */
export function hubPageUrl(endpoint: string, path: string): string {
  const url = URL.canParse(endpoint) ? new URL(endpoint) : null;
  if (url === null || !url.hostname.startsWith('api.')) return `https://hub.walde.ai${path}`;
  return `${url.protocol}//hub.${url.hostname.slice('api.'.length)}${path}`;
}
