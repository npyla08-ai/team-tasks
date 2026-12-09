"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, GraduationCap, ShieldCheck } from "lucide-react";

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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DEV_MODE !== "false") {
      api
        .listDemoAccounts()
        .then(setDemoAccounts)
        .catch(() => {});
    }
  }, []);

  const handleQuickDemoLogin = async (acc: DemoAccount) => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.login({
        identifier: acc.email,
        password: acc.password,
        role: acc.role,
      });
      setStoredToken(res.access_token);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (roleTab === "teacher" && teacherRegisterMode) {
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
        role: roleTab,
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
              Students sign in with the name &amp; password created by their teacher. Teachers
              manage daily tasks, exit quizzes, student passwords, and progress records.
            </p>
          </div>

          {demoAccounts.length > 0 && (
            <div className="mt-8 pt-6 border-t border-slate-800 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Demo Accounts (Click to Sign In)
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
                        pw: <span className="text-slate-200">{acc.password}</span>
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

        {/* Right Student / Teacher Login Form */}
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
              ? "Student Sign In"
              : teacherRegisterMode
              ? "Register New Teacher"
              : "Teacher Sign In"}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            {roleTab === "student"
              ? "Enter your full name (or roll # / email) and the password given by your teacher."
              : teacherRegisterMode
              ? "Create a teacher account using the teacher invite code."
              : "Sign in to manage topics, quizzes, and student accounts."}
          </p>

          {error && (
            <div className="mb-4 rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {roleTab === "teacher" && teacherRegisterMode ? (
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
                  {roleTab === "student" ? "Student Name, Roll #, or Email" : "Teacher Name or Email"}
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={roleTab === "student" ? "e.g., Aarav Patel or CS-01" : "teacher@class.local"}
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
                : roleTab === "teacher" && teacherRegisterMode
                ? "Create Teacher Account"
                : `Sign In as ${roleTab === "student" ? "Student" : "Teacher"}`}
            </button>
          </form>

          {roleTab === "teacher" && (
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
          )}
        </div>
      </div>
    </div>
  );
}
