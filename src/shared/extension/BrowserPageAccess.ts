import type { ExtensionCommandResult } from './ExtensionMessaging';
import { isSamePageUrl, normalizePageUrl } from './PageCommandIntegrity';
import { classifyInjectionFailure, isRestrictedUrl } from './TabPermissions';

/** Ask Chromium to authorize a harmless, top-frame-only probe now.
 * An existing content-script response is not a current permission grant.
 */
export async function verifyBrowserPageAccess(
  tabId: number,
  expectedUrl: string
): Promise<ExtensionCommandResult> {
  if (
    !Number.isInteger(tabId) ||
    tabId < 0 ||
    !normalizePageUrl(expectedUrl) ||
    isRestrictedUrl(expectedUrl)
  ) {
    return {
      ok: false,
      userMessage: 'This page is not available for analysis.',
      reason: 'restricted-url'
    };
  }
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: () => window.location.href
    });
    const result = results[0];
    if (
      results.length !== 1 ||
      result?.frameId !== 0 ||
      typeof result.result !== 'string' ||
      !isSamePageUrl(expectedUrl, result.result)
    ) {
      return {
        ok: false,
        userMessage: 'The page changed. Open the page and analyze it again.',
        reason: 'tab-changed'
      };
    }
    return { ok: true };
  } catch (error) {
    const classified = classifyInjectionFailure(error);
    return {
      ok: false,
      userMessage: classified.userMessage,
      needsPermission: classified.needsPersistentPermission,
      reason: classified.reason
    };
  }
}
