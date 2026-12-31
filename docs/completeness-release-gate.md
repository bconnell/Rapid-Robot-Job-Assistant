# Completeness Release Gate

This is one consolidated acceptance gate, not a backlog of indefinite micro-slices.

## Goal and scope

**/goal:** Deliver a usable, local-first Chromium Manifest V3 job assistant that helps one user collect a truthful profile, review job pages, inspect application fields, approve safe values, fill only those approved values, preserve application history, recover local records, and finish submissions manually.

**/loop:** Inspect actual workflows, implement real missing behavior, integrate all surfaces, attack negative paths, run executable and browser gates, record evidence, recheck the exact candidate, and stop only at a verified acceptance boundary.

No mass submitting, CAPTCHA circumvention, authentication bypass, remote model requests without explicit review, or invented qualifications. Existing public documentation defines those boundaries. Publishing to the Chrome Web Store requires external credentials and is not silently inferred from a local build.

## Product completeness matrix

| End-to-end workflow                                                                      | Source candidate                                                    | Executable acceptance                |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------ |
| Paste or import DOCX, parse and review profile, save, activate, switch                   | Implemented; profile and resume saves use one IndexedDB transaction | **PASS (synthetic CFT, 2026-10-31)** |
| Analyze a job page, reject false or empty detections, store and dedupe                   | Existing implementation reviewed                                    | **PASS (synthetic CFT, 2026-10-31)** |
| Match the selected profile to a job and offer truthful, reviewable wording               | Local-only matches and supported wording in both assistant surfaces | **PASS (synthetic CFT, 2026-10-31)** |
| Save and manually check job-search URLs, preserve URL safety                             | Existing implementation reviewed                                    | **PASS (synthetic CFT, 2026-10-31)** |
| Detect fields, map supported values, identify sensitive or unknown fields                | Existing implementation reviewed                                    | **PASS (synthetic CFT, 2026-10-31)** |
| Explicit review and approval, exact page binding, no automatic submission                | Existing implementation reviewed                                    | **PASS (synthetic CFT, 2026-10-31)** |
| Persist and resume sessions without reusing stale fill approvals                         | Existing implementation reviewed                                    | **PASS (synthetic CFT, 2026-10-31)** |
| Export a consistent snapshot of all seven IndexedDB stores                               | Implemented; size-limited with explicit refusal                     | **PASS (synthetic CFT, 2026-10-31)** |
| Preview and atomically add validated records, preserve duplicates and roll back failures | Implemented; accepts version-one four-collection backups            | **PASS (synthetic CFT, 2026-10-31)** |
| Atomic targeted cleanup of profiles, searches, and job history                           | Implemented with transaction failure handling                       | **PASS (synthetic CFT, 2026-10-31)** |
| Popup, side panel, Options, restricted-page fallback, error feedback                     | Error handling and rendered UI states exercised                     | **PASS (synthetic CFT, 2026-10-31)** |

**Source candidate** means the code exists and was inspected. The PASS results above additionally require executable synthetic acceptance; they are not hosted CI evidence. The connected source behavior is committed as `c8a77f2`. The numbered gates apply to the exact commit selected for integration, including later documentation-only commits.

## Mandatory local owner gates

Run against the **exact Git commit to be merged** in an isolated checkout, with synthetic fixtures and without production application data:

1. Capture the exact commit SHA, disk free space, Node/npm/Chromium versions, and working-tree cleanliness.
2. Run `npm ci` and `npm run validate:local` and record the exit codes. This includes TypeScript, Vitest, ESLint, Prettier, Vite builds, and built extension output checks. Exact commit `7114aecfbed63e70caced0ad6f86cdde452456f6` passed on 2026-10-31: `npm ci` installed 255 packages and reported zero vulnerabilities; `npm run validate:local` passed TypeScript, 41 test files / 232 tests, ESLint, Prettier, both production builds, and packaged-output validation. `npm audit --audit-level=low` also reported zero vulnerabilities, and the four expected production dependencies resolved. The exact candidate was clean after validation.
3. Inject database failures and conflicting IDs; assert preservation of every unaffected store and lack of partial writes. Run competing-restore regression.
4. Load `dist` as an unpacked extension in a **disposable** Chromium browser profile. Use only repository fake fixtures and fake profile records. Confirm manifest permissions and that browser-restricted pages fail closed.
5. Exercise profile import/save/select, job analysis, manual saved searches, form analysis, individual approvals, bulk-safe approvals, rejected/unknown/sensitive fields, partial-fill recovery, and explicit user-marked completion. Do **not** submit a real application.
6. Run export and import between two **isolated** disposable browser profiles. Compare records across all seven IndexedDB stores, including resume text, mappings, suggestions, and session evidence. Test older four-store backups, collisions, oversized files, malformed imports, and interrupted storage.
7. Inspect actual screenshots from the running extension at narrow popup width, regular Options, wide Options, side panel, and in-page assistant. Check overflow, focus states, keyboard access, readable text, and warning visibility. Static authoring screenshots do not substitute for this.
8. Confirm absence of uncontrolled network requests, sensitive logging, bundled remote scripts, automatic submissions, credential leakage, and accidental export to the repository. Confirm bundled third-party license notices are present and reachable from Options.
9. A near-limit synthetic version-two restore passed on exact commit `7114aecfbed63e70caced0ad6f86cdde452456f6` in disposable headless CFT: 5,000 profiles and 31 resume documents in a 16,605,649-byte JSON file (98.98% of 16 MiB). Preview, restore, persistence, pre-existing-record preservation, and rejection of 5,001 profiles and files above 16 MiB without changing any of the seven stores all passed. Measurements are recorded below.
10. Rerun the full gate after the last product change and record the candidate SHA and proof. The release-candidate source diff received a completed Codex Security review (scan `86cb1b45-5868-4a0c-bf0b-7aa693a82b63`): 31 changed-source/config review items, zero reportable findings. Product source did not change after that scan; later changes were documentation and package metadata. The exact product candidate selected for integration was `7114aecfbed63e70caced0ad6f86cdde452456f6` and passed the local and packaged-browser gates above. Never merge, push a release tag, or claim completeness after a failing or unexecuted gate.

