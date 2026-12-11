"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Github, GraduationCap, ShieldCheck } from "lucide-react";

import { api, setStoredToken } from "@/lib/apiClient";
import type { DemoAccount, RoleType } from "@/lib/types";

export default function LoginPage() {
  const router = useRouter();
  const [roleTab, setRoleTab] = useState<RoleType>("student");
  const [teacherRegisterMode, setTeacherRegisterMode] = useState(false);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteCode, setInviteCode] = useState(
    process.env.NEXT_PUBLIC_DEV_MODE === "false" ? "" : "TEACH-2026"
  );

  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [githubLoading, setGithubLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DEV_MODE !== "false") {
      api
        .listDemoAccounts()
        .then(setDemoAccounts)
        .catch(() => {});
    }
  }, []);

  const handleGitHubContinue = async () => {
    setError(null);
    setGithubLoading(true);
    try {
      const redirectUri = `${window.location.origin}/auth/github/callback`;
      const { url } = await api.getGitHubAuthUrl(redirectUri);
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start GitHub login");
      setGithubLoading(false);
    }
  };

  const handleQuickDemoLogin = async (acc: DemoAccount) => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.devDemoLogin({
        identifier: acc.email,
        password: acc.password || "demo",
        role: acc.role,
      });
      setStoredToken(res.access_token);
      if (res.profile.role === "student" && res.profile.needs_name_setup) {
        router.push("/onboarding");
      } else {
        router.push("/dashboard");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (teacherRegisterMode) {
        const res = await api.registerTeacher({
          full_name: fullName,
          email,
          password,
          invite_code: inviteCode,
        });
        setStoredToken(res.access_token);
        router.push("/dashboard");
        return;
      }

      const res = await api.login({
        identifier,
        password,
        role: "teacher",
      });
      setStoredToken(res.access_token);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-4xl w-full grid grid-cols-12 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Left Brand & Demo Credentials Panel */}
        <div className="col-span-5 bg-slate-900 text-white p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="h-10 w-10 rounded-xl bg-indigo-500 flex items-center justify-center">
                <GraduationCap className="h-6 w-6 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold">ClassTrack</h1>
                <p className="text-xs text-slate-400">Daily Progress &amp; Mastery</p>
              </div>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Students sign up and log in with their GitHub account. First-time student signups
              send an approval request to the teacher portal—once accepted, you choose your display
              name and jump straight in.
            </p>
          </div>

          {demoAccounts.length > 0 && (
            <div className="mt-8 pt-6 border-t border-slate-800 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Dev Demo Accounts (1-Click Sign In)
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickDemoLogin(acc)}
                    className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {acc.full_name}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {acc.email}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded shrink-0 ${
                        acc.role === "teacher"
                          ? "bg-purple-500/20 text-purple-300"
                          : "bg-sky-500/20 text-sky-300"
                      }`}
                    >
                      {acc.role}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Student (GitHub-Only) / Teacher Login Panel */}
        <div className="col-span-7 p-8">
          <div className="flex items-center gap-2 mb-6 bg-slate-100 p-1 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => {
                setRoleTab("student");
                setTeacherRegisterMode(false);
                setError(null);
              }}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5 ${
                roleTab === "student" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
              }`}
            >
              <BookOpen className="h-4 w-4" /> Student Login
            </button>
            <button
              type="button"
              onClick={() => {
                setRoleTab("teacher");
                setError(null);
              }}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5 ${
                roleTab === "teacher" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
              }`}
            >
              <ShieldCheck className="h-4 w-4" /> Teacher Login
            </button>
          </div>

          <h2 className="text-xl font-bold text-slate-900 mb-1">
            {roleTab === "student"
              ? "Student Sign In with GitHub"
              : teacherRegisterMode
              ? "Register New Teacher"
              : "Teacher Sign In"}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            {roleTab === "student"
              ? "Continue with your GitHub account to sign in or request access for the first time."
              : teacherRegisterMode
              ? "Create a teacher account using the teacher invite code."
              : "Sign in to manage topics, quizzes, and approve student GitHub requests."}
          </p>

          {error && (
            <div className="mb-4 rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-800">
              {error}
            </div>
          )}

          {roleTab === "student" ? (
            <div className="space-y-5">
              <button
                type="button"
                disabled={githubLoading}
                onClick={handleGitHubContinue}
                className="w-full py-3 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 flex items-center justify-center gap-2.5 shadow-sm transition-colors"
              >
                <Github className="h-5 w-5" />
                {githubLoading ? "Redirecting to GitHub..." : "Continue with GitHub"}
              </button>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs text-slate-600">
                <div className="font-semibold text-slate-800">How student access works:</div>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>
                    <strong>First time:</strong> Click <em>Continue with GitHub</em>. A join request
                    with your GitHub email &amp; ID is sent to your teacher.
                  </li>
                  <li>
                    <strong>Teacher approval:</strong> Once your teacher accepts your request, your
                    account is activated.
                  </li>
                  <li>
                    <strong>Next times:</strong> Simply click <em>Continue with GitHub</em> to sign
                    in with your GitHub credentials. On your first login, you&apos;ll choose your
                    display name for the class!
                  </li>
                </ol>
              </div>
            </div>
          ) : (
            <>
              <form onSubmit={handleTeacherSubmit} className="space-y-4">
                {teacherRegisterMode ? (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Prof. Maya Rao"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="teacher@school.edu"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Teacher Invite Code
                      </label>
                      <input
                        type="text"
                        required
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Teacher Name or Email
                    </label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="teacher@class.local"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {loading
                    ? "Signing in..."
                    : teacherRegisterMode
                    ? "Create Teacher Account"
                    : "Sign In as Teacher"}
                </button>
              </form>

              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setTeacherRegisterMode((m) => !m);
                    setError(null);
                  }}
                  className="text-xs font-medium text-indigo-600 hover:underline"
                >
                  {teacherRegisterMode
                    ? "Already have a teacher account? Sign in"
                    : "New teacher? Register with invite code"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
