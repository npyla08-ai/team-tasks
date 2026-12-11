"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  HelpCircle,
  PlusCircle,
  RefreshCw,
  Send,
  Trash2,
  Users,
} from "lucide-react";

import { api } from "@/lib/apiClient";
import type { MatrixCell, TeacherMatrix as TeacherMatrixType } from "@/lib/types";

interface TeacherMatrixProps {
  matrix: TeacherMatrixType;
  onRefresh: () => Promise<void>;
}

function cellAppearance(cell: MatrixCell | undefined) {
  if (!cell) {
    return { bg: "bg-slate-100 text-slate-500 border-slate-200", label: "—" };
  }
  if (cell.status === "missed") {
    return { bg: "bg-rose-100 text-rose-800 border-rose-200", label: "Missed" };
  }
  if (cell.status === "not_started" || cell.status === "in_progress") {
    if (cell.is_overdue_24h) {
      return {
        bg: "bg-amber-100 text-amber-900 border-amber-300 font-semibold",
        label: "Pending (>24h)",
      };
    }
    return cell.status === "in_progress"
      ? { bg: "bg-sky-100 text-sky-800 border-sky-200", label: "In Prog" }
      : { bg: "bg-slate-100 text-slate-500 border-slate-200", label: "Pending" };
  }

  const scoreText =
    cell.quiz_max_score > 0 ? `${cell.quiz_score}/${cell.quiz_max_score}` : "Done";
  const prefix = cell.status === "completed_late" ? "Late · " : "";

  if (cell.mastery_tier === "green") {
    return {
      bg: "bg-emerald-100 text-emerald-900 border-emerald-200",
      label: `${prefix}${scoreText}`,
    };
  }
  if (cell.mastery_tier === "yellow") {
    return {
      bg: "bg-amber-100 text-amber-900 border-amber-200",
      label: `${prefix}${scoreText}`,
    };
  }
  return {
    bg: "bg-rose-100 text-rose-900 border-rose-200",
    label: `${prefix}${scoreText}`,
  };
}

