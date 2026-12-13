# IELTS Web

[![Deploy to GitHub Pages](https://github.com/khoazandev/IELTS_WEB/actions/workflows/deploy.yml/badge.svg)](https://github.com/khoazandev/IELTS_WEB/actions/workflows/deploy.yml)
![React 18](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![Vite 6](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express%204-339933?logo=node.js&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6%20%2B%20MySQL-2D3748?logo=prisma&logoColor=white)
![Google Gemini](https://img.shields.io/badge/AI-Google%20Gemini-4285F4?logo=google&logoColor=white)

Full-stack IELTS preparation monorepo covering **Listening, Reading, Writing, and Speaking**—combining a React + Vite SPA deployed to GitHub Pages with a Node.js/Express + Prisma/MySQL REST API for **Google Gemini AI** evaluation and **Cloudflare R2** speaking audio storage.

## Live Demo

- **Frontend SPA (GitHub Pages):** [https://khoazandev.github.io/IELTS_WEB/](https://khoazandev.github.io/IELTS_WEB/)

> **Static Demo Behavior:** The GitHub Pages deployment serves the standalone frontend SPA, which automatically falls back to bundled practice exercises and `localStorage` progress tracking when no backend API is connected. Run the full monorepo locally to enable MySQL persistence, JWT authentication, Gemini AI scoring, and Cloudflare R2 audio uploads.

<!-- TODO: Add UI screenshots from the deployed app (e.g., docs/screenshots/home.png, docs/screenshots/exercise-view.png, docs/screenshots/progress.png) -->

## Core Features

- **Listening Practice:** Timed Listening exercises with multiple-choice, fill-in-the-blank, and True/False/Not Given questions, transcript toggles, and backend section/attempt endpoints backed by bundled sample listening datasets and audio assets.
- **Reading Practice:** Reading passages with collapsible passage view, instant client-side grading, server-side answer verification, and IELTS Listening/Reading raw-score-to-band conversion (`BandCalculatorHelper`).
- **Writing Practice + AI Evaluation:** Task 1 (150+ words) and Task 2 (250+ words) timed editor with live word count and model answers, paired with asynchronous **Google Gemini** evaluation across the 4 IELTS Writing criteria (*Task Achievement/Response, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy*) rounded to `0.5`-band increments.
- **Speaking Practice + Audio AI Pipeline:** Cue cards, timers, follow-up prompts, and sample answers in the SPA, backed by an end-to-end backend pipeline: `Multer` audio upload → **Cloudflare R2** object storage → **Gemini** audio transcription → **Gemini** 4-criterion Speaking band evaluation (*Fluency & Coherence, Lexical Resource, Grammatical Range & Accuracy, Pronunciation*).
- **Progress, Bookmarks & Gamification:** Zustand stores sync completed attempts with `/api/progress` when authenticated (with `localStorage` fallback), alongside `/api/bookmarks` and milestone `/api/badges` endpoints.
- **Admin & Content Ingestion:** Role-gated `/api/admin` routes (`admin` / `instructor`) for managing tests, questions, speaking topics/prompts, badges, users, and AI usage metrics, plus JSON batch importers and a dev-only PDF Reading test parser (`pdf-parse`).

## Architecture

```mermaid
flowchart LR
    subgraph Client["frontend/ (React 18 + Vite 6)"]
        UI["Pages & Exercise Views<br/>(HashRouter + React.lazy)"]
        Store["Zustand Stores<br/>(auth, test, progress, theme)"]
        API["Axios apiClient<br/>(JWT Bearer Interceptor)"]
        Fallback["Bundled Mock Data<br/>+ localStorage Fallback"]
        UI --> Store
        Store --> API
        Store -. "offline / static demo" .-> Fallback
    end

    subgraph Server["backend/ (Node.js + Express 4)"]
        MW["Security & Guard Middlewares<br/>(Helmet, CORS, Rate Limit, JWT, RBAC, Zod)"]
        Routes["REST API (/api/*)<br/>auth, tests, listening, reading,<br/>writing, speaking, progress,<br/>bookmarks, badges, admin"]
        Services["Domain Services<br/>(Writing/Speaking AI Scoring,<br/>Transcription, R2 Upload, PDF Parser)"]
        Prisma["Prisma ORM 6"]
        MW --> Routes --> Services --> Prisma
    end

    DB[("MySQL Database<br/>(26 Prisma Models)")]
    Gemini["Google Gemini API<br/>(Transcription & Rubric Scoring)"]
    R2["Cloudflare R2<br/>(S3-Compatible Audio Storage)"]

    API -- "HTTP / JSON + Multipart" --> MW
    Prisma --> DB
    Services -- "Multi-Key Rotation" --> Gemini
    Services -- "AWS SDK v3 PutObject" --> R2
```

### Monorepo Layout

```text
IELTS_WEB/
├── .github/workflows/deploy.yml   # SHA-pinned GitHub Pages deploy workflow for frontend/
├── package.json                   # npm workspaces root (frontend, backend)
├── frontend/                      # React 18 + Vite 6 + Tailwind CSS + Zustand SPA
│   ├── src/
│   │   ├── components/            # ExerciseView modal, Navbar, Footer, ErrorBoundary
│   │   ├── features/exercise/     # ReadingListeningView, WritingView, SpeakingView
│   │   ├── pages/                 # Home, 4 Skills, Practice, Progress, About, Contact
│   │   ├── services/              # Axios client & domain API wrappers
│   │   ├── store/                 # Zustand stores (auth, test, progress, theme)
│   │   └── utils/                 # Band/time helpers + Vitest unit tests
│   ├── Dockerfile & nginx.conf    # Multi-stage Node → nginx container setup
│   └── vercel.json / netlify.toml # Static hosting SPA rewrite configs
└── backend/                       # Express 4 + Prisma 6 + MySQL REST API
    ├── prisma/schema.prisma       # Users, Tests, Sections, Questions, Attempts, AI records, Badges
    ├── src/
    │   ├── config/                # Fail-fast app/JWT, DB, upload, Gemini key-rotation configs
    │   ├── controllers/           # Auth, 4 Skills, Tests, Progress, Bookmarks, Badges, Admin
    │   ├── middlewares/           # JWT auth, RBAC roles, Zod validation, path-based rate limiting
    │   ├── routes/                # 11 modular Express routers mounted under /api
    │   └── services/              # Gemini scoring/transcription, R2 upload, PDF parser, health
    └── tests/security-regression.test.js
```

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, Vite 6, Tailwind CSS 3, React Router 7 (`HashRouter`), Zustand 4, Axios, Lucide React |
| **Backend** | Node.js, Express 4, Prisma ORM 6, MySQL, Zod 4, JWT (`jsonwebtoken`), `bcryptjs`, Helmet 8, `express-rate-limit` 7, Multer 2 |
| **AI & Media** | Google Generative AI (`@google/generative-ai`), Cloudflare R2 via AWS SDK v3 (`@aws-sdk/client-s3`), `pdf-parse` |
| **Testing & QA** | Node.js built-in test runner (`node:test`), Vitest 5, Testing Library, ESLint, Prettier |
| **Deployment** | GitHub Actions (GitHub Pages), Docker + Nginx, Vercel, Netlify |

## Engineering Highlights & Trade-offs

1. **Strict Ownership Checks & Answer-Key Stripping:** `SpeakingRecordController`, `WritingSubmissionController`, and `TestController` verify that every `TestAttempt`, essay submission, or speaking recording belongs to `req.user.id` (with explicit admin override where needed) *before* uploading to Cloudflare R2 or invoking Gemini—preventing IDOR and AI quota abuse. Public test endpoints also strip `isCorrect` flags from `questionOptions`. *Trade-off:* an extra Prisma ownership read per mutating request in exchange for tenant isolation.
2. **Fail-Fast Secret Loading & Timing-Safe Metrics Auth:** `backend/src/config/jwt.config.js` and `app.config.js` throw at startup if `JWT_ACCESS_SECRET` or `JWT_REFRESH_SECRET` are unset instead of falling back to weak defaults, and `GET /metrics` accepts either an admin JWT or a `METRICS_TOKEN` verified via `crypto.timingSafeEqual`. *Trade-off:* local bootstrapping requires an explicit `.env` file up front, eliminating misconfigured production boots.
3. **Multi-Key Gemini Rotation & Resilient JSON Parsing:** `GeminiKeyManager` rotates across up to 3 configured API keys (`GEMINI_API_KEY`, `_2`, `_3`) when `429` / quota errors occur, while `WritingScoringService` and `SpeakingScoringService` strip markdown fences, repair truncated JSON brackets/braces if strict parsing fails, and clamp overall band scores to `0.0–9.0` in `0.5` steps. *Trade-off:* per-key usage counters live in process memory and reset on restart, keeping single-instance deployment dependency-free (would move to Redis for multi-node scaling).
4. **Path-Aware Rate Limiting & Static-First Frontend Fallback:** `rateLimitMiddleware` applies stricter caps to auth (`5 req / 15 min`, skipping successful logins only) and upload/submit/evaluate endpoints (`10 req / hour`) than general API traffic (`100 req / 15 min`). On the client, `HashRouter` + Zustand fallback (`useTestStore`, `useProgressStore`) let the SPA run cleanly on GitHub Pages with zero backend dependency while upgrading to API persistence when connected.
5. **Supply-Chain Hardened CI/CD & Dev-Only Import Routes:** `.github/workflows/deploy.yml` enforces top-level `permissions: {}` with minimal per-job grants, deterministic `npm ci`, and full 40-character SHA pinning for every GitHub Action. Dangerous `/api/admin/pdf/*` parsing routes are mounted only when `NODE_ENV !== "production"`, and these security invariants are enforced by `backend/tests/security-regression.test.js`.

## Running Locally

### Prerequisites

- **Node.js** 18+ (Node 20 used in CI) & **npm**
- **MySQL** 8 (required for backend API)
- **Google Gemini API key** (required for Writing & Speaking AI evaluation)
- **Cloudflare R2 credentials** (required for Speaking audio uploads)

### 1. Clone & Install

```bash
git clone https://github.com/khoazandev/IELTS_WEB.git
cd IELTS_WEB
npm install
```

### 2. Configure Environment Variables

Create `backend/.env` from [`backend/.env.example`](backend/.env.example) (and optionally `frontend/.env` from [`frontend/.env.example`](frontend/.env.example)):

```bash
cp backend/.env.example backend/.env
```

**Backend (`backend/.env`):**

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | Server port (default: `5000`) |
| `NODE_ENV` | No | `development` or `production` |
| `DATABASE_URL` | **Yes** | MySQL connection string for Prisma |
| `JWT_ACCESS_SECRET` | **Yes** | Secret key for signing JWT access tokens (server fails fast if missing) |
| `JWT_REFRESH_SECRET` | **Yes** | Secret key for signing JWT refresh tokens (server fails fast if missing) |
| `CORS_ORIGIN` | Prod | Comma-separated allowed origins in production (dev allows `localhost:3000`/`5173`) |
| `METRICS_TOKEN` | No | Dedicated token for `GET /metrics` (otherwise requires an admin JWT) |
| `GEMINI_API_KEY` | AI routes | Primary Google Gemini API key (optional `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3` for rotation) |
| `GEMINI_TRANSCRIPTION_MODEL` | No | Gemini model for Speaking transcription |
| `GEMINI_SCORING_MODEL` | No | Gemini model for Writing & Speaking rubric scoring |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL` | Speaking upload | Cloudflare R2 credentials, bucket name, and public asset base URL |
| `UPLOAD_DIR`, `USE_S3`, `S3_*` | No | Local upload directory / optional S3 fallback settings |
| `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` | Seed script | Required only when running `node backend/create-admin.js` (min 8-char password) |

**Frontend (`frontend/.env`):**

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | No | Backend API base URL (defaults to `http://localhost:5000/api` in `apiClient.js`) |

### 3. Initialize Database & Start Dev Servers

```bash
# Generate Prisma Client & push schema to MySQL
npm run prisma:generate --workspace=backend
npm run prisma:push --workspace=backend

# Run both frontend (http://localhost:3000) and backend (http://localhost:5000/api)
npm run dev
```

Or run each workspace independently:

```bash
npm run dev:backend
npm run dev:frontend
```

Optional backend data scripts:

```bash
# Seed an admin user (requires ADMIN_SEED_EMAIL & ADMIN_SEED_PASSWORD in backend/.env)
node backend/create-admin.js

# Import sample IELTS test JSON files
npm run import:json --workspace=backend
npm run import:batch --workspace=backend
```

## Testing & Code Quality

```bash
# Backend security regression suite (Node built-in test runner; runs offline with mocked Prisma)
npm test --workspace=backend

# Frontend unit tests (Vitest + jsdom)
npm test --workspace=frontend
npm run test:coverage --workspace=frontend

# Frontend lint, formatting & production build
npm run lint --workspace=frontend
npm run format:check --workspace=frontend
npm run build --workspace=frontend
```

## License

- Frontend: **MIT** — see [`frontend/LICENSE`](frontend/LICENSE).
- Backend: declared as **ISC** in [`backend/package.json`](backend/package.json).

<!-- TODO: Add a unified root LICENSE file if you want GitHub to detect a repository-wide license automatically -->

---

Built by **Lê Văn Khoa** ([@khoazandev](https://github.com/khoazandev))
