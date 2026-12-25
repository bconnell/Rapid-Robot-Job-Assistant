import { describe, expect, it, vi } from 'vitest';
import { extractJobPostingFromDocument } from '../../src/content/jobPageExtractor';

describe('job page extraction resource limits', () => {
  it('extracts company names from a plain company class', () => {
    document.body.innerHTML = `
      <h1 class="job-title">Frontend Engineer</h1>
      <div class="company">Example Robotics</div>
      <section class="job-description">${'Build TypeScript interfaces. '.repeat(8)}</section>`;

    const job = extractJobPostingFromDocument(document);

    expect(job.title).toBe('Frontend Engineer');
    expect(job.company).toBe('Example Robotics');
  });

  it('bounds candidate text extraction without cloning page subtrees', () => {
    document.body.innerHTML = Array.from(
      { length: 50 },
      (_, index) =>
        `<article>Role ${index}. ${'Synthetic job description content. '.repeat(400)}</article>`
    ).join('');
    const cloneNode = vi.spyOn(HTMLElement.prototype, 'cloneNode');
    const querySelectorAll = vi.spyOn(Document.prototype, 'querySelectorAll');

    try {
      const job = extractJobPostingFromDocument(document);

      expect(job.descriptionText.length).toBeLessThanOrEqual(12_000);
      expect(job.descriptionText).toContain('Role 0');
      expect(cloneNode).not.toHaveBeenCalled();
      expect(querySelectorAll).not.toHaveBeenCalled();
    } finally {
      cloneNode.mockRestore();
      querySelectorAll.mockRestore();
    }
  });

  it('caps selector traversal on a large page with no matching job metadata', () => {
    // Preserve the 20,000-node challenge without timing the HTML parser.
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 20_000; i += 1) fragment.append(document.createElement('div'));
    document.body.replaceChildren(fragment);
    expect(document.body.childElementCount).toBe(20_000);
    const matches = vi.spyOn(Element.prototype, 'matches');
    const original = TreeWalker.prototype.nextNode;
    let visited = 0;
    TreeWalker.prototype.nextNode = function () {
      visited += 1;
      return original.call(this);
    };

    try {
      extractJobPostingFromDocument(document);

      expect(matches.mock.calls.length).toBeLessThan(250_000);
      expect(visited).toBeLessThan(250_000);
    } finally {
      matches.mockRestore();
      TreeWalker.prototype.nextNode = original;
      document.body.replaceChildren();
    }
  }, 60_000);
});
