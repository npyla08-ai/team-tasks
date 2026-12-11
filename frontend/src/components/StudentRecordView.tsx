"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Flame,
  MessageSquare,
  RotateCcw,
  XCircle,
} from "lucide-react";

import { api } from "@/lib/apiClient";
import type { StudentDashboard, StudentTopicHistoryItem } from "@/lib/types";
import { ConfidenceBadge, MasteryDot, StatusBadge } from "./StatusBadge";

interface StudentRecordViewProps {
  record: StudentDashboard;
  isTeacherView?: boolean;
  progressIdsByTopic?: Record<string, string | null>;
  onRemarkSaved?: () => void;
}

export function StudentRecordView({
  record,
  isTeacherView = false,
  progressIdsByTopic = {},
  onRemarkSaved,
}: StudentRecordViewProps) {
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [remarkDraft, setRemarkDraft] = useState("");
  const [resetTopicId, setResetTopicId] = useState<string | null>(null);
  const [resetMessage, setResetMessage] = useState("Please review the topic and give the quiz another attempt.");
  const [saving, setSaving] = useState(false);

  const openRemarkEditor = (item: StudentTopicHistoryItem) => {
    setResetTopicId(null);
    setEditingTopicId(item.topic_id);
    setRemarkDraft(item.teacher_remark || "");
  };

  const openResetPrompt = (item: StudentTopicHistoryItem) => {
    setEditingTopicId(null);
    setResetTopicId(item.topic_id);
    setResetMessage("Please review the missed concepts and try the quiz again.");
  };

  const saveRemark = async (topicId: string) => {
    const progId = progressIdsByTopic[topicId];
    if (!progId) return;
    setSaving(true);
    try {
      await api.addTeacherRemark(progId, {
        teacher_remark: remarkDraft,
        teacher_reviewed: true,
      });
      setEditingTopicId(null);
      onRemarkSaved?.();
    } finally {
      setSaving(false);
    }
  };

  const handleResetQuiz = async (topicId: string) => {
    setSaving(true);
    try {
      await api.resetStudentQuiz(topicId, record.student.id, resetMessage);
      setResetTopicId(null);
      onRemarkSaved?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & KPI cards */}
      <div className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-bold text-slate-900">{record.student.full_name}</h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  record.student.batch_name
                    ? "bg-indigo-50 text-indigo-800 border-indigo-200"
                    : "bg-slate-100 text-slate-600 border-slate-200"
                }`}
              >
                {record.student.batch_name || "Outside Batch"}
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              {record.student.github_email || record.student.email}
              {record.student.roll_number ? ` · Roll #${record.student.roll_number}` : ""}
              {record.student.github_username ? ` · GitHub @${record.student.github_username}` : ""}
              {record.student.github_id ? ` (ID: ${record.student.github_id})` : ""}
            </p>
          </div>
          {isTeacherView && (
            <Link
              href="/dashboard"
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Back to Class Matrix
            </Link>
          )}
        </div>

        <div className="grid grid-cols-4 gap-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              Completion Rate <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{record.completion_rate}%</div>
            <div className="text-xs text-slate-500 mt-0.5">
              {record.completed_count} of {record.total_topics} topics
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              Average Quiz Score <Award className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{record.average_quiz_pct}%</div>
            <div className="text-xs text-slate-500 mt-0.5">Across graded exit checks</div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              Current Streak <Flame className="h-4 w-4 text-amber-500" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{record.current_streak}</div>
            <div className="text-xs text-slate-500 mt-0.5">Consecutive topics completed</div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              Pending / Missed <XCircle className="h-4 w-4 text-rose-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {record.pending_count + record.missed_count}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {record.pending_count} pending · {record.missed_count} missed
            </div>
          </div>
        </div>
      </div>

      {/* Weak topics highlight */}
      {record.weak_topics.length > 0 && (
        <div className="bg-amber-50/70 rounded-xl border border-amber-200 p-5">
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm mb-3">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Topics Flagged for Review ({record.weak_topics.length})
          </div>
          <div className="grid grid-cols-2 gap-3">
            {record.weak_topics.map((wt) => (
              <div
                key={wt.topic_id}
                className="bg-white rounded-lg border border-amber-200/80 p-3 flex items-center justify-between"
              >
                <div>
                  <div className="text-sm font-medium text-slate-900">{wt.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Score: {wt.quiz_score}/{wt.quiz_max_score} ·{" "}
                    {wt.confidence === "stuck"
                      ? "Marked Stuck"
                      : wt.status === "missed"
                      ? "Missed Cutoff"
                      : "Below 80% mastery"}
                  </div>
                </div>
                {!isTeacherView && (
                  <Link
                    href={`/topics/${wt.topic_id}`}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    Review &rarr;
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Individual Topic Record Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Topic-by-Topic Record</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Topic</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Quiz Score</th>
                <th className="py-3 px-4">Understanding</th>
                <th className="py-3 px-4">Doubt / Teacher Message</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {[
                ...record.history.filter(
                  (item) => item.status !== "completed" && item.status !== "completed_late"
                ),
                ...record.history.filter(
                  (item) => item.status === "completed" || item.status === "completed_late"
                ),
              ].map((item) => {
                const progId = progressIdsByTopic[item.topic_id];
                const canReset =
                  item.status === "completed" || item.status === "completed_late";
                return (
                  <tr key={item.topic_id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                      {item.topic_date}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-900">{item.title}</td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={item.status} isOverdue24h={item.is_overdue_24h} />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <MasteryDot tier={item.mastery_tier} />
                        <span className="font-medium text-slate-800">
                          {item.quiz_max_score > 0
                            ? `${item.quiz_score} / ${item.quiz_max_score}`
                            : "No quiz"}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <ConfidenceBadge confidence={item.confidence} />
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      {item.doubt_note && (
                        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded px-2 py-1 mb-1">
                          <span className="font-semibold">Doubt:</span> {item.doubt_note}
                        </div>
                      )}
                      {item.teacher_remark && (
                        <div className="text-xs text-indigo-800 bg-indigo-50 border border-indigo-100 rounded px-2 py-1">
                          <span className="font-semibold">Teacher:</span> {item.teacher_remark}
                        </div>
                      )}
                      {editingTopicId === item.topic_id && (
                        <div className="mt-2 space-y-2">
                          <textarea
                            rows={2}
                            value={remarkDraft}
                            onChange={(e) => setRemarkDraft(e.target.value)}
                            placeholder="Write helpful feedback for the student..."
                            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => saveRemark(item.topic_id)}
                              className="px-2.5 py-1 rounded bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                            >
                              {saving ? "Saving..." : "Send Feedback"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTopicId(null)}
                              className="px-2.5 py-1 rounded border border-slate-200 text-xs text-slate-600 hover:bg-slate-100"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                      {resetTopicId === item.topic_id && (
                        <div className="mt-2 space-y-2">
                          <textarea
                            rows={2}
                            value={resetMessage}
                            onChange={(e) => setResetMessage(e.target.value)}
                            placeholder="Message asking student to retry quiz..."
                            className="w-full rounded-lg border border-amber-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleResetQuiz(item.topic_id)}
                              className="px-2.5 py-1 rounded bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 disabled:opacity-50"
                            >
                              {saving ? "Resetting..." : "Confirm Reset & Notify"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setResetTopicId(null)}
                              className="px-2.5 py-1 rounded border border-slate-200 text-xs text-slate-600 hover:bg-slate-100"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {isTeacherView ? (
                        <div className="flex items-center justify-end gap-3">
                          {progId && (
                            <button
                              type="button"
                              onClick={() => openRemarkEditor(item)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                              {item.teacher_remark ? "Edit Remark" : "Remark"}
                            </button>
                          )}
                          {canReset && (
                            <button
                              type="button"
                              onClick={() => openResetPrompt(item)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-900"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Reset Quiz
                            </button>
                          )}
                          {!progId && !canReset && (
                            <span className="text-xs text-slate-400">No submission</span>
                          )}
                        </div>
                      ) : (
                        <Link
                          href={`/topics/${item.topic_id}`}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                        >
                          {item.status === "not_started" ||
                          item.status === "missed" ||
                          item.status === "in_progress"
                            ? "Complete Now →"
                            : "View Feedback →"}
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
              {record.history.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No published topics yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
