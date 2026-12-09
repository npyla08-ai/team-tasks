# ClassTrack — Class Progress & Daily Understanding Tracker

A laptop-first web application built with **Next.js (TypeScript + Tailwind)**, **FastAPI (Python)**, and **Supabase (Auth + PostgreSQL)** to track student daily work completion, run end-of-day understanding check quizzes, maintain individual student records, and surface in-app reminders and alerts.

## Features
- **Teacher / Coordinator Matrix**: High-density grid across ~30 students and daily topics with mastery tiers (≥80% green, 50–79% yellow, <50% / missed red), "Needs Help" triage panel, and individual student record pages with remark feedback.
- **Daily Topic & Exit Quiz Builder**: Create daily work checklists, EOD cutoffs, auto-graded MCQs, and short-answer prompts with post-submit explanations.
- **Student Workspace & Individual Record**: Interactive daily checklist, exit-ticket quiz, 1-tap confidence check (`Got it` / `Need review` / `Stuck`), instant score + answer explanations, completion streaks, and weak-topic tracking.
- **Automated EOD Tracker & In-App Notifications**: Background scheduler checks approaching and passed EOD deadlines, marks missing topics as `missed`, and sends in-app alerts to students and teachers.

## Quick Start (Local Dev Mode — No External Setup Required)

### 1. Start the FastAPI Backend
```bash
cd backend
uv run uvicorn app.main:app --reload --port 8005
```
In `DEV_MODE=true` (enabled by default in `backend/.env`), the backend initializes a local SQLite database and seeds 1 demo teacher (`teacher@class.local`) and 6 demo students (`aarav@class.local`, `maya@class.local`, etc.) with 2 sample topics.

### 2. Start the Next.js Frontend
```bash
cd frontend
npm run dev
```
Open [http://localhost:3005](http://localhost:3005) in your browser. Use the 1-click Demo Sign-In buttons or join as a new student with class code `CLASS-2026` (teacher code: `TEACH-2026`).

## Switching to Live Supabase
1. Run `supabase/migrations/001_init.sql` in your Supabase SQL Editor.
2. Update `backend/.env`:
   - `DEV_MODE=false`
   - `DATABASE_URL=postgresql+asyncpg://postgres:<PASSWORD>@db.<PROJECT>.supabase.co:5432/postgres`
   - `SUPABASE_URL=https://<PROJECT>.supabase.co`
   - `SUPABASE_ANON_KEY=<ANON_KEY>`
   - `SUPABASE_JWT_SECRET=<JWT_SECRET>`
3. Update `frontend/.env.local`:
   - `NEXT_PUBLIC_DEV_MODE=false`
   - `NEXT_PUBLIC_SUPABASE_URL=https://<PROJECT>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY=<ANON_KEY>`
