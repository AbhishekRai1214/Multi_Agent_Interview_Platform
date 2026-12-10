# Interview Desk test report

- **Course** · Software Engineering practical
- **Execution date** · 10 December 2026
- **Result** · 19 passed, 0 failed, 0 skipped

## Test approach

The API suite uses Node's built-in test runner and sends HTTP requests to a fresh Express process. The browser suite uses Chromium through Playwright, runs against the built frontend and uses fresh browser contexts. Both use demo mode and in-memory data. The suites cover normal workflows, rejected inputs, account isolation, a file-size boundary, concurrent requests and a mobile viewport.

**Environment** · Debian Linux, Node.js 24.22.3, Chromium 156.0.8078.79. The production frontend build and Docker Compose configuration validation also succeeded.

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
docker compose config --quiet
```

The practical run used an installed Chromium executable. To reproduce that choice, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to your Chromium executable before running the browser suite. Otherwise Playwright uses its own installed browser.

## API test cases

Implementation in [`test/api.test.js`](../test/api.test.js).

| ID | Requirement | Input or action | Expected result | Observed result | Status |
| --- | --- | --- | --- | --- | --- |
| API-01 | NFR-02 | Request demo configuration | Demo mode, guest enabled and persistence disabled | HTTP 200 and expected configuration | Pass |
| API-02 | NFR-01 | Request history without a session | Access denied and response marked non-cacheable | HTTP 401 and `Cache-Control: no-store` | Pass |
| API-03 | FR-01, NFR-01 | Register, sign in again and sign out | Protected cookie, rotated session on sign-in and invalid session after logout | Cookie flags present, old and logged-out sessions rejected | Pass |
| API-04 | FR-01 | Register with invalid email, short password or duplicate email. Sign in with the wrong password. | Invalid details rejected, duplicate blocked and bad password denied | HTTP 400, 400, 409 and 401 for the four inputs | Pass |
| API-05 | FR-01, FR-03 | Continue as a guest and load history | Guest session and empty history | Guest identity and empty list returned | Pass |
| API-06 | FR-02 | Start with blank role, unknown track or unknown difficulty | Requests rejected. First valid start uses slot 1. | Three HTTP 400 responses; valid start used slot 1 | Pass |
| API-07 | FR-02 | Start a Technical, Behavioral and Coding interview | Each starts in progress with four nonempty questions | All three tracks returned four valid questions | Pass |
| API-08 | FR-03, NFR-01 | Read or complete an interview using another user's session | Other user's list excludes the record and direct access is denied | Other user's list empty; both direct requests returned HTTP 404 | Pass |
| API-09 | FR-02 | Send five concurrent start requests for one user | Exactly three starts succeed and each uses a unique credit slot | Three HTTP 201, two HTTP 409, slots 1–3 | Pass |
| API-10 | FR-03 | Save a draft with invalid and valid question indexes | Invalid index rejected. Valid answers and index reload. | HTTP 400 for invalid index; valid draft read back unchanged | Pass |
| API-11 | FR-02, FR-04 | Submit one answer, then submit four with one blank | Both submissions rejected; interview remains in progress | Two HTTP 400 responses and unchanged status | Pass |
| API-12 | FR-03, FR-04 | Complete four answers, repeat completion, then try editing the draft | Score within 0–100, four feedback entries and four roadmap weeks. Repeat returns same report. | Expected report generated and returned on repeat; draft edit returned HTTP 409 | Pass |
| API-13 | FR-05 | Score short text and a valid sample résumé | Short text rejected. Valid sample receives an in-range score and feedback. | HTTP 400 for short input; valid response had score, strengths and improvements | Pass |
| API-14 | FR-05 | Upload a generated text-based PDF | Sample résumé text extracted | HTTP 200 with matching text | Pass |
| API-15 | FR-05 | Upload invalid PDF bytes and a file one byte over 4 MB | Malformed and oversized files rejected | HTTP 422 and HTTP 413 respectively | Pass |
| API-16 | FR-04 | Generate a roadmap with missing role, then with role and improvement focus | Missing role rejected; valid input gives four weeks without using interview credits | HTTP 400 for missing role; four weeks included the focus and history remained empty | Pass |

## Browser test cases

Implementation in [`test/browser.test.js`](../test/browser.test.js).

| ID | Requirement | Input or action | Expected result | Observed result | Status |
| --- | --- | --- | --- | --- | --- |
| UI-01 | FR-02, FR-03, FR-04 | Start a guest interview, save after the first answer, reload, resume and complete it | Draft answer restored, then report and roadmap available from history | Answer restored after reload; report and roadmap shown; report reopened | Pass |
| UI-02 | FR-05 | Build a sample résumé, print it and open it in résumé review | Preview displays name, print layout hides app navigation, PDF generated and review score visible | All four checks observed in Chromium | Pass |
| UI-03 | FR-01, NFR-02 | Navigate five screens at 390 × 844 px, sign out and reload | No page-level horizontal overflow; sign-in remains visible after reload | All five screens fit viewport; logout persisted across reload | Pass |

## Verification limits

| Scenario | Status in this run |
| --- | --- |
| Live AI output and provider error handling | Not run. This run used deterministic demo handlers. A live test needs a configured provider. |
| Firebase Google sign-in | Not run. A test Firebase project and authorized domain are required. |
| MongoDB, Redis and the separate agent process | Not included in this run. Both test suites use isolated in-memory storage and in-process agents. |
| Full Docker Compose startup | Configuration validation passed. Container startup was outside this run. |
| Microphone access, speech dictation and cross-browser checks | Not run. Chromium desktop and a phone-sized viewport were covered. |