export function TeacherMatrix({ matrix, onRefresh }: TeacherMatrixProps) {
  const [filterMode, setFilterMode] = useState<"all" | "stuck" | "pending24">("all");
  const [batchFilter, setBatchFilter] = useState<string>("all");
  const [sweeping, setSweeping] = useState(false);
  const [sweepMsg, setSweepMsg] = useState<string | null>(null);
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [busyTopicId, setBusyTopicId] = useState<string | null>(null);

  const latestTopic = matrix.topics.find((t) => t.is_published) ?? matrix.topics[0];
  const unreviewedStuck = matrix.stuck_alerts.filter((a) => !a.teacher_reviewed);

  const filteredStudents = matrix.students.filter((row) => {
    if (batchFilter === "unassigned" && row.student.batch_id) return false;
    if (batchFilter !== "all" && batchFilter !== "unassigned" && row.student.batch_id !== batchFilter) {
      return false;
    }
    if (filterMode === "pending24") {
      return Object.values(row.cells).some((c) => c.is_overdue_24h) || row.missed_count > 0;
    }
    if (filterMode === "stuck") {
      return Object.values(row.cells).some((c) => c.confidence === "stuck" && !c.teacher_reviewed);
    }
    return true;
  });

  const handleRunSweep = async () => {
    setSweeping(true);
    setSweepMsg(null);
    try {
      const res = await api.runEodSweep();
      setSweepMsg(
        `Pending check complete: ${res.reminders_sent} reminders sent, ${res.marked_missed} marked missed across ${res.topics_checked} topics.`
      );
      await onRefresh();
    } finally {
      setSweeping(false);
    }
  };

  const handlePublishTopic = async (topicId: string) => {
    setBusyTopicId(topicId);
    try {
      await api.publishTopic(topicId);
      await onRefresh();
    } finally {
      setBusyTopicId(null);
    }
  };

  const handleDeleteTopic = async (topicId: string, title: string) => {
    if (!window.confirm(`Delete "${title}" and all its quiz questions?`)) return;
    setBusyTopicId(topicId);
    try {
      await api.deleteTopic(topicId);
      await onRefresh();
    } finally {
      setBusyTopicId(null);
    }
  };

  const handleSendRemark = async (progressId: string) => {
    if (!replyText.trim()) return;
    setSendingReply(true);
    try {
      await api.addTeacherRemark(progressId, {
        teacher_remark: replyText.trim(),
        teacher_reviewed: true,
      });
      setReplyTargetId(null);
      setReplyText("");
      await onRefresh();
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar & KPIs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Teacher Portal: Tasks &amp; Class Matrix</h1>
          <p className="text-sm text-slate-500">
            Manage daily tasks, edit quizzes, reset attempts, and monitor students pending after 24h.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/doubts"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-indigo-200 bg-indigo-50 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <HelpCircle className="h-4 w-4" />
            Class Doubts Board
          </Link>
          <Link
            href="/teacher/students"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Users className="h-4 w-4" />
            Manage Students
            {matrix.pending_signup_requests_count > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[11px] font-bold">
                {matrix.pending_signup_requests_count}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={handleRunSweep}
            disabled={sweeping}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${sweeping ? "animate-spin" : ""}`} />
            Check Pending (24h/EOD)
          </button>
          <Link
            href="/teacher/topics/new"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm"
          >
            <PlusCircle className="h-4 w-4" />
            New Daily Task
          </Link>
        </div>
      </div>

      {matrix.pending_signup_requests_count > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-amber-950">
            <Users className="h-4 w-4 text-amber-700 shrink-0" />
            <span>
              <strong>{matrix.pending_signup_requests_count}</strong> student{" "}
              {matrix.pending_signup_requests_count === 1 ? "is" : "are"} waiting for GitHub signup
              approval.
            </span>
          </div>
          <Link
            href="/teacher/students"
            className="px-3.5 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
          >
            Review &amp; Accept Requests &rarr;
          </Link>
        </div>
      )}

      {sweepMsg && (
        <div className="rounded-lg bg-indigo-50 border border-indigo-200 px-4 py-3 text-sm text-indigo-900 flex items-center justify-between">
          <span>{sweepMsg}</span>
          <button
            type="button"
            onClick={() => setSweepMsg(null)}
            className="text-xs font-medium text-indigo-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            Class Roster <Users className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{matrix.students.length}</div>
          <div className="text-xs text-slate-500 mt-0.5">Student accounts</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            Latest Task Completion <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {latestTopic ? `${latestTopic.completed_count}/${matrix.students.length}` : "0/0"}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            {latestTopic ? latestTopic.title : "No tasks published yet"}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            Pending &gt; 24 Hours <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {matrix.topics.reduce((acc, t) => acc + t.overdue_24h_count, 0)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Pending submissions &gt;24h after publish</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            Unreviewed Doubts <AlertCircle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{unreviewedStuck.length}</div>
          <div className="text-xs text-slate-500 mt-0.5">Students needing help/review</div>
        </div>
      </div>

      {/* Created Daily Tasks & Quizzes List */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Daily Tasks &amp; Quizzes ({matrix.topics.length})
            </h2>
          </div>
          <Link
            href="/teacher/topics/new"
            className="text-xs font-semibold text-indigo-600 hover:underline"
          >
            + Create New Task
          </Link>
        </div>

        {matrix.topics.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No daily tasks created yet. Click &ldquo;New Daily Task&rdquo; to create your first task &amp; quiz.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {matrix.topics.map((t) => (
              <div
                key={t.topic_id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <Link
                      href={`/topics/${t.topic_id}`}
                      className="text-sm font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {t.title}
                    </Link>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        t.is_published
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {t.is_published ? "Published" : "Draft"}
                    </span>
                    {t.overdue_24h_count > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900">
                        {t.overdue_24h_count} Pending &gt;24h
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-3 flex-wrap">
                    <span>Date: {t.topic_date}</span>
                    <span>
                      Cutoff:{" "}
                      {t.eod_deadline
                        ? new Date(t.eod_deadline).toLocaleString()
                        : "Optional (24h pending check)"}
                    </span>
                    <span>
                      Done: {t.completed_count}/{matrix.students.length} · Avg Quiz: {t.avg_quiz_pct}%
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!t.is_published && (
                    <button
                      type="button"
                      disabled={busyTopicId === t.topic_id}
                      onClick={() => handlePublishTopic(t.topic_id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Publish
                    </button>
                  )}
                  <Link
                    href={`/topics/${t.topic_id}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5" /> Submissions &amp; Reset
                  </Link>
                  <Link
                    href={`/teacher/topics/${t.topic_id}/edit`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit Task &amp; Quiz
                  </Link>
                  <button
                    type="button"
                    disabled={busyTopicId === t.topic_id}
                    onClick={() => handleDeleteTopic(t.topic_id, t.title)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    title="Delete task"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Stuck & Need Review Triage Panel */}
      {matrix.stuck_alerts.length > 0 && (
        <div className="bg-white rounded-xl border border-rose-200 overflow-hidden">
          <div className="px-5 py-3.5 bg-rose-50/70 border-b border-rose-200 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-sm text-rose-900">
              <AlertCircle className="h-4 w-4 text-rose-600" />
              Understanding Check Alerts ({unreviewedStuck.length} unreviewed)
            </div>
            <span className="text-xs text-rose-700">
              Reply directly to notify the student
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {matrix.stuck_alerts.slice(0, 8).map((alert) => (
              <div key={alert.progress_id} className="px-5 py-3.5 flex items-start justify-between gap-4">
                <div className="space-y-1 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      href={`/teacher/students/${alert.student_id}`}
                      className="text-sm font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {alert.student_name}
                    </Link>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                        alert.confidence === "stuck"
                          ? "bg-rose-100 text-rose-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {alert.confidence === "stuck" ? "Stuck" : "Need Review"}
                    </span>
                    <span className="text-xs text-slate-500">
                      on <span className="font-medium text-slate-700">{alert.topic_title}</span> (Score:{" "}
                      {alert.quiz_score}/{alert.quiz_max_score})
                    </span>
                    {alert.teacher_reviewed && (
                      <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                        Reviewed
                      </span>
                    )}
                  </div>
                  {alert.doubt_note && (
                    <p className="text-xs text-slate-700 bg-slate-50 rounded px-2.5 py-1.5 border border-slate-200">
                      &ldquo;{alert.doubt_note}&rdquo;
                    </p>
                  )}
                  {alert.teacher_remark && (
                    <p className="text-xs text-indigo-800">
                      <span className="font-semibold">Your remark:</span> {alert.teacher_remark}
                    </p>
                  )}
                  {replyTargetId === alert.progress_id && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Type explanation or office-hours note..."
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <button
                        type="button"
                        disabled={sendingReply}
                        onClick={() => handleSendRemark(alert.progress_id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                      >
                        <Send className="h-3 w-3" /> Send
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyTargetId(null)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplyTargetId(alert.progress_id);
                    setReplyText(alert.teacher_remark || "");
                  }}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 shrink-0"
                >
                  {alert.teacher_remark ? "Update Remark" : "Reply"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Class Matrix Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterMode("all")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                filterMode === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              All Students ({matrix.students.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("stuck")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                filterMode === "stuck"
                  ? "bg-rose-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Needs Help
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("pending24")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                filterMode === "pending24"
                  ? "bg-amber-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Pending &gt;24h / Missed
            </button>
            <select
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Batches ({matrix.students.length})</option>
              {matrix.batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.student_count})
                </option>
              ))}
              <option value="unassigned">
                Outside Batch ({matrix.students.filter((s) => !s.student.batch_id).length})
              </option>
            </select>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> ≥80% Mastery
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> 50–79% / Pending &gt;24h
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> &lt;50% / Missed
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-300" /> Pending
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="sticky left-0 z-10 bg-slate-50 py-3 px-4 min-w-[210px] border-r border-slate-200">
                  Student
                </th>
                <th className="py-3 px-3 text-center whitespace-nowrap">Completion</th>
                <th className="py-3 px-3 text-center whitespace-nowrap border-r border-slate-200">
                  Avg Quiz
                </th>
                {matrix.topics.map((t) => (
                  <th key={t.topic_id} className="py-3 px-3 min-w-[150px]">
                    <Link href={`/topics/${t.topic_id}`} className="hover:text-indigo-600 block">
                      <div className="truncate max-w-[155px] text-slate-900">{t.title}</div>
                      <div className="text-[11px] font-normal text-slate-500 flex items-center gap-1.5 mt-0.5">
                        <span>{t.topic_date}</span>
                        {!t.is_published && (
                          <span className="px-1 rounded bg-slate-200 text-slate-700 text-[10px]">
                            Draft
                          </span>
                        )}
                      </div>
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredStudents.map((row) => (
                <tr key={row.student.id} className="hover:bg-slate-50/70">
                  <td className="sticky left-0 z-10 bg-white py-3 px-4 border-r border-slate-200">
                    <Link
                      href={`/teacher/students/${row.student.id}`}
                      className="font-medium text-slate-900 hover:text-indigo-600 block"
                    >
                      {row.student.full_name}
                    </Link>
                    <span className="text-xs text-slate-500 block">
                      {row.student.roll_number || row.student.email}
                    </span>
                    {row.student.batch_name && (
                      <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                        {row.student.batch_name}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-center font-medium text-slate-800">
                    {row.completion_rate}%
                  </td>
                  <td className="py-3 px-3 text-center font-medium text-slate-800 border-r border-slate-200">
                    {row.average_quiz_pct}%
                  </td>
                  {matrix.topics.map((t) => {
                    const cell = row.cells[t.topic_id];
                    const app = cellAppearance(cell);
                    return (
                      <td key={t.topic_id} className="py-2.5 px-3">
                        <Link
                          href={`/teacher/students/${row.student.id}`}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap ${app.bg}`}
                          title={cell?.doubt_note || app.label}
                        >
                          <span>{app.label}</span>
                          {cell?.confidence === "stuck" && (
                            <span className="font-bold text-rose-700" title="Student marked Stuck">
                              !
                            </span>
                          )}
                        </Link>
                      </td>
                    );
                  })}
                </tr>
              ))}
              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan={3 + matrix.topics.length} className="py-10 text-center text-slate-500">
                    No students match this filter.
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
