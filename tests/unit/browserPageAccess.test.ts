import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyBrowserPageAccess } from '../../src/shared/extension/BrowserPageAccess';

const url = 'https://company.example.test/apply/123';

describe('fresh browser page authority', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('accepts a current top-frame grant without relying on a saved ping', async () => {
    const executeScript = vi
      .fn()
      .mockResolvedValue([{ frameId: 0, documentId: 'document-a', result: url }]);
    vi.stubGlobal('chrome', { scripting: { executeScript } });
    expect(await verifyBrowserPageAccess(2, url)).toEqual({ ok: true, documentId: 'document-a' });
    expect(executeScript).toHaveBeenCalledWith({
      target: { tabId: 2, frameIds: [0] },
      func: expect.any(Function)
    });
  });

  it('fails closed after browser permission rejection', async () => {
    const executeScript = vi.fn().mockRejectedValue(new Error('Missing host permission'));
    vi.stubGlobal('chrome', { scripting: { executeScript } });
    expect(await verifyBrowserPageAccess(2, url)).toMatchObject({
      ok: false,
      reason: 'host-access-denied',
      needsPermission: true
    });
  });

  it('rejects an unexpected frame or changed URL', async () => {
    const executeScript = vi
      .fn()
      .mockResolvedValueOnce([{ frameId: 1, result: url }])
      .mockResolvedValueOnce([{ frameId: 0, result: 'https://other.example.test/apply' }]);
    vi.stubGlobal('chrome', { scripting: { executeScript } });
    const changed = { ok: false, reason: 'tab-changed' };
    expect(await verifyBrowserPageAccess(2, url)).toMatchObject(changed);
    expect(await verifyBrowserPageAccess(2, url)).toMatchObject(changed);
  });

  it('rejects replacement documents even at an identical URL and refuses missing identity', async () => {
    const executeScript = vi
      .fn()
      .mockResolvedValueOnce([{ frameId: 0, documentId: 'document-b', result: url }])
      .mockResolvedValueOnce([{ frameId: 0, result: url }]);
    vi.stubGlobal('chrome', { scripting: { executeScript } });
    expect(await verifyBrowserPageAccess(2, url, 'document-a')).toMatchObject({
      ok: false,
      reason: 'tab-changed'
    });
    expect(await verifyBrowserPageAccess(2, url)).toMatchObject({
      ok: false,
      reason: 'tab-changed'
    });
  });

  it('never executes a probe for a restricted or credential-bearing URL', async () => {
    const executeScript = vi.fn();
    vi.stubGlobal('chrome', { scripting: { executeScript } });
    const restricted = await verifyBrowserPageAccess(2, 'chrome://extensions');
    const credentials = await verifyBrowserPageAccess(2, 'https://user:pass@example.test/');
    expect(restricted.ok).toBe(false);
    expect(credentials.ok).toBe(false);
    expect(executeScript).not.toHaveBeenCalled();
  });
});
