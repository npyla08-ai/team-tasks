# ClassTrack — Complete System, Database & Operational Reference

> **Scope**: Complete documentation of ClassTrack's **application architecture**, **database architecture & schema (8 tables)**, **tech stack & packages**, **data flows**, **all 9 control flows**, **API endpoints**, **frontend routes**, **environment variables**, and **every command** used for local development, testing, diagnostics, Git, and Vercel + Supabase deployment.

---

## 1. Environments & URLs

| Environment | Frontend | Backend API | Database | Scheduler |
| :--- | :--- | :--- | :--- | :--- |
| **Production (All-on-Vercel + Supabase)** | `https://team-tasks-hmdr.vercel.app` | `https://team-tasks-xi.vercel.app` (`syd1` serverless) | Supabase PostgreSQL (`ap-southeast-2` PgBouncer pooler `:6543`) | Vercel Cron (`GET /api/cron/eod-sweep` at `0 16 * * *`) |
| **Local Dev (`DEV_MODE=true`)** | `http://localhost:3005` | `http://127.0.0.1:8005` (`uvicorn`) | SQLite (`backend/class_tracker.db`) | `APScheduler` (`AsyncIOScheduler` every 15 mins) |

- **GitHub Repository**: `git@github.com:npyla08-ai/team-tasks.git` (`main` branch)

---

## 2. Complete Tech Stack & Dependencies

### Backend (`backend/pyproject.toml` & `backend/requirements.txt`)
- **Python**: `>=3.12` (local runtime `3.13.7`, package manager `uv`)
- **Web Framework**: `fastapi>=0.115.0`
- **ASGI Server**: `uvicorn>=0.32.0` *(kept without `[standard]`/`uvloop` so Vercel serverless avoids the `uvloop` `OSError: [Errno 16] Device or resource busy` socket conflict)*
- **ORM**: `sqlalchemy[asyncio]>=2.0.36`
- **PostgreSQL Async Driver**: `psycopg[binary]>=3.2.0` *(Psycopg 3 async with `prepare_threshold=None` and `sslmode=require` for Supabase PgBouncer transaction pooler)*
- **SQLite Async Driver (Local Dev & Tests)**: `aiosqlite>=0.20.0`
- **Configuration**: `pydantic-settings>=2.6.0` (loads `.env` + environment variables)
- **Background Scheduler (Local)**: `apscheduler>=3.10.4`
- **HTTP Client / Tests**: `httpx>=0.27.2`, `pytest>=8.3.0`, `pytest-asyncio>=0.24.0`

### Frontend (`frontend/package.json`)
- **Framework**: `next` (`^15.1.6` / installed `15.5.29`, App Router)
- **UI Runtime**: `react` (`^19.0.0`), `react-dom` (`^19.0.0`)
- **Language**: `typescript` (`^5.7.2`, strict mode)
- **Styling**: `tailwindcss` (`^4.0.0`), `@tailwindcss/postcss` (`^4.0.0`), `postcss` (`^8.4.49`)
- **Icons**: `lucide-react` (`^0.468.0`)
- **Linting**: `eslint` (`^9.17.0`), `eslint-config-next` (`^15.1.6`)

### Database & Hosting
- **Database**: Supabase PostgreSQL (`pgcrypto` extension for `gen_random_uuid()`)
- **Hosting**: Two Vercel projects from the same GitHub monorepo:
  - Frontend Project (`team-tasks-hmdr`, Root Directory: `frontend`)
  - Backend Project (`team-tasks-xi`, Root Directory: `backend`, Function Region: `syd1`)

---

## 3. Application Architecture (Layered Design)

