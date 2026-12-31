import type { FieldMappingKind, FillPreviewItem, FillResult } from '../models/FieldMapping';

export interface FillApprovedFieldsRequest {
  pageUrl: string;
  documentId: string;
  analysisId: string;
  preview: FillPreviewItem[];
}

export const maxFillItems = 500;
const maxSelectorLength = 2000;
const maxValueLength = 20000;
const maxMessageLength = 4000;
const maxMetadataLength = 4000;
const maxOptionLength = 1000;
const maxOptions = 500;

const fieldMappingKinds = new Set<FieldMappingKind>([
  'firstName',
  'lastName',
  'fullName',
  'email',
  'phone',
  'address',
  'city',
  'state',
  'zip',
  'linkedInUrl',
  'githubUrl',
  'portfolioUrl',
  'resumeUpload',
  'coverLetterUpload',
  'workAuthorization',
  'sponsorship',
  'desiredSalary',
  'earliestStartDate',
  'currentEmployer',
  'education',
  'workExperience',
  'yearsExperience',
  'highestDegree',
  'availability',
  'willingToRelocate',
  'remotePreference',
  'voluntaryDemographic',
  'disability',
  'veteranStatus',
  'gender',
  'race',
  'ethnicity',
  'pronouns',
  'unknown'
]);

const previewStatuses = new Set([
  'pending',
  'approved',
  'rejected',
  'filled',
  'failed',
  'manual-only'
]);

const controlFamilies = new Set([
  'native-input',
  'native-textarea',
  'native-select',
  'native-multi-select',
  'radio-group',
  'checkbox-group',
  'file-upload',
  'aria-combobox',
  'custom-select',
  'unknown-widget'
]);

const candidateSources = new Set(['native-control', 'aria-widget', 'grouped-control']);
const previewItemKeys = new Set([
  'candidate',
  'kind',
  'confidence',
  'sensitive',
  'fillable',
  'requiresDirectReview',
  'warning',
  'explanation',
  'value',
  'approved',
  'rejected',
  'status'
]);
const candidateKeys = new Set([
  'selector',
  'inputType',
  'tagName',
  'labelText',
  'ariaLabel',
  'ariaDescribedBy',
  'ariaLabelledBy',
  'formContext',
  'domIdentity',
  'placeholder',
  'name',
  'id',
  'autocomplete',
  'dataTestId',
  'nearbyText',
  'sectionHeading',
  'groupName',
  'groupLabel',
  'fieldsetLegend',
  'options',
  'optionValues',
  'optionCount',
  'optionListComplete',
  'groupMemberCount',
  'groupMemberIdentities',
  'required',
  'visible',
  'disabled',
  'readOnly',
  'role',
  'controlFamily',
  'candidateSource',
  'frameWarning',
  'stableSelector',
  'classificationContextComplete'
]);
const fillResultKeys = new Set(['selector', 'ok', 'message']);

export function normalizePageUrl(value: string): string | undefined {
  try {
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 4000) return undefined;
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
    if (url.username || url.password) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

export function isSamePageUrl(expected: string, actual: string): boolean {
  const expectedUrl = normalizePageUrl(expected);
  const actualUrl = normalizePageUrl(actual);
  return Boolean(expectedUrl && actualUrl && expectedUrl === actualUrl);
}

/**
 * Extension-owned views can edit a saved session. A content script, however,
 * may only access a session belonging to the exact page that sent the message.
 */
export function canAccessSessionPageFromSender(
  sender: { tab?: { url?: string }; url?: string },
  pageUrl: string
): boolean {
  if (!sender.tab) return true;
  const actualUrl = sender.tab.url ?? sender.url;
  return typeof actualUrl === 'string' && isSamePageUrl(actualUrl, pageUrl);
}

/**
 * Job extraction intentionally strips common tracking parameters and fragments.
 * A content script must still only save a posting for its own exact page,
 * even after these harmless URL decorations have been removed.
 */
export function canSaveJobFromSender(
  sender: { tab?: { url?: string }; url?: string },
  jobSourceUrl: string
): boolean {
  if (!sender.tab) return true;
  const senderUrl = sender.tab.url ?? sender.url;
  if (!senderUrl) return false;
  const normalizedSender = normalizeJobSourceUrl(senderUrl);
  const normalizedJob = normalizeJobSourceUrl(jobSourceUrl);
  return Boolean(normalizedSender && normalizedJob && normalizedSender === normalizedJob);
}

function normalizeJobSourceUrl(value: string): string | undefined {
  const normalized = normalizePageUrl(value);
  if (!normalized) return undefined;
  const url = new URL(normalized);
  url.hash = '';
  for (const name of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) {
    url.searchParams.delete(name);
  }
  return url.href;
}

export function isValidPageIdentity(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9-]{1,128}$/.test(value);
}

