-- Migration 003: Add Class Doubts & Questions Board + notification types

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

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (
    type IN (
        'topic_published',
        'eod_reminder',
        'eod_missed',
        'student_stuck',
        'teacher_feedback',
        'new_doubt',
        'doubt_answered'
    )
);
