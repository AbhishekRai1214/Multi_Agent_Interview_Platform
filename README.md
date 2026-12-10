# Interview Desk

**Software Engineering practical project · AI-assisted interview preparation**

Interview Desk gives learners a place to practise technical, behavioral and coding interviews, review their résumé, and turn interview feedback into a four-week study plan. The application has a deterministic demo mode that runs locally without cloud credentials.

[Run locally](#quick-start) · [Architecture](#system-architecture) · [Practical demonstration](#practical-demonstration) · [Test report](docs/TESTING.md)

## Problem and scope

Learners preparing alone may have difficulty finding structured practice and knowing what to improve after an interview. Interview Desk supports the cycle of practising, reviewing feedback and planning the next round of preparation.

| Requirement | Implemented behavior |
| --- | --- |
| FR-01 · Account access | Register, sign in, sign out, or use a guest session. Firebase Google sign-in is available when configured. |
| FR-02 · Mock interview | Choose a role, track and difficulty. Answer four questions. Each new interview uses 50 of the account's 150 practice credits. |
| FR-03 · Draft and history | Save unfinished answers and resume from history. Reopen completed interviews. |
| FR-04 · Reports and learning plans | Read an overall score, individual feedback and a four-week plan. Generate a standalone roadmap for a role and optional focus area. |
| FR-05 · Résumé tools | Review pasted text or text extracted from a PDF, or build a résumé that can be printed and saved as a PDF. |
| NFR-01 · Data isolation | Protected APIs use session cookies. Interview records are available only to their owners. |
| NFR-02 · Usability and reproducibility | The interface supports desktop and mobile layouts. Demo mode runs independently of an AI provider. |

## Quick start

**Prerequisites** · [Node.js 24 and npm](https://nodejs.org/en/download), plus Git if cloning.

```sh
git clone https://github.com/AbhishekRai1214/Multi_Agent_Interview_Platform.git
cd Multi_Agent_Interview_Platform
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and select **Continue as guest**. The development command starts Vite on port 3000 and the API on port 3001. Demo data is held in memory by default and resets when the API stops. Press **Ctrl+C** to stop both processes.

If npm reports **Missing script: dev**, open a terminal in the directory containing this README and `package.json`. Run `npm run` to list the available scripts.

For a local production build, stop the development processes, then run:

```sh
npm run build
npm start
```

## System architecture

```mermaid
flowchart LR
    U["Learner"] --> UI["React client"]
    UI -->|"HTTP / JSON and PDF uploads"| API["Express API"]
    API --> AUTH["Accounts and session validation"]
    API --> INT["Interview and résumé endpoints"]
    AUTH --> STORE["Storage adapter"]
    INT --> STORE
    STORE --> M["MongoDB · accounts and interviews"]
    STORE --> R["Redis · expiring sessions"]
    STORE --> MEMORY["In-memory store · local demo"]
    INT --> AG["LangGraph agent workflows"]
    AG --> DEMO["Deterministic demo handlers"]
    AG --> AI["Configured AI provider"]
    AUTH -.-> FB["Firebase token verification"]
```

The API runs the workflows in-process by default. Docker Compose configures a separate agent service behind the API and uses MongoDB and Redis. A configured AI provider enables generated output in either deployment mode.

| Technology | Role and reason for choosing it |
| --- | --- |
| React and Vite | React keeps form and interview state in reusable UI components. Vite provides the development server and production build. |
| Node.js and Express | Express exposes JSON and PDF endpoints on Node.js, keeping client and server code in JavaScript. |
| LangGraph | Encapsulates question generation, résumé evaluation, feedback and roadmap generation as individually callable workflows. |
| MongoDB and Redis | MongoDB stores accounts and interview documents. Redis stores session tokens with expiry when configured. |
| Firebase, optional | Provides Google sign-in. The API validates the Firebase identity token before creating its own session. |
| Docker Compose | Runs the app, agent service, MongoDB and Redis using a repeatable service configuration. |

### Interview lifecycle

```mermaid
sequenceDiagram
    actor Learner
    participant UI as React client
    participant API as Express API
    participant Agent as LangGraph workflows
    participant Data as Interview store

    Learner->>UI: Select role, track and difficulty
    UI->>API: Start interview
    API->>Agent: Generate four questions
    Agent-->>API: Questions
    API->>Data: Save interview and reserve a credit slot
    API-->>UI: Interview and questions
    opt Save and resume later
        UI->>API: Save partial answers and question index
        API->>Data: Update in-progress interview
        UI->>API: Reopen interview from history
        API-->>UI: Saved answers and question index
    end
    Learner->>UI: Submit four answers
    UI->>API: Complete interview
    API->>Agent: Evaluate answers and generate roadmap
    Agent-->>API: Score, feedback and plan
    API->>Data: Save completed interview
    API-->>UI: Report and four-week roadmap
```

### Data and project layout

Users own interview records. Sessions associate an opaque cookie token with a user and an expiration time. Each interview contains its role, track, difficulty, questions, draft answers or final report, and credit slot.

| Path | Purpose |
| --- | --- |
| [`src/`](src/) | React client, dashboard, forms and report views |
| [`server/index.js`](server/index.js) | Express API, authentication and request validation |
| [`server/agents.js`](server/agents.js) | LangGraph workflows and optional standalone agent service |
| [`server/store.js`](server/store.js) | In-memory, MongoDB and Redis storage adapters |
| [`compose.yaml`](compose.yaml) | Container deployment configuration |
| [`test/`](test/) | Automated API and browser tests |
| [`docs/TESTING.md`](docs/TESTING.md) | Test cases, traceability, actual results and scope |

## Persistent storage and integrations

To run with MongoDB and Redis, stop the local app, install Docker with Compose, and run `docker compose up --build`. Open [localhost:3000](http://localhost:3000). Use `docker compose down` to stop the stack while retaining its named data volumes.

Copy [`.env.example`](.env.example) to `.env` to configure integrations. Keep credentials out of Git.

| Setting | Purpose |
| --- | --- |
| `OPENAI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` | Optional compatible AI provider. It receives the role and the submitted résumé or answers needed to produce output. Use sample content for demonstrations. |
| `MONGO_URL`, `REDIS_URL` | Direct database and session connections for a non-Compose run. Compose supplies its own service addresses. |
| `FIREBASE_WEB_API_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_AUTH_DOMAIN` | Optional Google sign-in. Enable Google in Firebase and add the application host to Firebase's authorized domains. |
| `COOKIE_SECURE`, `ALLOW_GUEST`, `AGENT_SECRET` | Deployment controls. Use secure cookies with HTTPS, disable guest access when appropriate, and set a private shared secret for the separate agent service. |

Coding answers are reviewed as text. Browser support determines whether speech dictation and question read-aloud are available. Résumé PDF extraction requires a text layer.

## Practical demonstration

1. Start the app and continue as a guest. Point out the initial **150 credits**.
2. Start a **Behavioral** interview for **Frontend Developer**. Enter one answer, save and exit, then reopen it from **Interview history**.
3. Complete all four answers. Show the score, question-by-question feedback and four-week roadmap.
4. Build a sample résumé, preview the printable version and open it in **Résumé review**.
5. Explain the React → Express → LangGraph flow using the architecture diagram. Show the [test results](docs/TESTING.md) and run `npm test` to demonstrate the automated checks.

For a viva, explain why each component was chosen and how the project separates the UI, request handling, workflow execution and storage. Use concurrent interview starts as an example of a boundary case, and interview ownership as an example of a negative authorization test.

## Testing

```sh
npm test
npx playwright install chromium
npm run test:browser
```

The API command runs against an isolated demo server. The browser command also builds the frontend. The latest practical verification passed **16 API checks and 3 Chromium checks**. The [test report](docs/TESTING.md) records the expected and observed outcomes, including integrations outside this run.