export function readFillApprovedFieldsRequest(
  value: unknown
): FillApprovedFieldsRequest | undefined {
  if (!isRecord(value)) return undefined;
  const pageUrl = typeof value.pageUrl === 'string' ? normalizePageUrl(value.pageUrl) : undefined;
  if (
    !pageUrl ||
    !isValidPageIdentity(value.documentId) ||
    !isValidPageIdentity(value.analysisId) ||
    !isValidFillPreviewArray(value.preview) ||
    Object.keys(value).some(
      (key) => !['pageUrl', 'documentId', 'analysisId', 'preview'].includes(key)
    )
  )
    return undefined;
  return {
    pageUrl,
    documentId: value.documentId,
    analysisId: value.analysisId,
    preview: value.preview
  };
}

/**
 * The content-script response is untrusted until it is tied to the requested
 * page and every reported fill is tied to an explicitly approved selector.
 * The page may already have changed even when a response is malformed, so
 * callers must not blindly retry a fill.
 */
export function isVerifiedFillResponse(
  value: unknown,
  pageUrl: string,
  approvedPreview: FillPreviewItem[]
): boolean {
  if (
    !isRecord(value) ||
    value.pageMatched !== true ||
    typeof value.pageUrl !== 'string' ||
    !isSamePageUrl(value.pageUrl, pageUrl) ||
    !isRecord(value.verification) ||
    typeof value.verification.detected !== 'boolean' ||
    !Array.isArray(value.verification.reasons) ||
    !value.verification.reasons.every(
      (reason: unknown) => typeof reason === 'string' && reason.length <= 4000
    ) ||
    !isValidFillResultArray(value.results)
  ) {
    return false;
  }
  const approved = new Set(
    approvedPreview.filter((item) => item.approved).map((item) => item.candidate.selector)
  );
  return value.results.every((result: FillResult) => approved.has(result.selector));
}

export function isValidFillPreviewArray(value: unknown): value is FillPreviewItem[] {
  return (
    Array.isArray(value) &&
    value.length <= maxFillItems &&
    value.every(isValidFillPreviewItem) &&
    hasUniqueSelectors(value)
  );
}

export function isValidFillResultArray(value: unknown): value is FillResult[] {
  return (
    Array.isArray(value) &&
    value.length <= maxFillItems &&
    value.every(
      (item) =>
        isRecord(item) &&
        hasOnlyAllowedKeys(item, fillResultKeys) &&
        isBoundedString(item.selector, maxSelectorLength) &&
        typeof item.ok === 'boolean' &&
        isBoundedString(item.message, maxMessageLength, true)
    ) &&
    new Set(value.map((item) => item.selector)).size === value.length
  );
}

export function areFillResultsBoundToPreview(
  preview: FillPreviewItem[],
  results: FillResult[]
): boolean {
  const previewSelectors = new Set(preview.map((item) => item.candidate.selector));
  return results.every((result) => previewSelectors.has(result.selector));
}

export function areFillResultsConsistentWithPreview(
  preview: FillPreviewItem[],
  results: FillResult[]
): boolean {
  const previewBySelector = new Map(
    preview.map((item) => [item.candidate.selector, item] as const)
  );
  return results.every((result) => {
    const item = previewBySelector.get(result.selector);
    return Boolean(item && item.approved && item.status === (result.ok ? 'filled' : 'failed'));
  });
}

