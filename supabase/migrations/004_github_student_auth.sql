-- GitHub Student OAuth, Approval Requests, and Post-Login Username Setup

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS github_id TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS github_username TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS github_email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS needs_name_setup BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_github_id
    ON public.profiles(github_id)
    WHERE github_id IS NOT NULL;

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

CREATE INDEX IF NOT EXISTS idx_signup_requests_status
    ON public.student_signup_requests(status, created_at DESC);

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (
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
);
