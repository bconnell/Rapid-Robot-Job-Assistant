import { describe, expect, it } from 'vitest';
import { PageAnalysisLease } from '../../src/shared/extension/PageAnalysisLease';

const page = 'https://jobs.example.test/apply/123';

describe('ephemeral document-bound analysis authority', () => {
  it('rejects the same URL in a replacement document and consumes exactly once', () => {
    const lease = new PageAnalysisLease(() => 'analysis-a');
    const token = lease.issue('document-a', page);
    expect(lease.consume('document-b', page, token)).toBe(false);
    expect(lease.consume('document-a', page + '?different', token)).toBe(false);
    expect(lease.consume('document-a', page, token)).toBe(true);
    expect(lease.consume('document-a', page, token)).toBe(false);
  });

  it('rejects a previously issued analysis after authority is lost', () => {
    const lease = new PageAnalysisLease(() => 'analysis-a');
    const token = lease.issue('document-a', page);
    lease.invalidate();
    expect(lease.consume('document-a', page, token)).toBe(false);
  });

  it('invalidates a previous analysis when newer fields are inspected', () => {
    let count = 0;
    const lease = new PageAnalysisLease(() => 'analysis-' + ++count);
    const stale = lease.issue('document-a', page);
    const current = lease.issue('document-a', page);
    expect(lease.consume('document-a', page, stale)).toBe(false);
    expect(lease.consume('document-a', page, current)).toBe(true);
  });
});
