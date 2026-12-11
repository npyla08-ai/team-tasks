"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Award, CheckCircle2, Flame, Medal, Search, Trophy, Users } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/apiClient";
import type { ClassProgressBoard, PeerTopicCell } from "@/lib/types";
import { useAuth } from "@/lib/useAuth";

function peerCellBadge(cell: PeerTopicCell | undefined) {
  if (!cell) {
    return { cls: "bg-slate-100 text-slate-500 border-slate-200", label: "—" };
  }
  if (cell.status === "completed" || cell.status === "completed_late") {
    const score = cell.quiz_max_score > 0 ? `${cell.quiz_score}/${cell.quiz_max_score}` : "Done";
    if (cell.mastery_tier === "green") {
      return { cls: "bg-emerald-100 text-emerald-900 border-emerald-200", label: `✓ ${score}` };
    }
    if (cell.mastery_tier === "yellow") {
      return { cls: "bg-amber-100 text-amber-900 border-amber-200", label: `✓ ${score}` };
    }
    return { cls: "bg-rose-100 text-rose-900 border-rose-200", label: `✓ ${score}` };
  }
  if (cell.status === "in_progress") {
    return { cls: "bg-sky-100 text-sky-800 border-sky-200", label: "In Prog" };
  }
  if (cell.status === "missed") {
    return { cls: "bg-rose-50 text-rose-700 border-rose-200", label: "Missed" };
  }
  return { cls: "bg-slate-100 text-slate-500 border-slate-200", label: "Pending" };
}

function rankBadge(rank: number) {
  if (rank === 1) return "🥇 #1";
  if (rank === 2) return "🥈 #2";
  if (rank === 3) return "🥉 #3";
  return `#${rank}`;
}

