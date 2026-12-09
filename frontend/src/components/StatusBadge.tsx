import React from "react";
import type { ConfidenceType, MasteryTier, ProgressStatus } from "@/lib/types";

export function StatusBadge({
  status,
  isOverdue24h = false,
}: {
  status: ProgressStatus;
  isOverdue24h?: boolean;
}) {
  if (isOverdue24h && (status === "not_started" || status === "in_progress")) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-amber-100 text-amber-900 border-amber-300">
        Pending (&gt;24h)
      </span>
    );
  }

  const styles: Record<ProgressStatus, string> = {
    completed: "bg-emerald-100 text-emerald-800 border-emerald-200",
    completed_late: "bg-amber-100 text-amber-800 border-amber-200",
    in_progress: "bg-sky-100 text-sky-800 border-sky-200",
    not_started: "bg-slate-100 text-slate-600 border-slate-200",
    missed: "bg-rose-100 text-rose-800 border-rose-200",
  };
  const labels: Record<ProgressStatus, string> = {
    completed: "Completed",
    completed_late: "Completed Late",
    in_progress: "In Progress",
    not_started: "Pending",
    missed: "Missed Cutoff",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

export function ConfidenceBadge({ confidence }: { confidence: ConfidenceType | null }) {
  if (!confidence) return <span className="text-xs text-slate-400">—</span>;
  const styles: Record<ConfidenceType, string> = {
    got_it: "bg-emerald-50 text-emerald-700 border-emerald-200",
    need_review: "bg-amber-50 text-amber-700 border-amber-200",
    stuck: "bg-rose-50 text-rose-700 border-rose-200 font-semibold",
  };
  const labels: Record<ConfidenceType, string> = {
    got_it: "Got it",
    need_review: "Need review",
    stuck: "Stuck / Need help",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs border ${styles[confidence]}`}
    >
      {labels[confidence]}
    </span>
  );
}

export function MasteryDot({ tier }: { tier: MasteryTier }) {
  const colors: Record<MasteryTier, string> = {
    green: "bg-emerald-500",
    yellow: "bg-amber-400",
    red: "bg-rose-500",
    pending: "bg-slate-300",
  };
  return <span className={`inline-block h-2.5 w-2.5 rounded-full ${colors[tier]}`} />;
}
