import { describe, expect, it } from 'vitest';
import { detectFormFields } from '../../src/content/formDetector';
import { fillApprovedFields } from '../../src/content/formFiller';
import type { FillPreviewItem } from '../../src/shared/models/FieldMapping';

function preview(selector: string, value: string, inputType = 'text'): FillPreviewItem {
  const targetElements = Array.from(document.querySelectorAll<HTMLElement>(selector));
  for (const element of targetElements) {
    Object.defineProperty(element, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ width: 100, height: 20 }) as DOMRect
    });
  }
  const candidate = detectFormFields(document).find((field) => {
    try {
      const currentElements = Array.from(document.querySelectorAll<HTMLElement>(field.selector));
      return (
        currentElements.length === targetElements.length &&
        currentElements.every((element, index) => element === targetElements[index])
      );
    } catch {
      return false;
    }
  });

  return {
    candidate: candidate
      ? { ...candidate }
      : {
          selector,
          inputType,
          tagName: 'input',
          options: [],
          required: false,
          visible: true,
          stableSelector: true
        },
    kind: 'fullName',
    confidence: 0.95,
    sensitive: false,
    fillable: true,
    requiresDirectReview: false,
    value,
    approved: true,
    status: 'approved'
  };
}

describe('form filler', () => {
  it('stops the remaining approved fields when the page adds a verification challenge', () => {
    document.body.innerHTML = '<input id="first" /><input id="second" />';
    const first = document.querySelector<HTMLInputElement>('#first')!;
    const second = document.querySelector<HTMLInputElement>('#second')!;
    const items = [preview('#first', 'Alex'), preview('#second', 'Morgan')];
    first.addEventListener('change', () => {
      const challenge = document.createElement('div');
      challenge.className = 'g-recaptcha';
      document.body.append(challenge);
    });
    const results = fillApprovedFields(items, document);
    expect(first.value).toBe('Alex');
    expect(second.value).toBe('');
    expect(results.map((result) => result.ok)).toEqual([true, false]);
    expect(results[1].message).toContain('verification');
  });
  it('stops before another field when the current page URL changes', () => {
    document.body.innerHTML = '<input id="first" /><input id="second" />';
    const first = document.querySelector<HTMLInputElement>('#first')!;
    const second = document.querySelector<HTMLInputElement>('#second')!;
    const items = [preview('#first', 'Alex'), preview('#second', 'Morgan')];
    const oldUrl = document.location.href;
    first.addEventListener('change', () => history.pushState(null, '', '#changed'));
    try {
      const results = fillApprovedFields(items, document);
      expect(first.value).toBe('Alex');
      expect(second.value).toBe('');
      expect(results.map((result) => result.ok)).toEqual([true, false]);
    } finally {
      history.replaceState(null, '', oldUrl);
    }
  });

  it('updates text inputs with native setter events', () => {
    document.body.innerHTML = '<input id="name" />';
    const input = document.querySelector<HTMLInputElement>('#name')!;
    let inputEvents = 0;
    input.addEventListener('input', () => (inputEvents += 1));

    const [result] = fillApprovedFields([preview('#name', 'Alex Morgan')], document);

    expect(result.ok).toBe(true);
    expect(input.value).toBe('Alex Morgan');
    expect(inputEvents).toBe(1);
  });

  it('matches select options by normalized label and value', () => {
    document.body.innerHTML = `
      <select id="state">
        <option value="">Select</option>
        <option value="IL">Illinois</option>
      </select>`;

    const item = preview('#state', ' illinois ');
    item.candidate.tagName = 'select';
    item.candidate.inputType = undefined;
    item.candidate.controlFamily = 'native-select';
    const [result] = fillApprovedFields([item], document);

    expect(result.ok).toBe(true);
    expect(document.querySelector<HTMLSelectElement>('#state')?.value).toBe('IL');
  });

  it('fills one matching radio option', () => {
    document.body.innerHTML = `
      <label><input id="yes" type="radio" name="workAuth" value="yes" /> Yes</label>
      <label><input id="no" type="radio" name="workAuth" value="no" /> No</label>`;
    const item = preview('input[name="workAuth"]', 'No', 'radio');
    item.candidate.name = 'workAuth';
    item.candidate.controlFamily = 'radio-group';

    const [result] = fillApprovedFields([item], document);

    expect(result.ok).toBe(true);
    expect(document.querySelector<HTMLInputElement>('#no')?.checked).toBe(true);
    expect(document.querySelector<HTMLInputElement>('#yes')?.checked).toBe(false);
  });

  it('stops a checkbox group if an earlier change relabels a later option', () => {
    document.body.innerHTML = `<label><input id="remote" type="checkbox" name="location" value="remote"> Remote</label>
      <label id="later"><input id="hybrid" type="checkbox" name="location" value="hybrid"> Hybrid</label>`;
    const item = preview('input[name="location"]', 'Remote, Hybrid', 'checkbox');
    const first = document.querySelector<HTMLInputElement>('#remote')!;
    const later = document.querySelector<HTMLInputElement>('#hybrid')!;
    first.addEventListener('change', () => {
      document.querySelector('#later')!.lastChild!.textContent = ' Different option';
    });
    const [result] = fillApprovedFields([item], document);
    expect(first.checked).toBe(true);
    expect(later.checked).toBe(false);
    expect(result.ok).toBe(false);
  });

  it('fills checkbox groups only when options match', () => {
    document.body.innerHTML = `
      <label><input id="remote" type="checkbox" name="location" value="remote" /> Remote</label>
      <label><input id="hybrid" type="checkbox" name="location" value="hybrid" /> Hybrid</label>`;
    const item = preview('input[name="location"]', 'Remote, Hybrid', 'checkbox');
    item.candidate.name = 'location';
    item.candidate.controlFamily = 'checkbox-group';

    const [result] = fillApprovedFields([item], document);

    expect(result.ok).toBe(true);
    expect(document.querySelector<HTMLInputElement>('#remote')?.checked).toBe(true);
    expect(document.querySelector<HTMLInputElement>('#hybrid')?.checked).toBe(true);
  });

  it('refuses disabled readonly hidden file and custom widget fields', () => {
    document.body.innerHTML = '<input id="disabled" disabled /><input id="resume" type="file" />';
    const disabled = preview('#disabled', 'Alex Morgan');
    disabled.candidate.disabled = true;
    const file = preview('#resume', 'resume.pdf', 'file');
    file.candidate.controlFamily = 'file-upload';
    const custom = preview('#custom', 'Bachelor');
    custom.candidate.controlFamily = 'aria-combobox';

    const results = fillApprovedFields([disabled, file, custom], document);

    expect(results.every((result) => !result.ok)).toBe(true);
  });
  it('makes checkbox groups match the approved set exactly', () => {
    document.body.innerHTML = `
      <label><input id="remote" type="checkbox" name="location" value="remote" /> Remote</label>
      <label><input id="hybrid" type="checkbox" name="location" value="hybrid" checked /> Hybrid</label>`;
    const item = preview('input[name="location"]', 'Remote', 'checkbox');
    item.candidate.name = 'location';
    item.candidate.controlFamily = 'checkbox-group';

    const [result] = fillApprovedFields([item], document);

    expect(result.ok).toBe(true);
    expect(document.querySelector<HTMLInputElement>('#remote')?.checked).toBe(true);
    expect(document.querySelector<HTMLInputElement>('#hybrid')?.checked).toBe(false);
  });

  it('refuses fields disabled by an ancestor fieldset', () => {
    document.body.innerHTML = '<fieldset disabled><input id="name" /></fieldset>';
    const [result] = fillApprovedFields([preview('#name', 'Alex Morgan')], document);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('Disabled fields');
  });

  it('rechecks stable identity attributes before filling', () => {
    document.body.innerHTML = '<input id="email" type="email" autocomplete="username" />';
    const item = preview('#email', 'alex@example.test', 'email');
    item.candidate.id = 'email';
    item.candidate.autocomplete = 'email';
    const [result] = fillApprovedFields([item], document);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('identity changed');
  });

  it('refuses multi-select controls', () => {
    document.body.innerHTML = `
      <select id="locations" multiple>
        <option value="remote">Remote</option>
        <option value="hybrid">Hybrid</option>
      </select>`;
    const item = preview('#locations', 'Remote');
    item.candidate.tagName = 'select';
    item.candidate.inputType = undefined;
    item.candidate.controlFamily = 'native-multi-select';
    const [result] = fillApprovedFields([item], document);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('Multiple-choice');
  });
});
