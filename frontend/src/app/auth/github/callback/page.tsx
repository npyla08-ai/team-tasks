"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Clock, Github, GraduationCap, Loader2, XCircle } from "lucide-react";

import { api, setStoredToken } from "@/lib/apiClient";
import type { StudentSignupRequest } from "@/lib/types";

function GitHubCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const handledRef = useRef(false);

  const [status, setStatus] = useState<"loading" | "pending" | "rejected" | "error">("loading");
  const [requestInfo, setRequestInfo] = useState<StudentSignupRequest | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>("");

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    const oauthError = searchParams.get("error");
    if (oauthError) {
      setStatus("error");
      setErrorMessage(searchParams.get("error_description") || `GitHub login cancelled: ${oauthError}`);
      return;
    }

    const code = searchParams.get("code");
    const state = searchParams.get("state");
    if (!code || !state) {
      setStatus("error");
      setErrorMessage("Missing authorization code or state from GitHub.");
      return;
    }

    const redirectUri = `${window.location.origin}/auth/github/callback`;
    api
      .githubCallback({ code, state, redirect_uri: redirectUri })
      .then((res) => {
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
          setStatus("pending");
          return;
        }
        if (res.status === "rejected") {
          setRequestInfo(res.request);
          setStatus("rejected");
          return;
        }
        setStatus("error");
        setErrorMessage("Unexpected response from authentication server.");
      })
      .catch((err) => {
        setStatus("error");
        setErrorMessage(err instanceof Error ? err.message : "GitHub authentication failed.");
      });
  }, [router, searchParams]);

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-5">
        <div className="mx-auto h-12 w-12 rounded-xl bg-slate-900 text-white flex items-center justify-center">
          <GraduationCap className="h-6 w-6" />
        </div>

        {status === "loading" && (
          <>
            <div className="flex items-center justify-center gap-2 text-slate-900 font-bold text-lg">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
              Connecting your GitHub account...
            </div>
            <p className="text-sm text-slate-500">
              Verifying your GitHub credentials and checking class enrollment.
            </p>
          </>
        )}

        {status === "pending" && (
          <>
            <div className="mx-auto h-12 w-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
              <Clock className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Approval Request Sent</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Your request to join ClassTrack has been sent to the teacher portal. Once your teacher
              accepts it, you can sign in directly with GitHub.
            </p>
            {requestInfo && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-left text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                  <Github className="h-4 w-4" /> @{requestInfo.github_username}
                </div>
                <div className="text-slate-600">
                  <span className="font-medium">Email:</span> {requestInfo.github_email}
                </div>
                <div className="text-slate-600">
                  <span className="font-medium">GitHub ID:</span> {requestInfo.github_id}
                </div>
              </div>
            )}
            <Link
              href="/login"
              className="inline-block w-full py-2.5 px-4 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
            >
              Back to Login
            </Link>
          </>
        )}

        {status === "rejected" && (
          <>
            <div className="mx-auto h-12 w-12 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center">
              <XCircle className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Request Declined</h1>
            <p className="text-sm text-slate-600">
              Your join request for{" "}
              <strong>@{requestInfo?.github_username || "your GitHub account"}</strong> was declined
              by the teacher. Please contact your teacher if this was a mistake.
            </p>
            <Link
              href="/login"
              className="inline-block w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Back to Login
            </Link>
          </>
        )}

        {status === "error" && (
          <>
            <div className="mx-auto h-12 w-12 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">GitHub Sign-In Failed</h1>
            <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
              {errorMessage}
            </p>
            <Link
              href="/login"
              className="inline-block w-full py-2.5 px-4 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
            >
              Try Again
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function GitHubCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
          Completing GitHub sign-in...
        </div>
      }
    >
      <GitHubCallbackContent />
    </Suspense>
  );
}
