# Deploying ClassTrack (All-on-Vercel + Supabase PostgreSQL)

## Step 1: Set Up Supabase PostgreSQL
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase dashboard and run [supabase/migrations/001_init.sql](supabase/migrations/001_init.sql).
   *(If upgrading an older DB, also run `supabase/migrations/002_auth_and_optional_eod.sql`.)*
3. Go to **Project Settings → Database → Connection String** and select the **Pooler** (Transaction mode on port `6543`, or Session mode on port `5432`) so it works over IPv4 in Vercel serverless functions.
   - Example: `postgresql+asyncpg://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres`

---

## Step 2: Deploy Backend API on Vercel
1. Push this repository to GitHub (or deploy with `vercel` CLI from `backend/`).
2. In Vercel, click **Add New Project**, import this repo, and set **Root Directory** to `backend`.
   - Vercel automatically uses `backend/api/index.py`, `backend/vercel.json`, and `backend/requirements.txt`.
   - `backend/vercel.json` also registers a daily Vercel Cron job at `/api/cron/eod-sweep` (`0 16 * * *`).
3. Add these **Environment Variables** in the Backend Vercel Project:
   - `DEV_MODE` = `false`
   - `DATABASE_URL` = `postgresql+asyncpg://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres`
   - `TEACHER_INVITE_CODE` = `<your-private-teacher-secret>`
   - `CRON_SECRET` = `<random-32-char-secret>`
   - `CORS_ORIGINS` = `https://<your-frontend-project>.vercel.app` (update once Step 3 finishes)
4. Deploy and verify `https://<your-backend-project>.vercel.app/api/health` returns `{"status":"ok","dev_mode":false,"serverless":true}`.

---

## Step 3: Deploy Frontend Web App on Vercel
1. In Vercel, click **Add New Project**, import the same repo, and set **Root Directory** to `frontend`.
2. Add this **Environment Variable**:
   - `NEXT_PUBLIC_API_URL` = `https://<your-backend-project>.vercel.app`
3. Deploy! Then copy your frontend URL (e.g. `https://classtrack-web.vercel.app`), set it in the Backend project's `CORS_ORIGINS`, and redeploy the Backend project once.

---

## Step 4: First-Time Teacher & Student Setup
1. Open `https://<your-frontend-project>.vercel.app/login`.
2. Click **Teacher Login → "New teacher? Register with invite code"** using your `TEACHER_INVITE_CODE`.
3. Open **Manage Students & Passwords** to create accounts and passwords for your ~30 students.