```mermaid
flowchart TB
    subgraph Client["1. Client Layer (Next.js 15 App Router — Port 3005 / team-tasks-hmdr.vercel.app)"]
        UI["Pages & Components<br/>(AppShell, TeacherMatrix, TopicBuilder,<br/>StudentTopicWorkspace, StudentRecordView, Doubts, ClassProgress)"]
        Cache["Browser Storage<br/>localStorage: session token<br/>sessionStorage: cached Profile (0ms nav) & 15s Notification cache"]
        ClientAPI["apiClient.ts<br/>Typed fetch + Bearer header + trailing-slash trim + error surfacing"]
        UI --> Cache
        UI --> ClientAPI
    end

    subgraph Edge["2. Edge & Middleware Layer (FastAPI — Port 8005 / team-tasks-xi.vercel.app)"]
        CORS["CORSMiddleware (Outer)<br/>Origin list + regex https://team-tasks*.vercel.app"]
        ErrCatch["CatchUnhandledMiddleware (Inner)<br/>Converts unhandled exceptions to JSON 500 inside CORS"]
        CORS --> ErrCatch
    end

    subgraph API["3. API & Auth Guard Layer (FastAPI Routers & Dependencies)"]
        AuthDep["core/auth.py<br/>get_current_user (1 JOIN: user_sessions + profiles)<br/>require_teacher / require_student"]
        Routers["6 Routers + Health/Cron<br/>auth | topics | progress | teacher | doubts | notifications | main"]
        ErrCatch --> AuthDep --> Routers
    end

    subgraph Services["4. Domain Services Layer"]
        Grading["grading.py<br/>grade_quiz() & compute_mastery_tier()"]
        Records["records.py<br/>build_student_dashboard() & build_class_progress()"]
        EOD["eod_tracker.py<br/>run_eod_sweep() & 24h pending checks"]
        Seed["seed.py<br/>seed_demo_data() (DEV_MODE only)"]
        Routers --> Grading & Records & EOD
    end

    subgraph Data["5. Data Persistence & Scheduler Layer"]
        DBEngine["core/database.py<br/>Psycopg 3 Pool (size=2, max_overflow=2, recycle=300, pre_ping)<br/>OR SQLite (aiosqlite)"]
        Postgres[("Supabase PostgreSQL<br/>(8 Tables, 7 Indexes)")]
        Cron["Vercel Cron (Daily 0 16 * * *)<br/>or APScheduler (15 min local)"]
        Services --> DBEngine --> Postgres
        Cron -->|"GET /api/cron/eod-sweep"| EOD
    end
```

