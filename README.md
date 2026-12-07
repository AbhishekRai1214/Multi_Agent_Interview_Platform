# Interview Desk

A software development project for AI-assisted interview preparation. It has three practice tracks (technical, behavioral and coding), a résumé scorer and printable builder, interview reports and four-week learning roadmaps. Coding answers are reviewed as text. The browser can read questions aloud and supports dictation where its speech recognition API is available.

## Run locally

Install Node.js 24, then run:

```sh
npm ci
npm run dev
```

Open http://localhost:3000 and select **Continue as guest** or create a local account. Demo mode uses deterministic questions and feedback rules. Data is held in memory until MongoDB is configured.

## Run with persistent storage

With Docker and Compose installed, run:

```sh
docker compose up --build
```

Open http://localhost:3000. MongoDB holds accounts and interview records. Redis stores expiring sessions. The Express application serves the React site and calls a separate LangGraph agent service. Each newly started interview uses 50 of the user's 150 practice credits. Only successful interview creation consumes credits.

## Optional integrations

Copy `.env.example` to `.env` and uncomment the settings you need.

- Set `OPENAI_API_KEY` for generated questions, résumé reviews, feedback and roadmaps. You can also set `AI_MODEL` and a compatible chat-completions endpoint in `AI_BASE_URL`. In AI mode, the provider receives the role, submitted answer text or résumé text needed for the request. Keep mock input free of unnecessary personal information.
- For Google sign-in, enable Google in Firebase Authentication, add the app host as an authorized domain, and set the Firebase web API key, project ID and auth domain. The backend verifies Firebase identity tokens before creating an application session. Google and email/password sign-ins are separate accounts.
- When deploying behind HTTPS, set `COOKIE_SECURE=true`, change `AGENT_SECRET`, and set `ALLOW_GUEST=false` if guest sessions are unnecessary. Keep MongoDB, Redis and the agent service on a private network.

## Demo walkthrough

1. Continue as guest and open **Mock interview**.
2. Choose a role, track and difficulty, then answer all four questions.
3. Review the score, per-question feedback and roadmap. Reopen the report through **Interview history**.
4. Open **Résumé review** and upload a text-based PDF or paste a résumé.
5. Open **Résumé builder**, fill in your details, then choose **Print or save PDF**.
6. Open **Learning roadmap** to generate a plan without starting an interview.
