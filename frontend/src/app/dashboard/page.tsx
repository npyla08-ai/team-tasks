"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Award, CheckCircle2, Clock, Flame, Trophy } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { ConfidenceBadge, StatusBadge } from "@/components/StatusBadge";
import { TeacherMatrix } from "@/components/TeacherMatrix";
import { api } from "@/lib/apiClient";
import type {
  StudentDashboard,
  StudentTopicHistoryItem,
  TeacherMatrix as TeacherMatrixType,
} from "@/lib/types";
import { useAuth } from "@/lib/useAuth";

function isTopicPending(item: StudentTopicHistoryItem): boolean {
  return item.status !== "completed" && item.status !== "completed_late";
}

function StudentTopicCard({ item }: { item: StudentTopicHistoryItem }) {
  const pending = isTopicPending(item);
  return (
    <div
      className={`bg-white rounded-xl border p-5 flex flex-col justify-between gap-4 ${
        pending ? "border-slate-200" : "border-slate-200/80 bg-slate-50/40"
      }`}
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-slate-500">{item.topic_date}</span>
            <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
          </div>
          <StatusBadge status={item.status} isOverdue24h={item.is_overdue_24h} />
        </div>
        <div className="text-xs text-slate-500 flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          {item.eod_deadline
            ? `Cutoff: ${new Date(item.eod_deadline).toLocaleString()}`
            : "Flexible deadline"}
        </div>
        {item.teacher_remark && (
          <div className="text-xs text-indigo-800 bg-indigo-50 border border-indigo-100 rounded px-2.5 py-1.5">
            <span className="font-semibold">Teacher note:</span> {item.teacher_remark}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-slate-100">
        <div className="flex items-center gap-3 text-xs">
          {item.quiz_max_score > 0 && (
            <span className="font-medium text-slate-700">
              Score: {item.quiz_score}/{item.quiz_max_score}
            </span>
          )}
          <ConfidenceBadge confidence={item.confidence} />
        </div>
        <Link
          href={`/topics/${item.topic_id}`}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
            pending
              ? "bg-indigo-600 text-white hover:bg-indigo-700"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          {pending ? "Open & Complete →" : "Review Answers →"}
        </Link>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { profile, loading, authError } = useAuth();
  const [matrix, setMatrix] = useState<TeacherMatrixType | null>(null);
  const [studentDash, setStudentDash] = useState<StudentDashboard | null>(null);
  const [fetching, setFetching] = useState(true);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setFetching(true);
    try {
      if (profile.role === "teacher") {
        setMatrix(await api.getTeacherMatrix());
      } else {
        setStudentDash(await api.getStudentDashboard());
      }
    } finally {
      setFetching(false);
    }
  }, [profile]);

  useEffect(() => {
    if (profile) {
      loadData();
    }
  }, [profile, loadData]);

  if (authError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
        <div className="max-w-md w-full bg-white rounded-xl border border-rose-200 p-6 space-y-4 text-center">
          <div className="text-base font-bold text-rose-800">Connection Error</div>
          <p className="text-sm text-slate-600">{authError}</p>
          <Link
            href="/login"
            className="inline-block px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
          >
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  if (loading || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading workspace...
      </div>
    );
  }

  return (
    <AppShell profile={profile}>
      {fetching && !matrix && !studentDash ? (
        <div className="py-16 text-center text-sm text-slate-500">Loading dashboard...</div>
      ) : profile.role === "teacher" && matrix ? (
        <TeacherMatrix matrix={matrix} onRefresh={loadData} />
      ) : studentDash ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Welcome back, {profile.full_name}
              </h1>
              <p className="text-sm text-slate-500">
                Complete your daily task checklist and exit check when ready.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <Link
                href="/class-progress"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-indigo-200 bg-indigo-50 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Trophy className="h-4 w-4" /> Class Progress Board
              </Link>
              <Link
                href="/progress"
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                View Full Individual Record
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                Completion Rate <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {studentDash.completion_rate}%
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {studentDash.completed_count} of {studentDash.total_topics} topics done
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                Average Quiz Score <Award className="h-4 w-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {studentDash.average_quiz_pct}%
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Across exit checks</div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                Daily Streak <Flame className="h-4 w-4 text-amber-500" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {studentDash.current_streak}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Consecutive topics completed</div>
            </div>
          </div>

          {(() => {
            const pendingTopics = studentDash.history.filter(isTopicPending);
            const completedTopics = studentDash.history.filter((item) => !isTopicPending(item));

            if (studentDash.history.length === 0) {
              return (
                <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                  Your teacher hasn&apos;t published any daily topics yet.
                </div>
              );
            }

            return (
              <div className="space-y-6">
                {/* Unfinished / Pending Tasks Always at Top */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900">
                      Pending Tasks ({pendingTopics.length})
                    </h2>
                  </div>
                  {pendingTopics.length === 0 ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-4 text-sm font-medium text-emerald-800 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      All caught up! You have no pending tasks right now.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4">
                      {pendingTopics.map((item) => (
                        <StudentTopicCard key={item.topic_id} item={item} />
                      ))}
                    </div>
                  )}
                </div>

                {/* Completed Tasks Moved Down */}
                {completedTopics.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-base font-semibold text-slate-600">
                      Completed Tasks ({completedTopics.length})
                    </h2>
                    <div className="grid grid-cols-2 gap-4">
                      {completedTopics.map((item) => (
                        <StudentTopicCard key={item.topic_id} item={item} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      ) : null}
    </AppShell>
  );
}
