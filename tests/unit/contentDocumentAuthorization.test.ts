import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContentMessage } from '../../src/content/contentMessenger';
import type { FillPreviewItem } from '../../src/shared/models/FieldMapping';

afterEach(() => {
  delete globalThis.__rapidRobotJobAssistantContentReady;
  vi.unstubAllGlobals();
});

describe('content message document authorization', () => {
  it('allows one reviewed fill and rejects reload, replay and revoked authority', async () => {
    vi.resetModules();
    document.body.innerHTML =
      '<label for="name">Full name</label><input id="name" autocomplete="name">';
    const input = document.querySelector<HTMLInputElement>('#name')!;
    Object.defineProperty(input, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ width: 100, height: 20 }) as DOMRect
    });
    let permission = true;
    let documentId = 'document-a';
    let listener: (
      message: ContentMessage,
      sender: unknown,
      respond: (value: unknown) => void
    ) => boolean;
    vi.stubGlobal('chrome', {
      runtime: {
        onMessage: { addListener: (value: typeof listener) => (listener = value) },
        sendMessage: vi.fn(async () => ({ ok: permission, documentId }))
      }
    });
    await import('../../src/content/pageAnalyzer');
    const dispatch = (message: ContentMessage) =>
      new Promise<unknown>((resolve) => {
        expect(listener(message, {}, resolve)).toBe(true);
      });
    const analyze = async () =>
      (await dispatch({ command: 'ANALYZE_APPLICATION_FIELDS' })) as {
        pageUrl: string;
        analysisId: string;
        mappings: FillPreviewItem[];
      };
    const analysis = await analyze();
    expect(analysis.analysisId).toBeTruthy();
    const mapping = analysis.mappings[0];
    expect(mapping.candidate.selector).toBe('#name');
    const payload = {
      pageUrl: analysis.pageUrl,
      documentId,
      analysisId: analysis.analysisId,
      preview: [{ ...mapping, value: 'Alex Morgan', approved: true, status: 'approved' }]
    };
    const fill = () => dispatch({ command: 'FILL_APPROVED_FIELDS', payload });
    documentId = 'document-b';
    expect(await fill()).toMatchObject({ ok: false });
    expect(input.value).toBe('');
    documentId = 'document-a';
    expect(await fill()).toMatchObject({ ok: false }); // Denial discarded the old lease.
    payload.analysisId = (await analyze()).analysisId;
    expect(await fill()).toMatchObject({ pageMatched: true, results: [{ ok: true }] });
    expect(input.value).toBe('Alex Morgan');
    input.value = '';
    expect(await fill()).toMatchObject({ ok: false });
    expect(input.value).toBe('');
    payload.analysisId = (await analyze()).analysisId;
    permission = false;
    expect(await fill()).toMatchObject({ ok: false });
    permission = true;
    expect(await fill()).toMatchObject({ ok: false });
    expect(input.value).toBe('');
  });
});