function isValidFillPreviewItem(value: unknown): value is FillPreviewItem {
  if (
    !isRecord(value) ||
    !hasOnlyAllowedKeys(value, previewItemKeys) ||
    !isRecord(value.candidate) ||
    !hasOnlyAllowedKeys(value.candidate, candidateKeys)
  ) {
    return false;
  }
  const candidate = value.candidate;
  return (
    isBoundedString(candidate.selector, maxSelectorLength) &&
    isBoundedString(candidate.tagName, 40) &&
    Array.isArray(candidate.options) &&
    candidate.options.length <= maxOptions &&
    candidate.options.every((option) => isBoundedString(option, maxOptionLength, true)) &&
    (candidate.optionValues === undefined ||
      (Array.isArray(candidate.optionValues) &&
        candidate.optionValues.length <= maxOptions &&
        candidate.optionValues.every((option) =>
          isBoundedString(option, maxOptionLength, true)
        ))) &&
    (candidate.groupMemberCount === undefined ||
      (Number.isInteger(candidate.groupMemberCount) &&
        candidate.groupMemberCount >= 1 &&
        candidate.groupMemberCount <= 101)) &&
    (candidate.optionCount === undefined ||
      (Number.isInteger(candidate.optionCount) &&
        candidate.optionCount >= 0 &&
        candidate.optionCount <= 101)) &&
    (candidate.optionListComplete === undefined ||
      typeof candidate.optionListComplete === 'boolean') &&
    (candidate.domIdentity === undefined ||
      (Number.isSafeInteger(candidate.domIdentity) && candidate.domIdentity >= 1)) &&
    (candidate.groupMemberIdentities === undefined ||
      (Array.isArray(candidate.groupMemberIdentities) &&
        candidate.groupMemberIdentities.length <= 100 &&
        candidate.groupMemberIdentities.every(
          (identity) => Number.isSafeInteger(identity) && identity >= 1
        ))) &&
    everyOptionalStringBounded(candidate, [
      'inputType',
      'labelText',
      'ariaLabel',
      'ariaDescribedBy',
      'ariaLabelledBy',
      'formContext',
      'placeholder',
      'name',
      'id',
      'autocomplete',
      'dataTestId',
      'nearbyText',
      'sectionHeading',
      'groupName',
      'groupLabel',
      'fieldsetLegend',
      'role',
      'frameWarning'
    ]) &&
    optionalEnum(candidate.controlFamily, controlFamilies) &&
    optionalEnum(candidate.candidateSource, candidateSources) &&
    typeof candidate.required === 'boolean' &&
    typeof candidate.visible === 'boolean' &&
    optionalBoolean(candidate.disabled) &&
    optionalBoolean(candidate.readOnly) &&
    optionalBoolean(candidate.stableSelector) &&
    optionalBoolean(candidate.classificationContextComplete) &&
    typeof value.kind === 'string' &&
    fieldMappingKinds.has(value.kind as FieldMappingKind) &&
    typeof value.confidence === 'number' &&
    Number.isFinite(value.confidence) &&
    value.confidence >= 0 &&
    value.confidence <= 1 &&
    typeof value.sensitive === 'boolean' &&
    typeof value.fillable === 'boolean' &&
    typeof value.requiresDirectReview === 'boolean' &&
    typeof value.approved === 'boolean' &&
    optionalBoolean(value.rejected) &&
    (value.status === undefined || previewStatuses.has(String(value.status))) &&
    (value.value === undefined ||
      (typeof value.value === 'string' && value.value.length <= maxValueLength)) &&
    (value.warning === undefined || isBoundedString(value.warning, maxMessageLength, true)) &&
    (value.explanation === undefined || isBoundedString(value.explanation, maxMessageLength, true))
  );
}

function everyOptionalStringBounded(value: Record<string, any>, keys: string[]): boolean {
  return keys.every(
    (key) =>
      value[key] === undefined ||
      (typeof value[key] === 'string' && value[key].length <= maxMetadataLength)
  );
}

function optionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean';
}

function optionalEnum(value: unknown, values: Set<string>): boolean {
  return value === undefined || (typeof value === 'string' && values.has(value));
}

function isBoundedString(value: unknown, maxLength: number, allowEmpty = false): value is string {
  return (
    typeof value === 'string' &&
    value.length <= maxLength &&
    (allowEmpty || value.trim().length > 0)
  );
}

function hasUniqueSelectors(items: FillPreviewItem[]): boolean {
  const selectors = items.map((item) => item.candidate.selector);
  return new Set(selectors).size === selectors.length;
}

function hasOnlyAllowedKeys(value: Record<string, any>, allowed: Set<string>): boolean {
  return Object.keys(value).every((key) => allowed.has(key));
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
