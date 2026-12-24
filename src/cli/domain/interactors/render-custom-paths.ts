import { renderCloudApiCustomPaths, type CloudApiCustomPath } from '@walde.ai/sdk';

/**
 * The APIs with a path of their own, which a push prints after its trigger
 * summary: the URL path to give to an outside caller, and who may call it.
 * Nothing when no API declares one. The SDK owns the text, because
 * `walde dev` prints the same block from its server.
 */
export function renderCustomPaths(customPaths: readonly CloudApiCustomPath[]): string {
  return renderCloudApiCustomPaths(customPaths);
}
