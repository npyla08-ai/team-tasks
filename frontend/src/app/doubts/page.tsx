"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  HelpCircle,
  MessageSquarePlus,
  Search,
  Send,
  Trash2,
  User,
} from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/apiClient";
import type { ClassDoubt, TopicSummary } from "@/lib/types";
import { useAuth } from "@/lib/useAuth";

export default function DoubtsBoardPage() {
  const { profile, loading, authError } = useAuth();
  const [doubts, setDoubts] = useState<ClassDoubt[]>([]);
  const [topics, setTopics] = useState<TopicSummary[]>([]);
  const [fetching, setFetching] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [filterTab, setFilterTab] = useState<"all" | "open" | "resolved" | "mine">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Student ask doubt form
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  const [topicId, setTopicId] = useState("");
  const [posting, setPosting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Teacher explain state
  const [explainTargetId, setExplainTargetId] = useState<string | null>(null);
  const [explanationDraft, setExplanationDraft] = useState("");
  const [savingExplain, setSavingExplain] = useState(false);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setFetching(true);
    setLoadError(null);
    try {
      const [doubtsData, topicsData] = await Promise.all([
        api.listDoubts(),
        api.listTopics(),
      ]);
      setDoubts(doubtsData);
      setTopics(topicsData);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load class doubts");
    } finally {
      setFetching(false);
    }
  }, [profile]);

  useEffect(() => {
    if (profile) {
      if (profile.role === "teacher") {
        setFilterTab("open");
      }
      loadData();
    }
  }, [profile, loadData]);

  const handlePostDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim() || !question.trim()) {
      setFormError("Please enter both a short question title and details.");
      return;
    }
    setPosting(true);
    try {
      const created = await api.createDoubt({
        title: title.trim(),
        question: question.trim(),
        topic_id: topicId || null,
      });
      setDoubts((prev) => [created, ...prev]);
      setTitle("");
      setQuestion("");
      setTopicId("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to post doubt");
    } finally {
      setPosting(false);
    }
  };

  const handleSaveExplanation = async (doubtId: string) => {
    if (!explanationDraft.trim()) return;
    setSavingExplain(true);
    try {
      const updated = await api.explainDoubt(doubtId, {
        teacher_explanation: explanationDraft.trim(),
        is_resolved: true,
      });
      setDoubts((prev) => prev.map((d) => (d.id === doubtId ? updated : d)));
      setExplainTargetId(null);
      setExplanationDraft("");
    } finally {
      setSavingExplain(false);
    }
  };

  const handleDelete = async (doubt: ClassDoubt) => {
    if (!window.confirm(`Delete question "${doubt.title}"?`)) return;
    await api.deleteDoubt(doubt.id);
    setDoubts((prev) => prev.filter((d) => d.id !== doubt.id));
  };

  if (authError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-sm text-rose-700">
        {authError}
      </div>
    );
  }

  if (loading || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading doubts board...
      </div>
    );
  }

  const openCount = doubts.filter((d) => !d.is_resolved).length;
  const resolvedCount = doubts.filter((d) => d.is_resolved).length;

  const filteredDoubts = doubts.filter((d) => {
    if (filterTab === "open" && d.is_resolved) return false;
    if (filterTab === "resolved" && !d.is_resolved) return false;
    if (filterTab === "mine" && d.student_id !== profile.id) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      d.title.toLowerCase().includes(q) ||
      d.question.toLowerCase().includes(q) ||
      d.student_name.toLowerCase().includes(q) ||
      (d.topic_title || "").toLowerCase().includes(q)
    );
  });

  return (
    <AppShell profile={profile}>
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Class Doubts &amp; Q&amp;A Board</h1>
            <p className="text-sm text-slate-500">
              {profile.role === "teacher"
                ? "Review questions posted while you were away, identify who asked, and post explanations."
                : "Post any doubt right away so you don't forget it. Everyone in class can see questions and learn together."}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <span className="px-3 py-1.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
              {openCount} Waiting for Professor
            </span>
            <span className="px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200">
              {resolvedCount} Explained
            </span>
          </div>
        </div>

        {/* Student Ask Doubt Form */}
        {profile.role === "student" && (
          <form
            onSubmit={handlePostDoubt}
            className="bg-white rounded-xl border border-indigo-200 p-6 space-y-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
                <MessageSquarePlus className="h-5 w-5 text-indigo-600" />
                Ask a Doubt / Question
              </div>
              <span className="text-xs text-slate-500">
                Posted as <strong className="text-slate-800">{profile.full_name}</strong>
              </span>
            </div>

            {formError && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-800">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-12 gap-3">
              <div className="col-span-8">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Question Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Why does binary search take O(log N) stack space?"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="col-span-4">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Related Topic (optional)
                </label>
                <select
                  value={topicId}
                  onChange={(e) => setTopicId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">General Class Doubt</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Describe Your Doubt *
              </label>
              <textarea
                rows={3}
                required
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Write your full question or where you got stuck so classmates can think about it and the professor can explain it..."
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={posting}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {posting ? "Posting..." : "Post Question to Class Board"}
              </button>
            </div>
          </form>
        )}

        {/* Filters & Search */}
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {profile.role === "teacher" && (
              <button
                type="button"
                onClick={() => setFilterTab("open")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  filterTab === "open"
                    ? "bg-amber-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Needs Explanation ({openCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilterTab("all")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                filterTab === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              All Class Doubts ({doubts.length})
            </button>
            {profile.role === "student" && (
              <button
                type="button"
                onClick={() => setFilterTab("open")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  filterTab === "open"
                    ? "bg-amber-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Waiting for Professor ({openCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilterTab("resolved")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                filterTab === "resolved"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Explained ({resolvedCount})
            </button>
            {profile.role === "student" && (
              <button
                type="button"
                onClick={() => setFilterTab("mine")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  filterTab === "mine"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                My Doubts
              </button>
            )}
          </div>

          <div className="relative w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student, topic, question..."
              className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        {/* Doubts List */}
        {loadError && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
            {loadError}
          </div>
        )}
        {fetching ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading class doubts...</div>
        ) : filteredDoubts.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            No doubts match this filter yet.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredDoubts.map((d) => {
              const canDelete = profile.role === "teacher" || d.student_id === profile.id;
              return (
                <div
                  key={d.id}
                  className={`bg-white rounded-xl border p-5 space-y-3 ${
                    d.is_resolved ? "border-slate-200" : "border-amber-300 shadow-sm"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full">
                          <User className="h-3 w-3" />
                          {d.student_name}
                          {d.student_roll_number ? ` (${d.student_roll_number})` : ""}
                        </span>
                        {d.topic_title && (
                          <span className="text-xs font-medium text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-full">
                            {d.topic_title}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                            d.is_resolved
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {d.is_resolved ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Explained
                            </>
                          ) : (
                            <>
                              <Clock className="h-3.5 w-3.5" /> Waiting for Professor
                            </>
                          )}
                        </span>
                      </div>
                      <h2 className="text-base font-bold text-slate-900 pt-1">{d.title}</h2>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-400">
                      <span>{new Date(d.created_at).toLocaleString()}</span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(d)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Delete question"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {d.question}
                  </p>

                  {/* Teacher Explanation Box */}
                  {d.teacher_explanation && explainTargetId !== d.id && (
                    <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-4 space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold text-emerald-900">
                        <span>
                          Professor Explanation
                          {d.answered_by_name ? ` — ${d.answered_by_name}` : ""}
                        </span>
                        {d.answered_at && (
                          <span className="font-normal text-emerald-700">
                            {new Date(d.answered_at).toLocaleString()}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-emerald-950 whitespace-pre-wrap leading-relaxed">
                        {d.teacher_explanation}
                      </p>
                    </div>
                  )}

                  {/* Teacher Action / Editor */}
                  {profile.role === "teacher" && (
                    <div className="pt-1">
                      {explainTargetId === d.id ? (
                        <div className="space-y-2.5 bg-slate-50 rounded-lg border border-slate-200 p-4">
                          <label className="block text-xs font-semibold text-slate-700">
                            Write explanation for {d.student_name} &amp; the class:
                          </label>
                          <textarea
                            rows={3}
                            value={explanationDraft}
                            onChange={(e) => setExplanationDraft(e.target.value)}
                            placeholder="Explain the concept clearly..."
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={savingExplain}
                              onClick={() => handleSaveExplanation(d.id)}
                              className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
                            >
                              {savingExplain
                                ? "Saving..."
                                : "Save Explanation & Notify Student"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setExplainTargetId(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-100"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setExplainTargetId(d.id);
                            setExplanationDraft(d.teacher_explanation || "");
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          <HelpCircle className="h-3.5 w-3.5" />
                          {d.teacher_explanation ? "Edit Explanation" : "Explain & Answer Student"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
