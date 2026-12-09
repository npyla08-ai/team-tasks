"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CheckCircle2, Clock, Edit3, RotateCcw, XCircle } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { StudentTopicWorkspace } from "@/components/StudentTopicWorkspace";
import { api } from "@/lib/apiClient";
import type {
  GradedDetail,
  ProgressRecord,
  QuizQuestionTeacher,
  TopicDetail,
  TopicStudentSubmission,
} from "@/lib/types";
import { useAuth } from "@/lib/useAuth";

export default function TopicDetailPage() {
  const params = useParams<{ id: string }>();
  const topicId = params.id;
  const { profile, loading } = useAuth();
  const [topic, setTopic] = useState<TopicDetail | null>(null);
  const [submissions, setSubmissions] = useState<TopicStudentSubmission[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [resetStudentId, setResetStudentId] = useState<string | null>(null);
  const [resetMsg, setResetMsg] = useState(
    "Please review the wrong questions and submit a new attempt."
  );
  const [resetting, setResetting] = useState(false);

  const loadTopic = useCallback(async () => {
    if (!topicId || !profile) return;
    if (profile.role === "teacher") {
      const [data, subs] = await Promise.all([
        api.getTopic(topicId),
        api.getTopicSubmissions(topicId),
      ]);
      setTopic(data);
      setSubmissions(subs);
    } else {
      const data = await api.getTopic(topicId);
      setTopic(data);
    }
  }, [topicId, profile]);

  const handleProgressUpdated = useCallback(
    (progress: ProgressRecord, gradedDetails?: GradedDetail[] | null) => {
      setTopic((prev) =>
        prev
          ? {
              ...prev,
              my_progress: progress,
              my_graded_details:
                gradedDetails !== undefined ? gradedDetails : prev.my_graded_details,
            }
          : prev
      );
    },
    []
  );

  useEffect(() => {
    if (profile && topicId) {
      loadTopic();
    }
  }, [profile, topicId, loadTopic]);

  const handlePublish = async () => {
    if (!topic) return;
    setPublishing(true);
    try {
      await api.publishTopic(topic.id);
      await loadTopic();
    } finally {
      setPublishing(false);
    }
  };

  const handleResetQuiz = async (studentId: string) => {
    if (!topic) return;
    setResetting(true);
    try {
      await api.resetStudentQuiz(topic.id, studentId, resetMsg);
      setResetStudentId(null);
      await loadTopic();
    } finally {
      setResetting(false);
    }
  };

  if (loading || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading topic...
      </div>
    );
  }

  return (
    <AppShell profile={profile}>
      {!topic ? (
        <div className="py-16 text-center text-sm text-slate-500">Loading topic details...</div>
      ) : profile.role === "student" ? (
        <StudentTopicWorkspace topic={topic} onProgressUpdated={handleProgressUpdated} />
      ) : (
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-slate-900">{topic.title}</h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    topic.is_published
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {topic.is_published ? "Published" : "Draft"}
                </span>
              </div>
              <p className="text-sm text-slate-500 mt-1 flex items-center gap-2">
                <Clock className="h-4 w-4" />
                {topic.eod_deadline
                  ? `Optional EOD Cutoff: ${new Date(topic.eod_deadline).toLocaleString()}`
                  : "Flexible deadline (Pending >24h check after publication)"}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              {!topic.is_published && (
                <button
                  type="button"
                  disabled={publishing}
                  onClick={handlePublish}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
                >
                  {publishing ? "Publishing..." : "Publish to Class"}
                </button>
              )}
              <Link
                href={`/teacher/topics/${topic.id}/edit`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
              >
                <Edit3 className="h-4 w-4" /> Edit Task &amp; Quiz
              </Link>
              <Link
                href="/dashboard"
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Back to Portal
              </Link>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Topic Description &amp; Work Checklist
            </h2>
            <p className="text-sm text-slate-700">{topic.description || "No description."}</p>
            <ul className="space-y-1.5 text-sm text-slate-700 pt-2">
              {topic.work_items.map((w) => (
                <li key={w.id} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  {w.label}
                </li>
              ))}
            </ul>
          </div>

          {/* Student Quiz Attempts & Reset Panel */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Student Submissions &amp; Quiz Reset ({submissions.length} students)
                </h2>
                <p className="text-xs text-slate-500">
                  Inspect wrong answers and reset a student&apos;s quiz to request a fresh attempt.
                </p>
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {submissions.map((sub) => {
                const wrongItems = sub.graded_details.filter((d) => d.is_correct === false);
                const isSubmitted =
                  sub.status === "completed" || sub.status === "completed_late";
                return (
                  <div key={sub.student_id} className="px-6 py-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3 flex-wrap">
                        <Link
                          href={`/teacher/students/${sub.student_id}`}
                          className="text-sm font-semibold text-slate-900 hover:text-indigo-600"
                        >
                          {sub.student_name}
                        </Link>
                        {sub.roll_number && (
                          <span className="text-xs text-slate-400">{sub.roll_number}</span>
                        )}
                        <StatusBadge status={sub.status} isOverdue24h={sub.is_overdue_24h} />
                        {isSubmitted && (
                          <span className="text-xs font-semibold text-slate-700">
                            Score: {sub.quiz_score}/{sub.quiz_max_score}
                          </span>
                        )}
                      </div>

                      {isSubmitted && (
                        <button
                          type="button"
                          onClick={() => {
                            setResetStudentId(sub.student_id);
                            setResetMsg(
                              wrongItems.length > 0
                                ? `You missed ${wrongItems.length} question(s). Please review and submit a new attempt.`
                                : "Please review the topic and submit a new attempt."
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Reset Quiz &amp; Ask Retry
                        </button>
                      )}
                    </div>

                    {wrongItems.length > 0 && (
                      <div className="bg-rose-50/70 border border-rose-200 rounded-lg p-3 space-y-1">
                        <div className="text-xs font-semibold text-rose-800 flex items-center gap-1">
                          <XCircle className="h-3.5 w-3.5" /> Missed Questions ({wrongItems.length}):
                        </div>
                        {wrongItems.map((w) => (
                          <div key={w.question_id} className="text-xs text-slate-700">
                            • <span className="font-medium">{w.prompt}</span> — Answered:{" "}
                            <span className="text-rose-700">{w.selected_answer || "(blank)"}</span>{" "}
                            (Expected: <span className="text-emerald-700">{w.correct_answer}</span>)
                          </div>
                        ))}
                      </div>
                    )}

                    {resetStudentId === sub.student_id && (
                      <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2">
                        <label className="block text-xs font-semibold text-amber-900">
                          Message to {sub.student_name}:
                        </label>
                        <input
                          type="text"
                          value={resetMsg}
                          onChange={(e) => setResetMsg(e.target.value)}
                          className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={resetting}
                            onClick={() => handleResetQuiz(sub.student_id)}
                            className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-50"
                          >
                            {resetting ? "Resetting..." : "Confirm Reset & Notify Student"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setResetStudentId(null)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {submissions.length === 0 && (
                <div className="p-6 text-center text-sm text-slate-500">
                  No students in roster yet.
                </div>
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Exit Quiz Answer Key ({topic.questions.length} questions)
            </h2>
            <div className="space-y-4">
              {(topic.questions as QuizQuestionTeacher[]).map((q, idx) => (
                <div key={q.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
                  <div className="text-sm font-semibold text-slate-900">
                    {idx + 1}. {q.prompt} ({q.points} pt)
                  </div>
                  {q.question_type === "mcq" && (
                    <div className="text-xs text-slate-600">Options: {q.options.join(" | ")}</div>
                  )}
                  <div className="text-xs text-emerald-800 font-medium">
                    Correct Answer: {q.correct_answer || "(Open written response)"}
                  </div>
                  {q.explanation && (
                    <div className="text-xs text-slate-600">Explanation: {q.explanation}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
