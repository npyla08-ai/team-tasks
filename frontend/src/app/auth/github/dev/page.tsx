"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Clock, Github, Info, XCircle } from "lucide-react";

import { api, setStoredToken } from "@/lib/apiClient";
import type { StudentSignupRequest } from "@/lib/types";

function DevGitHubSimulatorContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const state = searchParams.get("state") || "";
  const redirectUri =
    searchParams.get("redirect_uri") ||
    (typeof window !== "undefined" ? `${window.location.origin}/auth/github/callback` : "");

  const [githubUsername, setGithubUsername] = useState("riya-dev");
  const [githubEmail, setGithubEmail] = useState("riya.dev@github.local");
  const [githubId, setGithubId] = useState("90001001");
  const [githubName, setGithubName] = useState("Riya Sharma");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultStatus, setResultStatus] = useState<"idle" | "pending" | "rejected">("idle");
  const [requestInfo, setRequestInfo] = useState<StudentSignupRequest | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.githubDevSimulate({
        github_id: githubId.trim(),
        github_username: githubUsername.trim(),
        github_email: githubEmail.trim(),
        github_name: githubName.trim(),
        state,
        redirect_uri: redirectUri,
      });
      if (res.status === "authenticated" && res.access_token && res.profile) {
        setStoredToken(res.access_token);
        if (res.profile.needs_name_setup) {
          router.replace("/onboarding");
        } else {
          router.replace("/dashboard");
        }
        return;
      }
      if (res.status === "pending_approval") {
        setRequestInfo(res.request);
        setResultStatus("pending");
        return;
      }
      if (res.status === "rejected") {
        setRequestInfo(res.request);
        setResultStatus("rejected");
        return;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulated GitHub login failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 space-y-5">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-slate-900 text-white flex items-center justify-center">
            <Github className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Dev Mode: GitHub OAuth Simulator
            </h1>
            <p className="text-xs text-slate-500">
              Test student GitHub signup, teacher approval, and username setup locally.
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3.5 text-xs text-indigo-900 flex items-start gap-2.5">
          <Info className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
          <div>
            <strong>Why you see this:</strong> <code>GITHUB_CLIENT_ID</code> and{" "}
            <code>GITHUB_CLIENT_SECRET</code> are not set in <code>backend/.env</code> yet. Once
            you add your GitHub OAuth App credentials, this button automatically redirects to real{" "}
            <code>github.com</code>.
          </div>
        </div>

        {resultStatus === "pending" && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-5 text-center space-y-3">
            <Clock className="h-7 w-7 text-amber-600 mx-auto" />
            <h2 className="text-base font-bold text-slate-900">Approval Request Sent</h2>
            <p className="text-xs text-slate-700 leading-relaxed">
              Join request for <strong>@{requestInfo?.github_username}</strong> (
              {requestInfo?.github_email}, ID: {requestInfo?.github_id}) is now waiting in the{" "}
              <strong>Teacher Portal &rarr; Manage Students</strong>. Accept it as teacher, then
              continue with the same GitHub details here!
            </p>
            <Link
              href="/login"
              className="inline-block px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
            >
              Back to Login (Sign in as Teacher to Approve)
            </Link>
          </div>
        )}

        {resultStatus === "rejected" && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-5 text-center space-y-3">
            <XCircle className="h-7 w-7 text-rose-600 mx-auto" />
            <h2 className="text-base font-bold text-slate-900">Request Declined</h2>
            <p className="text-xs text-rose-800">
              The join request for @{requestInfo?.github_username} was declined by the teacher.
            </p>
            <Link
              href="/login"
              className="inline-block px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
            >
              Back to Login
            </Link>
          </div>
        )}

        {resultStatus === "idle" && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-800">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  GitHub Username *
                </label>
                <input
                  type="text"
                  required
                  value={githubUsername}
                  onChange={(e) => setGithubUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  GitHub ID *
                </label>
                <input
                  type="text"
                  required
                  value={githubId}
                  onChange={(e) => setGithubId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                GitHub Email *
              </label>
              <input
                type="email"
                required
                value={githubEmail}
                onChange={(e) => setGithubEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                GitHub Profile Name
              </label>
              <input
                type="text"
                value={githubName}
                onChange={(e) => setGithubName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex items-center gap-3 pt-1">
              <Link
                href="/login"
                className="px-4 py-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-2.5 px-4 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Github className="h-4 w-4" />
                {submitting ? "Submitting..." : "Continue with Simulated GitHub"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function DevGitHubSimulatorPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
          Loading GitHub simulator...
        </div>
      }
    >
      <DevGitHubSimulatorContent />
    </Suspense>
  );
}
