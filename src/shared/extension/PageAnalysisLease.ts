import { isSamePageUrl, isValidPageIdentity } from './PageCommandIntegrity';

/** Ephemeral, single-use authority for a particular analyzed top-level document.
 * Never persisted in session history or shared with the website. */
export class PageAnalysisLease {
  private current?: { documentId: string; pageUrl: string; analysisId: string };

  constructor(
    private readonly createId: () => string = () =>
      Array.from(crypto.getRandomValues(new Uint32Array(4)), (word) =>
        word.toString(16).padStart(8, '0')
      ).join('')
  ) {}

  issue(documentId: string, pageUrl: string): string {
    const analysisId = this.createId();
    this.current = { documentId, pageUrl, analysisId };
    return analysisId;
  }

  invalidate(): void {
    this.current = undefined;
  }

  consume(documentId: string, pageUrl: string, analysisId: string): boolean {
    const current = this.current;
    if (
      !current ||
      !isValidPageIdentity(documentId) ||
      current.documentId !== documentId ||
      current.analysisId !== analysisId ||
      !isSamePageUrl(current.pageUrl, pageUrl)
    ) {
      return false;
    }
    this.current = undefined;
    return true;
  }
}