## Recorded packaged-browser evidence

On 2026-10-31, Chrome for Testing 156.0.8078.47 loaded the exact production dist in a new disposable profile. Its manifest had no permanent host permissions; HTTP and HTTPS were declared only as optional host permissions. Before any grant, the exact production build showed the blocked-page state and disabled page-analysis action on the synthetic localhost page. A separate temporary copy of the same dist added only http://127.0.0.1/* as a required test permission; that copy exercised the full localhost workflow. The temporary permission override and all synthetic browser data stayed outside the repository.

The end-to-end run covered resume text and DOCX import, profile save and selection, saved-search creation, manual review, opening and deletion, job analysis, field detection, rejected unknown and sensitive fields, individual and bulk-safe approvals, partial-fill recovery, user-marked completion without a submit event, history, seven-store backup and cross-profile restore, legacy restore, malformed and oversized backup rejection, and injected restore failure/collision recovery. Actual screenshots were checked for popup, in-page assistant, side panel, and Options at narrow and wide desktop sizes; page overflow, unlabeled controls, focus visibility, page errors, and external requests were checked. Targeted Options cleanup was separately exercised for searches, job history, profiles and resumes, including rollback and retry after an injected IndexedDB failure. All used synthetic records; no application was submitted.

The native optional-origin consent prompt itself is **NOT RUN to completion**. A direct request in a fresh headless profile remained pending on Chrome's consent UI, which this background-only run does not accept. No origin permission was granted in that profile. The granted localhost access used by the interaction suite came only from the temporary test copy described above. This preserves the explicit user-consent boundary; the test does not claim that Chrome's native consent dialog was accepted.

### Near-limit backup capacity

Chrome for Testing 156.0.8078.47 loaded the freshly built `7114aecfbed63e70caced0ad6f86cdde452456f6` `dist` in a new headless disposable profile. A synthetic version-two JSON backup of 16,605,649 bytes (98.98% of the 16 MiB limit) containing 5,000 profiles and 31 resume documents validated in 157 ms and restored in 1,500 ms. The seven-store readback showed 5,001 profiles including the pre-existing profile, 31 resumes, and zero records in the other five stores. The Options page had no JavaScript errors and made no external requests.

The 5,001-profile backup and a file above 16 MiB were both rejected before restore; all seven store counts and the pre-existing profile remained unchanged after each rejection. The final-candidate run observed 1.46 GiB minimum available system memory, 1.46 GiB after the run, 0.12 GiB peak Node RSS, and 0.02 GiB peak Options-page JavaScript heap. The actual near-limit preview screenshot was inspected. Fixtures, profile, and screenshot remained under the system temporary directory, outside the repository.

## Candidate-specific hosted validation

A historical green workflow on an older main revision does not validate this candidate. PR #1 checked exact head `7114aecfbed63e70caced0ad6f86cdde452456f6`; its hosted `CI` run completed successfully, including install, build, tests, typecheck, lint, and format ([run 41270867257](https://github.com/bconnell/Rapid-Robot-Job-Assistant/actions/runs/41270867257)). The PR merged to `main` as `ccda96c6e0008f32eff4eba828a5a1ea83a63c35`; the post-merge `CI` run on that exact merge commit also completed successfully ([run 41270932528](https://github.com/bconnell/Rapid-Robot-Job-Assistant/actions/runs/41270932528)). Local validation, packaged-browser evidence, and hosted CI remain separate proof classes. Do not claim these results apply to a different source, manifest, dependency, or test harness revision.

Testing ownership belongs to the developer/agent, not to the user. The user has explicitly deferred manual acceptance until the product is complete. Do not request user testing of an unfinished candidate. If an executable environment remains unavailable, leave the work branch unmerged and report this as a blocker rather than marking success.

## Preservation and publication

Use non-destructive Git; preserve `main` until final proof; commit bounded changes with explanatory messages. Preserve all actual user data; test only with fake records and disposable browser profiles. Treat the seven IndexedDB stores as the canonical set defined by `INDEXED_DB.stores`. Actual browser settings and active profile selection are not transferred by local record backup; the schema includes only fixed local-only markers. Future schema changes must explicitly migrate old exports without silently overwriting records.

