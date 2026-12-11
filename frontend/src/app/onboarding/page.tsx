"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Github, GraduationCap, UserCheck } from "lucide-react";

import { api } from "@/lib/apiClient";
import { useAuth } from "@/lib/useAuth";

export default function OnboardingPage() {
  const router = useRouter();
  const { profile, loading } = useAuth();
  const [fullName, setFullName] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || profile.github_username || "");
      setRollNumber(profile.roll_number || "");
    }
  }, [profile]);

  if (loading || !profile) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Loading your profile...
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (fullName.trim().length < 2) {
      setError("Please enter a name of at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      await api.updateMyProfile({
        full_name: fullName.trim(),
        roll_number: rollNumber.trim(),
      });
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save your name");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
            <GraduationCap className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Welcome to ClassTrack!</h1>
            <p className="text-xs text-slate-500">
              Choose the name you want shown across the class and teacher portal.
            </p>
          </div>
        </div>

        {profile.github_username && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-center justify-between text-xs text-emerald-900">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>
                Approved via GitHub <strong>@{profile.github_username}</strong> (
                {profile.github_email || profile.email})
              </span>
            </div>
            <Github className="h-4 w-4 text-emerald-700 shrink-0" />
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Your Display Name / Username *
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={200}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Aarav Patel"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              This name appears on your daily topics, class leaderboard, doubts board, and teacher
              records.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Roll Number (optional)
            </label>
            <input
              type="text"
              maxLength={50}
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value)}
              placeholder="e.g., CS-15"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <UserCheck className="h-4 w-4" />
            {saving ? "Saving..." : "Save Name & Enter Class"}
          </button>
        </form>
      </div>
    </div>
  );
}
