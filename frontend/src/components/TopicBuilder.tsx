"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";

import { api } from "@/lib/apiClient";
import type { QuizQuestionTeacher, TopicDetail } from "@/lib/types";

interface DraftQuestion {
  prompt: string;
  question_type: "mcq" | "short_text";
  options: string[];
  correct_answer: string;
  explanation: string;
  points: number;
}

function defaultTodayDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return `${defaultTodayDate()}T21:00`;
  const dt = new Date(iso);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function TopicBuilder({ initialTopic }: { initialTopic?: TopicDetail }) {
  const router = useRouter();
  const isEditing = Boolean(initialTopic);

  const [title, setTitle] = useState(initialTopic?.title ?? "");
  const [description, setDescription] = useState(initialTopic?.description ?? "");
  const [topicDate, setTopicDate] = useState(initialTopic?.topic_date ?? defaultTodayDate());
  const [useEodCutoff, setUseEodCutoff] = useState(Boolean(initialTopic?.eod_deadline));
  const [eodLocal, setEodLocal] = useState(toDatetimeLocalValue(initialTopic?.eod_deadline ?? null));
  const [workItems, setWorkItems] = useState<{ id: string; label: string }[]>(
    initialTopic?.work_items?.length
      ? initialTopic.work_items
      : [
          { id: "w1", label: "Review class notes & examples" },
          { id: "w2", label: "Complete practice exercises" },
        ]
  );
  const [questions, setQuestions] = useState<DraftQuestion[]>(
    initialTopic?.questions?.length
      ? (initialTopic.questions as QuizQuestionTeacher[]).map((q) => ({
          prompt: q.prompt,
          question_type: q.question_type,
          options: q.question_type === "mcq" ? (q.options.length >= 2 ? q.options : ["", "", "", ""]) : ["", "", "", ""],
          correct_answer: q.correct_answer || "",
          explanation: q.explanation || "",
          points: q.points || 1,
        }))
      : [
          {
            prompt: "",
            question_type: "mcq",
            options: ["", "", "", ""],
            correct_answer: "",
            explanation: "",
            points: 1,
          },
        ]
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addWorkItem = () => {
    setWorkItems((prev) => [...prev, { id: `w${Date.now()}`, label: "" }]);
  };

  const updateWorkItem = (index: number, label: string) => {
    setWorkItems((prev) => prev.map((item, i) => (i === index ? { ...item, label } : item)));
  };

  const removeWorkItem = (index: number) => {
    setWorkItems((prev) => prev.filter((_, i) => i !== index));
  };

  const addQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        prompt: "",
        question_type: "mcq",
        options: ["", "", "", ""],
        correct_answer: "",
        explanation: "",
        points: 1,
      },
    ]);
  };

  const updateQuestion = (index: number, patch: Partial<DraftQuestion>) => {
    setQuestions((prev) => prev.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  };

  const updateOption = (qIndex: number, optIndex: number, value: string) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIndex) return q;
        const nextOpts = q.options.map((o, j) => (j === optIndex ? value : o));
        return { ...q, options: nextOpts };
      })
    );
  };

  const removeQuestion = (index: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (publish: boolean) => {
    setError(null);
    if (!title.trim()) {
      setError("Topic title is required.");
      return;
    }

    const validWorkItems = workItems.filter((w) => w.label.trim().length > 0);
    const validQuestions = questions
      .filter((q) => q.prompt.trim().length > 0)
      .map((q, idx) => ({
        prompt: q.prompt.trim(),
        question_type: q.question_type,
        options:
          q.question_type === "mcq"
            ? q.options.map((o) => o.trim()).filter(Boolean)
            : [],
        correct_answer: q.correct_answer.trim(),
        explanation: q.explanation.trim(),
        points: q.points,
        order_index: idx,
      }));

    for (const q of validQuestions) {
      if (q.question_type === "mcq") {
        if (q.options.length < 2) {
          setError(`MCQ "${q.prompt}" needs at least 2 options.`);
          return;
        }
        if (!q.options.includes(q.correct_answer)) {
          setError(`Select a valid correct option for MCQ "${q.prompt}".`);
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const eodIso = useEodCutoff ? new Date(eodLocal).toISOString() : null;
      if (isEditing && initialTopic) {
        await api.updateTopic(initialTopic.id, {
          title: title.trim(),
          description: description.trim(),
          topic_date: topicDate,
          eod_deadline: eodIso,
          clear_eod_deadline: !useEodCutoff,
          work_items: validWorkItems,
          questions: validQuestions,
          is_published: publish,
        });
      } else {
        await api.createTopic({
          title: title.trim(),
          description: description.trim(),
          topic_date: topicDate,
          eod_deadline: eodIso,
          work_items: validWorkItems,
          is_published: publish,
          questions: validQuestions,
        });
      }
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save topic");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {isEditing ? `Edit Task & Quiz: ${initialTopic?.title}` : "Create Daily Task & Exit Quiz"}
        </h1>
        <p className="text-sm text-slate-500">
          EOD cutoff is optional — without one, students stay flexible and appear as Pending (&gt;24h) after 24 hours.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Basic Info */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Topic Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Day 3: Binary Search & Edge Cases"
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Topic Brief / Instructions
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Summarize what students should practice and verify today..."
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-4 items-start">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Topic Date</label>
            <input
              type="date"
              value={topicDate}
              onChange={(e) => setTopicDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={useEodCutoff}
                onChange={(e) => setUseEodCutoff(e.target.checked)}
                className="h-4 w-4 rounded text-indigo-600"
              />
              Set optional EOD cutoff
            </label>
            {useEodCutoff ? (
              <input
                type="datetime-local"
                value={eodLocal}
                onChange={(e) => setEodLocal(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            ) : (
              <p className="text-xs text-slate-500">
                No strict cutoff: unsubmitted students show as Pending (&gt;24h) after 24 hours.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Work Checklist */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Daily Work Checklist</h2>
            <p className="text-xs text-slate-500">
              Students check off these tasks before submitting the exit quiz.
            </p>
          </div>
          <button
            type="button"
            onClick={addWorkItem}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> Add Task
          </button>
        </div>

        <div className="space-y-2.5">
          {workItems.map((item, idx) => (
            <div key={item.id} className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-400 w-6">{idx + 1}.</span>
              <input
                type="text"
                value={item.label}
                onChange={(e) => updateWorkItem(idx, e.target.value)}
                placeholder="e.g., Solve 3 practice problems"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={() => removeWorkItem(idx)}
                className="p-2 text-slate-400 hover:text-rose-600"
                title="Remove task"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Quiz Questions */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Understanding Check Quiz</h2>
            <p className="text-xs text-slate-500">
              Add or edit questions. Teachers can also reset individual student attempts anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={addQuestion}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> Add Question
          </button>
        </div>

        <div className="space-y-6">
          {questions.map((q, qIdx) => (
            <div key={qIdx} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs font-bold uppercase tracking-wide text-indigo-700">
                  Question {qIdx + 1}
                </span>
                <div className="flex items-center gap-3">
                  <select
                    value={q.question_type}
                    onChange={(e) =>
                      updateQuestion(qIdx, {
                        question_type: e.target.value as "mcq" | "short_text",
                      })
                    }
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium"
                  >
                    <option value="mcq">Multiple Choice (Auto-graded)</option>
                    <option value="short_text">Short Answer</option>
                  </select>
                  <label className="text-xs text-slate-600 flex items-center gap-1">
                    Points:
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={q.points}
                      onChange={(e) =>
                        updateQuestion(qIdx, { points: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => removeQuestion(qIdx)}
                    className="text-slate-400 hover:text-rose-600"
                    title="Delete question"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={q.prompt}
                onChange={(e) => updateQuestion(qIdx, { prompt: e.target.value })}
                placeholder="Enter question prompt..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              {q.question_type === "mcq" ? (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-600">
                    Options (select the radio button for the correct answer):
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {q.options.map((opt, oIdx) => (
                      <div key={oIdx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct-${qIdx}`}
                          checked={Boolean(opt.trim()) && q.correct_answer === opt.trim()}
                          onChange={() => updateQuestion(qIdx, { correct_answer: opt.trim() })}
                          className="h-4 w-4 text-indigo-600"
                        />
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) => {
                            const val = e.target.value;
                            const wasCorrect = q.correct_answer === opt.trim();
                            updateOption(qIdx, oIdx, val);
                            if (wasCorrect) {
                              updateQuestion(qIdx, { correct_answer: val.trim() });
                            }
                          }}
                          placeholder={`Option ${oIdx + 1}`}
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Expected Keyword / Model Answer (optional)
                  </label>
                  <input
                    type="text"
                    value={q.correct_answer}
                    onChange={(e) => updateQuestion(qIdx, { correct_answer: e.target.value })}
                    placeholder="Optional keyword match..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              )}

              <div>
                <input
                  type="text"
                  value={q.explanation}
                  onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
                  placeholder="Explanation shown to students after submission..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 pb-8">
        <button
          type="button"
          onClick={() => router.push("/dashboard")}
          className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={() => handleSubmit(false)}
          className="px-4 py-2 rounded-lg border border-indigo-200 bg-indigo-50 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
        >
          {isEditing ? "Save as Draft" : "Save Draft"}
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={() => handleSubmit(true)}
          className="px-5 py-2 rounded-lg bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm disabled:opacity-50"
        >
          {submitting
            ? "Saving..."
            : isEditing
            ? "Save Changes & Publish"
            : "Publish Task & Notify Class"}
        </button>
      </div>
    </div>
  );
}