### Release decision

**Validated local release candidate:** `7114aecfbed63e70caced0ad6f86cdde452456f6` passed the mandatory local and synthetic packaged-browser gates, and both exact-head PR CI and post-merge `main` CI passed. The native optional-origin consent prompt remains **NOT RUN to completion**; no origin permission was granted through that prompt, and the browser-owned consent was not bypassed. Optional-origin access remains under the user's explicit browser consent. Chrome Web Store publication is separate and still requires its own authorization and credentials.

## Follow-up acceptance for changed candidates

The earlier browser and test evidence does not certify a changed permission or packaging candidate. Rebuild the unmodified extension using the lockfile; inspect the effective sandbox, current browser security fixes and exact executable provenance before launching a disposable profile. Do not disable browser/OS protections. Use the existing representative synthetic classic, modern React-style, custom dropdown, iframe, grouped control, hidden/disabled and sensitive-disclosure fixtures. Verify native permission acceptance and denial separately, revoke the exact site permission, then verify both a new page command and an already-injected assistant cannot fill or read after Chromium no longer authorizes access. Distinguish a still-valid temporary activeTab grant from persistent permission. Check the actual packaged docs allowlist, third-party notices, all prior workflow and backup regressions, current dependency advisories and privacy disclosures. No real job application, real profile or external submission is authorized. A blocked native consent or revocation gate remains blocked.

### December 5 dependency remediation

Run 47553207003 resolved patched cross-spawn 7.1.1, minimatch 11.0.8, ws 8.23.0 and their required nonrecursive-glob-match 1.1.0. All 241 tests and build/type/lint/format gates passed, with no high or critical npm advisories; ten low-severity findings remained. The exact resolver-generated manifest and lockfile Git blob identities were checked against the run diff before committing. The temporary resolver diagnostic is removed. Re-run the complete gate from the committed lockfile; native browser acceptance remains separate.

Vendor advisory GHSA-p4f5-76q4-ffq7 (CVE-2026-140097, published 2026-11-10) separately identified Vite through 7.3.7 as affected when the development server is network-exposed. The candidate pins Vite 7.3.8. Run 47595247215 resolved the registry lock and passed the build, tests, typecheck, lint, format and high-severity npm gate. The generated manifest and lockfile blob hashes matched the recorded Git diff. Validate the committed lock again; do not infer complete vendor-advisory coverage from npm audit alone.

### December 25 document-authority and dependency candidate

Side-panel analysis now binds approvals to browser-reported document identity as well as the URL. A fresh content script analysis receipt is consumed once, never restored from stored history. The worker checks permission and document identity before and after dispatch; the content script rechecks independently. Remaining field writes stop when a synchronous page event changes the URL or reveals a manual verification challenge. The new tests exercise replacement document, replay, lost permission and partial-fill interruption. These are source and simulated-browser API tests, not native Chromium permission evidence. The form analyzer now shares a bounded per-analysis ID/label/visibility snapshot rather than repeating identity scans for every field; final fill-time verification still reads the current DOM. Job metadata scans preserve the existing traversal limits while avoiding repeated selector parsing for the fixed tag and attribute patterns. Three large synthetic fixture tests allow a 60-second test-runner watchdog because JSDOM and this resource-limited runner can exceed the previous default even with bounded work; exact field counts, no-cloning constraints and traversal caps are unchanged, and additional operation-count assertions were added. This is not a relaxed product latency target.

The December 25 locked-dependency scan identified advisories in parse5, semver and minimatch. Development-only jsdom is pinned to 27.0.1 (compatible with parse5 8); the resolver pins parse5 8.1.1, semver 6.3.2/7.8.6, and minimatch 11.0.10. The fresh npm audit reported zero findings at all severities. The independent OSV batch query of 311 distinct exact package/version pairs also returned zero advisory identifiers and no continuation tokens. These are point-in-time registry results, not a claim of universal vulnerability absence.

Actual packaged-browser validation remains open. Chrome for Testing 159.0.8154.112 could not start in the local execution environment with its sandbox intact because the required process-singleton socket was denied. No browser protections were disabled; no fresh grant, revocation or visual acceptance was inferred.

### December 31 development dependency remediation

A fresh locked-dependency audit of the December 25 candidate identified new advisories in the development-only dependency chain. The resolver pins minimatch 11.0.25, ws 8.23.4, and js-yaml 4.3.3; the locked minimatch dependency chain resolves @isaacs/nonrecursive-glob-match 1.1.14 and brace-expansion 5.1.6. The fresh npm audit of those exact locked versions reported zero findings at all severities. This is a point-in-time registry result, not a guarantee of no unknown defects. No production dependency, extension permission, or application automation behavior changes.

The exact December 25 source was rebuilt with its original lockfile. Debian Chromium 156.0.8078.159 also failed before the extension could start: the execution environment denied its required process-singleton socket. No browser protections were disabled, no origin permission was granted, and the native consent, revocation, and screenshot gates remain unverified. The dependency repair must pass exact candidate validation independently.
