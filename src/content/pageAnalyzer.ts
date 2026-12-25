import { detectCaptchaAndBotCheck } from '../shared/security/CaptchaAndBotCheckRules';
import {
  isSamePageUrl,
  isValidPageIdentity,
  maxFillItems,
  readFillApprovedFieldsRequest
} from '../shared/extension/PageCommandIntegrity';
import { PageAnalysisLease } from '../shared/extension/PageAnalysisLease';
import { safeSendBackgroundMessage } from '../shared/extension/SafeBackgroundCommand';
import { extractJobPostingFromDocument } from './jobPageExtractor';
import { detectApplicationIframeWarnings, detectFormFields } from './formDetector';
import { mapFieldCandidates } from './fieldMapper';
import { fillApprovedFields } from './formFiller';
import type {
  ContentMessage,
  ContentPingResponse,
  FillApprovedFieldsResponse
} from './contentMessenger';
import {
  closeInPageAssistant,
  getInPageAssistantStatus,
  openInPageAssistant,
  toggleInPageAssistant
} from './inPageAssistant/InPageAssistantController';

declare global {
  // Repeated executeScript calls should not register duplicate listeners.
  var __rapidRobotJobAssistantContentReady: boolean | undefined;
}

export function analyzeJobPage() {
  return {
    job: extractJobPostingFromDocument(document),
    verification: detectCaptchaAndBotCheck(document)
  };
}

export function analyzeApplicationFields() {
  const verification = detectCaptchaAndBotCheck(document);
  const detectedFields = detectFormFields(document);
  const fields = detectedFields.slice(0, maxFillItems);
  const mappings = mapFieldCandidates(fields);
  const iframeWarnings = detectApplicationIframeWarnings(document);
  const limitWarnings =
    detectedFields.length > maxFillItems || detectedFields.truncated
      ? [
          'Page analysis reached its field limit. Some fields may be omitted; review the page manually.'
        ]
      : [];
  const manualOnlyCount = mappings.filter(
    (mapping) =>
      !mapping.fillable ||
      mapping.candidate.inputType === 'file' ||
      mapping.candidate.disabled ||
      mapping.candidate.readOnly ||
      !mapping.candidate.visible ||
      mapping.candidate.stableSelector === false ||
      mapping.candidate.candidateSource === 'aria-widget' ||
      ['resumeUpload', 'coverLetterUpload'].includes(mapping.kind)
  ).length;
  return {
    pageUrl: document.location.href,
    fields,
    mappings,
    verification,
    warnings: [
      ...(iframeWarnings.length && fields.length === 0 ? iframeWarnings : []),
      ...limitWarnings
    ],
    iframeWarnings,
    fieldCount: fields.length,
    fillableCount: mappings.filter((mapping) => mapping.fillable).length,
    manualOnlyCount,
    sensitiveCount: mappings.filter((mapping) => mapping.sensitive).length,
    unknownCount: mappings.filter((mapping) => mapping.kind === 'unknown').length
  };
}

export function pingContentScript(): ContentPingResponse {
  return {
    ok: true,
    name: 'Rapid Robot Job Assistant content script',
    ready: true,
    url: document.location.href
  };
}

const analysisLease = new PageAnalysisLease();
let commandInProgress = false;

async function authorizePageCommand(expectedDocumentId?: string): Promise<string | undefined> {
  const pageUrl = document.location.href;
  const result = await safeSendBackgroundMessage({
    command: 'CHECK_CURRENT_PAGE_ACCESS',
    payload: pageUrl
  });
  if (
    !result.ok ||
    !isValidPageIdentity(result.documentId) ||
    (expectedDocumentId !== undefined && result.documentId !== expectedDocumentId) ||
    !isSamePageUrl(pageUrl, document.location.href)
  )
    return undefined;
  return result.documentId;
}

async function runVerifiedContentCommand(message: ContentMessage): Promise<unknown> {
  if (commandInProgress)
    return { ok: false, userMessage: 'A page command is already in progress.' };
  commandInProgress = true;
  try {
    const request =
      message.command === 'FILL_APPROVED_FIELDS'
        ? readFillApprovedFieldsRequest(message.payload)
        : undefined;
    if (message.command === 'FILL_APPROVED_FIELDS' && !request) {
      return { ok: false, userMessage: 'The fill request was invalid. Analyze fields again.' };
    }
    const documentId = await authorizePageCommand(request?.documentId);
    if (!documentId) {
      analysisLease.invalidate();
      closeInPageAssistant();
      return {
        ok: false,
        userMessage: 'The current browser document or permission could not be verified.'
      };
    }
    if (message.command === 'OPEN_IN_PAGE_ASSISTANT') return await openInPageAssistant();
    if (message.command === 'TOGGLE_IN_PAGE_ASSISTANT') return await toggleInPageAssistant();
    if (message.command === 'ANALYZE_JOB_PAGE') return analyzeJobPage();
    if (message.command === 'ANALYZE_APPLICATION_FIELDS') {
      const result = analyzeApplicationFields();
      return { ...result, analysisId: analysisLease.issue(documentId, result.pageUrl) };
    }
    if (message.command === 'FILL_APPROVED_FIELDS' && request) {
      const currentPageUrl = document.location.href;
      if (
        !isSamePageUrl(request.pageUrl, currentPageUrl) ||
        !analysisLease.consume(documentId, currentPageUrl, request.analysisId)
      ) {
        return {
          ok: false,
          userMessage: 'The analysis is stale or already used. Inspect the form and analyze again.'
        };
      }
      const verification = detectCaptchaAndBotCheck(document);
      const results = verification.detected ? [] : fillApprovedFields(request.preview, document);
      const response: FillApprovedFieldsResponse = {
        pageUrl: currentPageUrl,
        pageMatched: true,
        verification: verification.detected ? verification : detectCaptchaAndBotCheck(document),
        results
      };
      return response;
    }
    return { ok: false, userMessage: 'Unsupported page command.' };
  } finally {
    commandInProgress = false;
  }
}

if (globalThis.chrome?.runtime?.onMessage && !globalThis.__rapidRobotJobAssistantContentReady) {
  globalThis.__rapidRobotJobAssistantContentReady = true;
  chrome.runtime.onMessage.addListener((message: ContentMessage, _sender, sendResponse) => {
    if (message.command === 'PING_CONTENT_SCRIPT') {
      sendResponse(pingContentScript());
      return true;
    }
    if (message.command === 'CLOSE_IN_PAGE_ASSISTANT') {
      sendResponse(closeInPageAssistant());
      return true;
    }
    if (message.command === 'IN_PAGE_ASSISTANT_STATUS') {
      sendResponse(getInPageAssistantStatus());
      return true;
    }
    if (
      [
        'OPEN_IN_PAGE_ASSISTANT',
        'TOGGLE_IN_PAGE_ASSISTANT',
        'ANALYZE_JOB_PAGE',
        'ANALYZE_APPLICATION_FIELDS',
        'FILL_APPROVED_FIELDS'
      ].includes(message.command)
    ) {
      void runVerifiedContentCommand(message)
        .then(sendResponse)
        .catch(() =>
          sendResponse({
            ok: false,
            userMessage: 'The page command could not be verified. Analyze again.'
          })
        );
      return true;
    }
    return false;
  });
}
