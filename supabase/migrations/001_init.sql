-- Supabase / PostgreSQL initial schema for ClassTrack

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 0. Student Batches
CREATE TABLE IF NOT EXISTS public.batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Profiles (teacher-managed student accounts + teacher accounts)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL CHECK (role IN ('teacher', 'student')),
    roll_number TEXT,
    batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
    github_id TEXT UNIQUE,
    github_username TEXT,
    github_email TEXT,
    needs_name_setup BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.student_signup_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    github_id TEXT NOT NULL UNIQUE,
    github_username TEXT NOT NULL,
    github_email TEXT NOT NULL,
    github_name TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.batches ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_batch ON public.profiles(batch_id);

-- 2. Database-backed Auth Sessions (replaces JWT)
CREATE TABLE IF NOT EXISTS public.user_sessions (
    token TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
);

-- 3. Daily Topics & Work Checklists (eod_deadline is optional)
CREATE TABLE IF NOT EXISTS public.topics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    topic_date DATE NOT NULL,
    eod_deadline TIMESTAMPTZ,
    published_at TIMESTAMPTZ,
    work_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Quiz Questions (correct_answer kept server-side via FastAPI)
CREATE TABLE IF NOT EXISTS public.quiz_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    topic_id UUID NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
    prompt TEXT NOT NULL,
    question_type TEXT NOT NULL CHECK (question_type IN ('mcq', 'short_text')),
    options JSONB NOT NULL DEFAULT '[]'::jsonb,
    correct_answer TEXT NOT NULL DEFAULT '',
    explanation TEXT NOT NULL DEFAULT '',
    points INTEGER NOT NULL DEFAULT 1 CHECK (points > 0),
    order_index INTEGER NOT NULL DEFAULT 0
);

-- 5. Individual Student Progress per Topic
CREATE TABLE IF NOT EXISTS public.student_topic_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    topic_id UUID NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
    completed_work_item_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'not_started'
        CHECK (status IN ('not_started', 'in_progress', 'completed', 'completed_late', 'missed')),
    confidence TEXT CHECK (confidence IN ('got_it', 'need_review', 'stuck')),
    doubt_note TEXT NOT NULL DEFAULT '',
    quiz_score INTEGER NOT NULL DEFAULT 0,
    quiz_max_score INTEGER NOT NULL DEFAULT 0,
    submitted_at TIMESTAMPTZ,
    teacher_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
    teacher_remark TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_id, topic_id)
);

-- 6. Detailed Quiz Submissions
CREATE TABLE IF NOT EXISTS public.quiz_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    topic_id UUID NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
    answers JSONB NOT NULL DEFAULT '{}'::jsonb,
    graded_details JSONB NOT NULL DEFAULT '[]'::jsonb,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_id, topic_id)
);

-- 7. In-App Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (
        type IN (
            'topic_published',
            'eod_reminder',
            'eod_missed',
            'student_stuck',
            'teacher_feedback',
            'new_doubt',
            'doubt_answered',
            'signup_request'
        )
    ),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    link_path TEXT NOT NULL DEFAULT '/dashboard',
    related_topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_topics_date ON public.topics(topic_date DESC);
CREATE INDEX IF NOT EXISTS idx_questions_topic ON public.quiz_questions(topic_id, order_index);
CREATE INDEX IF NOT EXISTS idx_progress_student ON public.student_topic_progress(student_id);
CREATE INDEX IF NOT EXISTS idx_progress_topic ON public.student_topic_progress(topic_id);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON public.user_sessions(user_id);

-- 8. Class Doubts & Questions Board (visible to all students & teachers)
CREATE TABLE IF NOT EXISTS public.class_doubts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    question TEXT NOT NULL,
    is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
    teacher_explanation TEXT NOT NULL DEFAULT '',
    answered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    answered_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_doubts_created ON public.class_doubts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_signup_requests_status ON public.student_signup_requests(status, created_at DESC);