export default function ClassProgressPage() {
  const { profile, loading, authError } = useAuth();
  const [board, setBoard] = useState<ClassProgressBoard | null>(null);
  const [fetching, setFetching] = useState(true);
  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setFetching(true);
    api
      .getClassProgress()
      .then(setBoard)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load class progress"))
      .finally(() => setFetching(false));
  }, [profile]);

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
        Loading class progress...
      </div>
    );
  }

  const uniqueBatches = Array.from(
    new Map(
      (board?.students ?? [])
        .filter((s) => s.batch_id && s.batch_name)
        .map((s) => [s.batch_id as string, s.batch_name as string])
    ).entries()
  );

  const query = search.trim().toLowerCase();
  const visibleStudents = (board?.students ?? []).filter((s) => {
    if (batchFilter === "unassigned" && s.batch_id) return false;
    if (batchFilter !== "all" && batchFilter !== "unassigned" && s.batch_id !== batchFilter) {
      return false;
    }
    if (!query) return true;
    return (
      s.full_name.toLowerCase().includes(query) ||
      (s.roll_number || "").toLowerCase().includes(query) ||
      (s.batch_name || "").toLowerCase().includes(query)
    );
  });

  return (
    <AppShell profile={profile}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
              <Trophy className="h-6 w-6 text-amber-500" />
              Class Progress &amp; Leaderboard
            </h1>
            <p className="text-sm text-slate-500">
              See how the whole class is progressing through daily topics and stay motivated together.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to Dashboard
          </Link>
        </div>

        {error && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {fetching && !board ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading class leaderboard...</div>
        ) : board ? (
          <>
            {/* Summary Cards */}
            <div className="grid grid-cols-4 gap-4">
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  {profile.role === "student" ? "Your Class Rank" : "Total Students"}{" "}
                  <Medal className="h-4 w-4 text-amber-500" />
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {profile.role === "student"
                    ? board.my_rank
                      ? `#${board.my_rank} of ${board.students.length}`
                      : "—"
                    : board.students.length}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">Ranked by completion &amp; streak</div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  Class Avg Completion <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {board.class_avg_completion}%
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Across {board.topics.length} published topics
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  Class Avg Quiz Score <Award className="h-4 w-4 text-indigo-600" />
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {board.class_avg_quiz_pct}%
                </div>
                <div className="text-xs text-slate-500 mt-0.5">Average understanding mastery</div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  Highest Streak <Flame className="h-4 w-4 text-amber-500" />
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-1">{board.top_streak}</div>
                <div className="text-xs text-slate-500 mt-0.5">Consecutive topics completed</div>
              </div>
            </div>

            {/* Leaderboard Table */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
                  <Users className="h-4 w-4 text-indigo-600" />
                  All Students Progress ({board.students.length})
                </div>

                <div className="flex items-center gap-2.5">
                  {uniqueBatches.length > 0 && (
                    <select
                      value={batchFilter}
                      onChange={(e) => setBatchFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="all">All Batches</option>
                      {uniqueBatches.map(([bid, bname]) => (
                        <option key={bid} value={bid}>
                          {bname}
                        </option>
                      ))}
                      <option value="unassigned">Outside Batch</option>
                    </select>
                  )}
                  <div className="relative w-64">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Find classmate by name or roll #..."
                      className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4 w-20">Rank</th>
                      <th className="sticky left-0 z-10 bg-slate-50 py-3 px-4 min-w-[200px] border-r border-slate-200">
                        Student
                      </th>
                      <th className="py-3 px-4 min-w-[170px]">Progress</th>
                      <th className="py-3 px-3 text-center whitespace-nowrap">Streak</th>
                      <th className="py-3 px-3 text-center whitespace-nowrap border-r border-slate-200">
                        Avg Quiz
                      </th>
                      {board.topics.map((t) => (
                        <th key={t.topic_id} className="py-3 px-3 min-w-[140px]">
                          <Link href={`/topics/${t.topic_id}`} className="hover:text-indigo-600 block">
                            <div className="truncate max-w-[145px] text-slate-900">{t.title}</div>
                            <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                              {t.completed_count}/{t.total_students} done
                            </div>
                          </Link>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {visibleStudents.map((row) => (
                      <tr
                        key={row.student_id}
                        className={row.is_me ? "bg-indigo-50/60" : "hover:bg-slate-50/70"}
                      >
                        <td className="py-3 px-4 font-bold text-slate-700 whitespace-nowrap">
                          {rankBadge(row.rank)}
                        </td>
                        <td
                          className={`sticky left-0 z-10 py-3 px-4 border-r border-slate-200 ${
                            row.is_me ? "bg-indigo-50/95" : "bg-white"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{row.full_name}</span>
                            {row.is_me && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold uppercase">
                                You
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            {row.roll_number && (
                              <span className="text-xs text-slate-500">{row.roll_number}</span>
                            )}
                            {row.batch_name && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                                {row.batch_name}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
                            <span>
                              {row.completed_count}/{row.total_topics} topics
                            </span>
                            <span>{row.completion_rate}%</span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.completion_rate >= 80
                                  ? "bg-emerald-500"
                                  : row.completion_rate >= 50
                                  ? "bg-amber-400"
                                  : "bg-indigo-500"
                              }`}
                              style={{ width: `${Math.min(100, row.completion_rate)}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center font-semibold text-amber-600 whitespace-nowrap">
                          🔥 {row.current_streak}
                        </td>
                        <td className="py-3 px-3 text-center font-semibold text-slate-800 border-r border-slate-200">
                          {row.average_quiz_pct}%
                        </td>
                        {board.topics.map((t) => {
                          const cell = row.topic_statuses[t.topic_id];
                          const badge = peerCellBadge(cell);
                          return (
                            <td key={t.topic_id} className="py-2.5 px-3">
                              <span
                                className={`inline-flex items-center px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                    {visibleStudents.length === 0 && (
                      <tr>
                        <td
                          colSpan={5 + board.topics.length}
                          className="py-10 text-center text-slate-500"
                        >
                          No students found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