### Key Architectural Decisions
1. **Why `CatchUnhandledMiddleware` is registered *before* `CORSMiddleware`**: In Starlette/FastAPI, the last-added middleware is the outermost layer. Registering `CatchUnhandledMiddleware` first ensures `CORSMiddleware` wraps it—so even a `500` database or runtime error returns JSON **with** `Access-Control-Allow-Origin` headers instead of failing in the browser as an opaque `Failed to fetch`.
2. **Why `Psycopg 3` replaced `asyncpg` & `uvicorn[standard]`**: `uvicorn[standard]` bundled `uvloop`, and `asyncpg` calling `uvloop.Loop.create_connection` raised `OSError: [Errno 16] Device or resource busy` inside Vercel's Python serverless sandbox. Switching to `psycopg[binary]` (`prepare_threshold=None`, `sslmode=require`) and `uvicorn` resolved it cleanly.
3. **Password Special-Character Auto-Encoding (`_encode_userinfo_in_db_url`)**: `Settings.normalized_database_url` splits the DB URI authority on the *last* `@` and percent-encodes special characters (`@`, `#`, `:`, etc.) in DB passwords automatically, while stripping `pgbouncer` / `sslmode` query params handled via `connect_args`.
4. **Dual-Database Compatibility**: ORM models in [db_models.py](file:///Users/nikhilbadhireddy/documents/AIKProjects/Class/backend/app/models/db_models.py) use `PortableJSON = JSON().with_variant(JSONB(), "postgresql")`, `Uuid(as_uuid=False)`, and `ensure_utc()` so the exact same code runs on local SQLite and Supabase PostgreSQL.

---

## 4. Database Architecture & Schema (8 Tables)

### Entity-Relationship Diagram

```mermaid
erDiagram
    PROFILES ||--o{ USER_SESSIONS : "owns"
    PROFILES ||--o{ TOPICS : "creates (teacher)"
    PROFILES ||--o{ STUDENT_TOPIC_PROGRESS : "tracks (student)"
    PROFILES ||--o{ QUIZ_SUBMISSIONS : "submits (student)"
    PROFILES ||--o{ NOTIFICATIONS : "receives"
    PROFILES ||--o{ CLASS_DOUBTS : "asks (student) / answers (teacher)"
    TOPICS ||--o{ QUIZ_QUESTIONS : "contains"
    TOPICS ||--o{ STUDENT_TOPIC_PROGRESS : "measured on"
    TOPICS ||--o{ QUIZ_SUBMISSIONS : "graded for"
    TOPICS ||--o{ NOTIFICATIONS : "references"
    TOPICS ||--o{ CLASS_DOUBTS : "tagged on"

    PROFILES {
        uuid id PK
        text full_name
        text email UK
        text password
        text role "teacher | student"
        text roll_number
        timestamptz created_at
    }
    USER_SESSIONS {
        text token PK
        uuid user_id FK
        timestamptz created_at
        timestamptz expires_at
    }
    TOPICS {
        uuid id PK
        text title
        text description
        date topic_date
        timestamptz eod_deadline "nullable"
        timestamptz published_at "nullable"
        jsonb work_items
        boolean is_published
        uuid created_by FK
        timestamptz created_at
    }
    QUIZ_QUESTIONS {
        uuid id PK
        uuid topic_id FK
        text prompt
        text question_type "mcq | short_text"
        jsonb options
        text correct_answer
        text explanation
        integer points
        integer order_index
    }
    STUDENT_TOPIC_PROGRESS {
        uuid id PK
        uuid student_id FK
        uuid topic_id FK
        jsonb completed_work_item_ids
        text status "not_started | in_progress | completed | completed_late | missed"
        text confidence "got_it | need_review | stuck"
        text doubt_note
        integer quiz_score
        integer quiz_max_score
        timestamptz submitted_at
        boolean teacher_reviewed
        text teacher_remark
        timestamptz updated_at
    }
    QUIZ_SUBMISSIONS {
        uuid id PK
        uuid student_id FK
        uuid topic_id FK
        jsonb answers
        jsonb graded_details
        timestamptz submitted_at
    }
    NOTIFICATIONS {
        uuid id PK
        uuid recipient_id FK
        text type "7 alert types"
        text title
        text body
        text link_path
        uuid related_topic_id FK
        boolean is_read
        timestamptz created_at
    }
    CLASS_DOUBTS {
        uuid id PK
        uuid student_id FK
        uuid topic_id FK
        text title
        text question
        boolean is_resolved
        text teacher_explanation
        uuid answered_by FK
        timestamptz answered_at
        timestamptz created_at
    }
```

### Migrations & Indexes
- **Migration files**:
  - [001_init.sql](file:///Users/nikhilbadhireddy/documents/AIKProjects/Class/supabase/migrations/001_init.sql): Full fresh-install DDL (all 8 tables, `pgcrypto`, constraints, indexes).
  - [002_auth_and_optional_eod.sql](file:///Users/nikhilbadhireddy/documents/AIKProjects/Class/supabase/migrations/002_auth_and_optional_eod.sql): Upgrades earlier DBs to `user_sessions`, `profiles.password`, nullable `topics.eod_deadline`, and `topics.published_at`.
  - [003_class_doubts.sql](file:///Users/nikhilbadhireddy/documents/AIKProjects/Class/supabase/migrations/003_class_doubts.sql): Adds `class_doubts` and updates `notifications_type_check` with `new_doubt` and `doubt_answered`.
  - **Automatic Safety Net**: On cold start in Postgres (`init_db()` → `ensure_postgres_doubts_schema()` in [database.py](file:///Users/nikhilbadhireddy/documents/AIKProjects/Class/backend/app/core/database.py#L43-L84)), the backend idempotently ensures `class_doubts` and `notifications_type_check` exist.
- **Database Indexes**:
  1. `idx_topics_date` on `topics(topic_date DESC)`
  2. `idx_questions_topic` on `quiz_questions(topic_id, order_index)`
  3. `idx_progress_student` on `student_topic_progress(student_id)`
  4. `idx_progress_topic` on `student_topic_progress(topic_id)`
  5. `idx_notifications_recipient` on `notifications(recipient_id, is_read, created_at DESC)`
  6. `idx_sessions_user` on `user_sessions(user_id)`
  7. `idx_doubts_created` on `class_doubts(created_at DESC)`

---

## 5. Data Flows & Privacy Rules

1. **Client → Backend Auth**: Every protected fetch from [apiClient.ts](file:///Users/nikhilbadhireddy/documents/AIKProjects/Class/frontend/src/lib/apiClient.ts) attaches `Authorization: Bearer <token>` stored in `localStorage`. On `401`/`403`, `useAuth()` clears storage and redirects to `/login`.
2. **Cached Instant Navigation**: `Profile` is cached in `sessionStorage` (`class_tracker_profile_cache`) on login/fetch so page switches render immediately without blocking on `GET /api/me` (while still validating `/api/me` in the background). Notifications are cached for 15s across route transitions (`class_tracker_notifs_cache`).
3. **Quiz Answer-Key Protection**: `GET /api/topics/{id}` returns `QuizQuestionTeacherOut` (with `correct_answer` & `explanation`) to teachers, but returns `QuizQuestionStudentOut` (stripping `correct_answer` & `explanation`) to students. Explanations and correct answers are only revealed inside `graded_details` after submission.
4. **Peer Leaderboard Privacy**: `GET /api/class-progress` exposes only `full_name`, `roll_number`, completion count/rate, streak, average quiz %, and per-topic completion/score status—never `email`, `password`, `doubt_note`, or `teacher_remark`.
5. **Teacher-Only Password Visibility**: `profiles.password` is exposed solely via `StudentAccountOut` on teacher-guarded endpoints (`/api/teacher/students*`).

---

## 6. All 9 Control Flows

1. **Startup & Lifespan (`main.py`)**: `lifespan()` calls `init_db()` (creates SQLite tables or ensures Postgres `class_doubts` schema). In `DEV_MODE=true`, `seed_demo_data()` seeds 1 teacher (`teacher@class.local` / `teacher123`), 6 students (`pass101`–`pass106`), 2 topics, and 2 doubts when empty. Locally (`should_run_scheduler=True`), starts `AsyncIOScheduler` every 15 minutes; on Vercel (`VERCEL=1`), skips the in-process scheduler.
2. **Authentication & Teacher-Managed Accounts (`auth.py`, `teacher.py`)**:
   - Teacher registers once via `POST /api/auth/teacher-register` with `TEACHER_INVITE_CODE`.
   - Teacher creates students (`POST /api/teacher/students` with Name + Password + optional Roll #/Email), views saved passwords (`GET /api/teacher/students`), edits Name/Email/Roll # (`PATCH /api/teacher/students/{id}`), resets passwords (`PATCH /api/teacher/students/{id}/password`), or deletes students.
   - Login (`POST /api/auth/login`) matches `role`, `password`, and `identifier` (`email`, `full_name`, or `roll_number`), creates a 14-day `user_sessions` token, and returns `AuthResponse`.
3. **Daily Task & Quiz Authoring / Editing (`topics.py`, `TopicBuilder.tsx`)**: Teacher creates (`POST /api/topics`) or edits (`PATCH /api/topics/{id}`) title, brief, date, optional `eod_deadline`, work checklist items, and MCQ/short-text questions. Publishing sets `published_at = utcnow()` and broadcasts `topic_published` notifications to all students.
4. **Student Checklist, Exit Quiz & Auto-Grading (`progress.py`, `grading.py`)**:
   - Checking work items (`PUT /api/topics/{id}/work-items`) updates `completed_work_item_ids` and transitions `not_started` → `in_progress`.
   - Submitting quiz (`POST /api/topics/{id}/submit-quiz`) verifies all checklist items are done (`400` otherwise), grades deterministically via `grade_quiz()`, classifies mastery (`green` ≥80%, `yellow` 50–79%, `red` <50%), sets status to `completed` (or `completed_late` only if an optional `eod_deadline` was set and passed), and triggers `student_stuck` notifications to teachers if `confidence == "stuck"`.
5. **24-Hour Pending & Optional EOD Sweep (`eod_tracker.py`)**:
   - Executed by `GET /api/cron/eod-sweep` (Vercel Cron), `AsyncIOScheduler` (local), or `POST /api/teacher/run-eod-sweep` (manual button).
   - **Flexible topics (`eod_deadline = None`)**: Once `now >= published_at + 24h`, unsubmitted students show as `Pending (>24h)` (`is_overdue_24h = True`) in the Teacher Matrix and receive an idempotent `eod_reminder` (never marked `missed`).
   - **Cutoff topics (`eod_deadline != None`)**: Sends reminders inside the 2h window before cutoff, and marks unsubmitted students as `missed` with `eod_missed` alerts after cutoff.
6. **Teacher Matrix, Individual Records & Quiz Reset (`teacher.py`)**: Teacher views all students × topics (`GET /api/teacher/matrix`), drills into `/teacher/students/{id}` (`GET /api/teacher/students/{id}`), adds feedback remarks (`PATCH /api/teacher/progress/{id}/remark` → sends `teacher_feedback` alert), or inspects per-question misses (`GET /api/teacher/topics/{id}/submissions`) and clicks **Reset Quiz & Ask Retry** (`POST /api/teacher/topics/{tid}/students/{sid}/reset-quiz` → deletes `quiz_submissions`, resets score/timestamp, notifies student).
7. **Class Doubts & Q&A Board (`doubts.py`, `/doubts`)**: Student posts a doubt (`POST /api/doubts` → tagged with student name & roll #, sends `new_doubt` notification to teachers). All students & teachers view all doubts (`GET /api/doubts`). Teacher answers (`PATCH /api/doubts/{id}/explain` → sends `doubt_answered` notification to the student).
8. **Class Progress & Peer Leaderboard (`records.py`, `/class-progress`)**: `GET /api/class-progress` ranks students by `(-completion_rate, -current_streak, -average_quiz_pct, full_name)` and computes `my_rank`, `class_avg_completion`, `class_avg_quiz_pct`, and `top_streak`.
9. **In-App Notifications (`notifications.py`, `AppShell.tsx`)**: Fetches unread count + latest 50 alerts (`GET /api/notifications`), marks individual alerts read (`PATCH /api/notifications/{id}/read`), or clears all (`POST /api/notifications/read-all`).

---

## 7. Complete API Endpoint & Frontend Route Reference

### Backend Endpoints (34 Routes)
- **System & Cron (`main.py`)**: `GET /`, `GET /api/health`, `GET /api/cron/eod-sweep`
- **Auth (`auth.py`)**: `GET /api/me`, `POST /api/auth/login`, `POST /api/auth/teacher-register`, `POST /api/auth/logout`, `GET /api/auth/demo-accounts`
- **Topics (`topics.py`)**: `GET /api/topics`, `POST /api/topics`, `GET /api/topics/{topic_id}`, `PATCH /api/topics/{topic_id}`, `DELETE /api/topics/{topic_id}`, `POST /api/topics/{topic_id}/questions`, `DELETE /api/topics/{topic_id}/questions/{question_id}`, `POST /api/topics/{topic_id}/publish`
- **Student & Class Progress (`progress.py`)**: `PUT /api/topics/{topic_id}/work-items`, `POST /api/topics/{topic_id}/submit-quiz`, `GET /api/student/dashboard`, `GET /api/class-progress`
- **Teacher (`teacher.py`)**: `GET /api/teacher/students`, `POST /api/teacher/students`, `PATCH /api/teacher/students/{student_id}`, `PATCH /api/teacher/students/{student_id}/password`, `DELETE /api/teacher/students/{student_id}`, `GET /api/teacher/matrix`, `GET /api/teacher/topics/{topic_id}/submissions`, `POST /api/teacher/topics/{topic_id}/students/{student_id}/reset-quiz`, `GET /api/teacher/students/{student_id}`, `PATCH /api/teacher/progress/{progress_id}/remark`, `POST /api/teacher/run-eod-sweep`
- **Doubts (`doubts.py`)**: `GET /api/doubts`, `POST /api/doubts`, `PATCH /api/doubts/{doubt_id}/explain`, `DELETE /api/doubts/{doubt_id}`
- **Notifications (`notifications.py`)**: `GET /api/notifications`, `PATCH /api/notifications/{notification_id}/read`, `POST /api/notifications/read-all`

### Frontend App Router Pages
- `/` (`page.tsx` → redirects to `/dashboard`)
- `/login` (`login/page.tsx`)
- `/dashboard` (`dashboard/page.tsx`)
- `/topics/[id]` (`topics/[id]/page.tsx`)
- `/class-progress` (`class-progress/page.tsx`)
- `/doubts` (`doubts/page.tsx`)
- `/progress` (`progress/page.tsx`)
- `/teacher/students` (`teacher/students/page.tsx`)
- `/teacher/students/[id]` (`teacher/students/[id]/page.tsx`)
- `/teacher/topics/new` (`teacher/topics/new/page.tsx`)
- `/teacher/topics/[id]/edit` (`teacher/topics/[id]/edit/page.tsx`)

---

## 8. Environment Variables

### Backend (`backend/.env` locally or Vercel Env Vars)
| Variable | Local Value | Production (Vercel) Value |
| :--- | :--- | :--- |
| `DEV_MODE` | `true` | `false` |
| `DATABASE_URL` | `sqlite+aiosqlite:///./class_tracker.db` | `postgresql://postgres.<REF>:<PASS>@aws-0-<REGION>.pooler.supabase.com:6543/postgres` |
| `TEACHER_INVITE_CODE` | `TEACH-2026` | `<your-private-teacher-code>` |
| `CRON_SECRET` | *(optional)* | `<random-32-char-secret>` |
| `CORS_ORIGINS` | `http://localhost:3005,http://127.0.0.1:3005` | `https://team-tasks-hmdr.vercel.app` |
| `EOD_SWEEP_INTERVAL_MINUTES` | `15` | `15` *(unused when `VERCEL=1`)* |
| `EOD_REMINDER_HOURS_BEFORE` | `2` | `2` |

### Frontend (`frontend/.env.local` locally or Vercel Env Vars)
| Variable | Local Value | Production (Vercel) Value |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:8005` | `https://team-tasks-xi.vercel.app` |
| `NEXT_PUBLIC_DEV_MODE` | `true` | `false` |

---

## 9. Complete Command Cheat Sheet

### Backend Setup, Run & Tests
```bash
# Install/sync Python dependencies using Python 3.13
cd backend && uv sync --python /Library/Frameworks/Python.framework/Versions/3.13/bin/python3

# Run automated pytest suite (6 integration tests)
cd backend && uv run pytest -v

# Start local FastAPI backend (port 8005)
cd backend && uv run uvicorn app.main:app --host 127.0.0.1 --port 8005
# Or with auto-reload while editing Python files:
cd backend && uv run uvicorn app.main:app --reload --port 8005
```

### Frontend Setup, Build & Run
```bash
# Install Node dependencies
cd frontend && npm install

# TypeScript typecheck + production Next.js build
cd frontend && npx tsc --noEmit && npm run build

# Lint check
cd frontend && npm run lint

# Start local Next.js dev server (port 3005)
cd frontend && npm run dev

# Start production Next.js server locally (port 3005)
cd frontend && npm run start
```

### Live Diagnostics, Ports & Curl Checks
```bash
# Check if local ports 8005 or 3005 are already in use on macOS
lsof -i :8005 -i :3005 -P -n | grep LISTEN

# Check live production health & database connectivity
curl -s -i https://team-tasks-xi.vercel.app/api/health

# Measure live Vercel backend latency
curl -s -o /dev/null -w "total=%{time_total}s ttfb=%{time_starttransfer}s\n" https://team-tasks-xi.vercel.app/api/health

# Check CORS preflight from frontend origin
curl -s -i -X OPTIONS \
  -H "Origin: https://team-tasks-hmdr.vercel.app" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type" \
  https://team-tasks-xi.vercel.app/api/auth/login

# Check local endpoints
curl -s http://127.0.0.1:8005/api/health
curl -s -I http://127.0.0.1:3005/login
```

### Git & GitHub Commands
```bash
# Initialize repo (already done) & check status
git status -s

# Stage, commit, and push to GitHub (triggers Vercel auto-deploy on both projects)
git add -A
git commit -m "Describe your change"
git push origin main
```

### Open Visual HTML Reference
```bash
open ARCHITECTURE.html
```
