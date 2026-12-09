"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Sparkles,
  ThumbsUp,
  XCircle,
} from "lucide-react";

import { api } from "@/lib/apiClient";
import type {
  ConfidenceType,
  GradedDetail,
  ProgressRecord,
  QuizQuestionStudent,
  TopicDetail,
} from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

interface StudentTopicWorkspaceProps {
  topic: TopicDetail;
  onProgressUpdated: (progress: ProgressRecord, gradedDetails?: GradedDetail[] | null) => void;
}

export function StudentTopicWorkspace({ topic, onProgressUpdated }: StudentTopicWorkspaceProps) {
  const [checkedIds, setCheckedIds] = useState<string[]>(
    topic.my_progress?.completed_work_item_ids ?? []
  );
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [confidence, setConfidence] = useState<ConfidenceType>(
    topic.my_progress?.confidence ?? "got_it"
  );
  const [doubtNote, setDoubtNote] = useState(topic.my_progress?.doubt_note ?? "");
  const [gradedDetails, setGradedDetails] = useState<GradedDetail[] | null>(
    topic.my_graded_details
  );
  const [savingChecklist, setSavingChecklist] = useState(false);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCheckedIds(topic.my_progress?.completed_work_item_ids ?? []);
    setGradedDetails(topic.my_graded_details);
    setConfidence(topic.my_progress?.confidence ?? "got_it");
    setDoubtNote(topic.my_progress?.doubt_note ?? "");
  }, [topic]);

  const allWorkDone = topic.work_items.every((w) => checkedIds.includes(w.id));
  const isAlreadySubmitted =
    topic.my_progress?.status === "completed" ||
    topic.my_progress?.status === "completed_late";

  const toggleWorkItem = async (id: string) => {
    const next = checkedIds.includes(id)
      ? checkedIds.filter((item) => item !== id)
      : [...checkedIds, id];
    setCheckedIds(next);
    setSavingChecklist(true);
    setError(null);
    try {
      const updated = await api.updateWorkItems(topic.id, next);
      onProgressUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save checklist");
    } finally {
      setSavingChecklist(false);
    }
  };

  const handleSubmitQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!allWorkDone) {
      setError("Complete all daily work checklist items first.");
      return;
    }
    setSubmittingQuiz(true);
    try {
      const res = await api.submitQuiz(topic.id, {
        answers,
        confidence,
        doubt_note: doubtNote,
        completed_work_item_ids: checkedIds,
      });
      setGradedDetails(res.graded_details);
      onProgressUpdated(res.progress, res.graded_details);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit quiz");
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const questions = topic.questions as QuizQuestionStudent[];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{topic.title}</h1>
            <StatusBadge status={topic.my_progress?.status ?? "not_started"} />
          </div>
          <p className="text-sm text-slate-500 mt-1 flex items-center gap-2">
            <Clock className="h-4 w-4" />
            {topic.eod_deadline
              ? `Optional EOD Cutoff: ${new Date(topic.eod_deadline).toLocaleString()}`
              : "Flexible deadline (no strict EOD cutoff)"}
          </p>
        </div>
        <Link
          href="/dashboard"
          className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to Topics
        </Link>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-12 gap-6">
        {/* Left column: Brief + Work Checklist + Teacher Feedback */}
        <div className="col-span-5 space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Topic Brief
            </h2>
            <p className="text-sm text-slate-700 leading-relaxed">
              {topic.description || "Complete the assigned work items and exit check below."}
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">1. Daily Work Checklist</h2>
              <span className="text-xs font-medium text-slate-500">
                {savingChecklist
                  ? "Saving..."
                  : `${checkedIds.length}/${topic.work_items.length} done`}
              </span>
            </div>

            {topic.work_items.length === 0 ? (
              <p className="text-sm text-slate-500">No checklist tasks for this topic.</p>
            ) : (
              <div className="space-y-2.5">
                {topic.work_items.map((item) => {
                  const checked = checkedIds.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                        checked
                          ? "bg-emerald-50/70 border-emerald-200"
                          : "bg-slate-50 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleWorkItem(item.id)}
                        className="mt-0.5 h-4 w-4 rounded text-indigo-600"
                      />
                      <span
                        className={`text-sm ${
                          checked ? "line-through text-slate-500" : "text-slate-800 font-medium"
                        }`}
                      >
                        {item.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {topic.my_progress?.teacher_remark && (
            <div className="bg-indigo-50 rounded-xl border border-indigo-200 p-5 space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wide text-indigo-700">
                Teacher Message
              </div>
              <p className="text-sm text-indigo-950">{topic.my_progress.teacher_remark}</p>
            </div>
          )}
        </div>

        {/* Right column: Exit Ticket Quiz OR Graded Review */}
        <div className="col-span-7">
          {gradedDetails ? (
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Exit Check Completed
                  </h2>
                  <p className="text-sm text-slate-500">
                    Submitted{" "}
                    {topic.my_progress?.submitted_at
                      ? new Date(topic.my_progress.submitted_at).toLocaleString()
                      : "just now"}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-bold text-indigo-700">
                    {topic.my_progress?.quiz_score ?? 0} / {topic.my_progress?.quiz_max_score ?? 0}
                  </div>
                  <div className="text-xs text-slate-500">Auto-graded Score</div>
                </div>
              </div>

              <div className="space-y-4">
                {gradedDetails.map((d, idx) => (
                  <div
                    key={d.question_id}
                    className={`rounded-xl border p-4 space-y-2 ${
                      d.is_correct
                        ? "bg-emerald-50/50 border-emerald-200"
                        : "bg-rose-50/50 border-rose-200"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="text-sm font-semibold text-slate-900">
                        {idx + 1}. {d.prompt}
                      </div>
                      {d.is_correct ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="h-5 w-5 text-rose-600 shrink-0" />
                      )}
                    </div>
                    <div className="text-xs text-slate-700">
                      <span className="font-semibold">Your answer:</span>{" "}
                      {d.selected_answer || "(blank)"}
                    </div>
                    {!d.is_correct && d.correct_answer && (
                      <div className="text-xs text-emerald-800">
                        <span className="font-semibold">Correct answer:</span> {d.correct_answer}
                      </div>
                    )}
                    {d.explanation && (
                      <div className="text-xs text-slate-600 bg-white/80 rounded p-2 border border-slate-200/70">
                        <span className="font-semibold">Explanation:</span> {d.explanation}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="pt-2 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Confidence recorded: <strong className="text-slate-800">{topic.my_progress?.confidence}</strong>
                </span>
                <Link href="/progress" className="font-semibold text-indigo-600 hover:underline">
                  View My Full Record &rarr;
                </Link>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmitQuiz}
              className="bg-white rounded-xl border border-slate-200 p-6 space-y-6"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    2. Exit Ticket &amp; Understanding Check
                  </h2>
                  <p className="text-xs text-slate-500">
                    Answer the quick check below to mark today&apos;s topic completed.
                  </p>
                </div>
                {!allWorkDone && (
                  <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                    Finish checklist first
                  </span>
                )}
              </div>

              <div className="space-y-5">
                {questions.map((q, idx) => (
                  <div key={q.id} className="space-y-2.5">
                    <div className="text-sm font-semibold text-slate-900">
                      {idx + 1}. {q.prompt}{" "}
                      <span className="text-xs font-normal text-slate-500">({q.points} pt)</span>
                    </div>

                    {q.question_type === "mcq" ? (
                      <div className="space-y-2">
                        {q.options.map((opt) => {
                          const selected = answers[q.id] === opt;
                          return (
                            <label
                              key={opt}
                              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border text-sm cursor-pointer transition-colors ${
                                selected
                                  ? "bg-indigo-50 border-indigo-400 text-indigo-950 font-medium"
                                  : "bg-white border-slate-200 hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`q-${q.id}`}
                                value={opt}
                                checked={selected}
                                onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                                className="h-4 w-4 text-indigo-600"
                              />
                              <span>{opt}</span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <textarea
                        rows={2}
                        value={answers[q.id] ?? ""}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Write your short explanation..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    )}
                  </div>
                ))}
              </div>

              {/* Confidence Selector */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="text-sm font-semibold text-slate-900">
                  How confident do you feel on this topic?
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setConfidence("got_it")}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-medium transition-colors ${
                      confidence === "got_it"
                        ? "bg-emerald-50 border-emerald-500 text-emerald-800"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <ThumbsUp className="h-4 w-4" /> Got it
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfidence("need_review")}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-medium transition-colors ${
                      confidence === "need_review"
                        ? "bg-amber-50 border-amber-500 text-amber-800"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <HelpCircle className="h-4 w-4" /> Need review
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfidence("stuck")}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-medium transition-colors ${
                      confidence === "stuck"
                        ? "bg-rose-50 border-rose-500 text-rose-800"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <AlertCircle className="h-4 w-4" /> Stuck / Need help
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Specific doubt or question for your teacher (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={doubtNote}
                    onChange={(e) => setDoubtNote(e.target.value)}
                    placeholder="e.g., Confused about why base case returns 1 instead of 0..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingQuiz || !allWorkDone || isAlreadySubmitted}
                className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Sparkles className="h-4 w-4" />
                {submittingQuiz ? "Grading & Saving..." : "Submit Exit Check & Mark Completed"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
