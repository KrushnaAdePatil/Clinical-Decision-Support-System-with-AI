# PulmoSight CDSS — System Architecture

Polyglot microservice topology for the AI-Powered Clinical Decision Support
System for Chest Disease Assessment.

## Topology

```
                        ┌────────────────────────────────────────────┐
                        │              Clinician Browser             │
                        └───────────────────┬────────────────────────┘
                                            │ HTTPS
                        ┌───────────────────▼────────────────────────┐
                        │        Next.js 16 · BFF + Viewer           │
                        │  (assessment console, XAI studio, chat UI) │
                        └───┬───────────────┬───────────────┬────────┘
              SPRING_API_URL│               │PYTHON_CHATBOT_URL
                            │               │               │ (embedded
                ┌───────────▼──────┐  ┌─────▼────────┐      │  fallback)
                │ Java 21          │  │ Python 3.12  │      ▼
                │ Spring Boot 3    │  │ FastAPI      │  Edge engines
                │ MAIN BACKEND     │  │ Chatbot      │  (TS mirror)
                │ :8080            │  │ :8000        │
                └───────┬──────────┘  └──────────────┘
                        │ JPA / JDBC
                ┌───────▼──────────┐
                │ PostgreSQL 16    │  cases · assessments · knowledge_cases
                └──────────────────┘
```

## Service inventory

| Service | Tech | Port | Responsibility |
|---|---|---|---|
| `pulmosight-web` | Next.js 16 · TS | 3000 | BFF, viewer, XAI studio, copilot UI, session |
| `cdss-spring` | Java 21 · Spring Boot 3.3 | 8080 | **Main backend** — system of record: assessments, cases, reviews, metrics, knowledge base |
| `chatbot-py` | Python 3.12 · FastAPI | 8000 | Clinical copilot (intent engine + curated retrieval) |
| `postgres` | PostgreSQL 16 | 5432 | Persistent store (jsonb artifacts) |

## Contracts

### Main backend (Spring Boot) — parity with BFF read routes
- `POST /api/assessments` — six-stage pipeline execution + persistence
- `GET  /api/assessments` / `GET /api/cases` / `GET /api/knowledge` — archives
- `POST /api/reviews` — clinician sign-off (`confirmed | adjusted | escalated`)
- `GET  /api/metrics` — live counters + frozen validation benchmark

### Copilot (FastAPI)
- `POST /chat` — `{ message, context }` → `{ reply, intent, sources, escalated, suggestions }`
- `GET  /healthz` — liveness for the BFF circuit breaker

## Resilience & fallbacks (always-on guarantees)

| Dependency fails | Behaviour |
|---|---|
| Spring Boot | `metrics`/`knowledge` read routes degrade to the embedded Drizzle store (`source: "next-bff"` vs `"spring-boot"`) |
| FastAPI | `/api/chat` hot-swaps to the mirrored TypeScript edge engine after a 3 s circuit-breaker timeout; widget badge shows `edge fallback` |
| PostgreSQL | The app falls back to the in-memory demo store; assessment, XAI, archive and review remain usable, but data resets when the process stops |

## Environment variables

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/app_db  # BFF store
SPRING_API_URL=http://localhost:8080   # main backend (production)
PYTHON_CHATBOT_URL=http://localhost:8000  # copilot microservice
```

## Runbooks

```bash
# 1. Main backend (Java)
cd services/cdss-spring && mvn spring-boot:run

# 2. Copilot (Python)
cd services/chatbot-py && pip install -r requirements.txt && uvicorn main:app --port 8000

# 3. Viewer/BFF
npm run dev   # or production: npm run build && npm run start
```

## Data ownership & migration policy

- PostgreSQL schema is owned by the main backend. Sandbox uses
  `ddl-auto: update` / `drizzle-kit push`; production must adopt Flyway
  migrations executed by the Spring pipeline before any BFF deploy.
- Prediction, XAI, fusion, retrieval and recommendation artifacts persist as
  `jsonb` with the model build hash — every assessment is fully replayable.

## Security & compliance notes

- No PHI leaves the deployment boundary; uploads are simulation-mode only in
  the demo build.
- Secrets stay server-side (`process.env`); only `NEXT_PUBLIC_*` vars reach
  the browser, and none are required.
- Audit trail: case inputs, seeds, model version, XAI artifacts and clinician
  signature are retained per assessment, supporting retrospective review and
  model-governance reporting.
