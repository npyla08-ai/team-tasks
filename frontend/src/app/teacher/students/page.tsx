"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, KeyRound, Pencil, Trash2, UserPlus, Users } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/apiClient";
import type { StudentAccount } from "@/lib/types";
import { useAuth } from "@/lib/useAuth";

export default function ManageStudentsPage() {
  const { profile, loading } = useAuth("teacher");
  const [students, setStudents] = useState<StudentAccount[]>([]);
  const [fetching, setFetching] = useState(true);

  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [email, setEmail] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [visiblePwIds, setVisiblePwIds] = useState<Record<string, boolean>>({});
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [newPasswordDraft, setNewPasswordDraft] = useState("");
  const [savingReset, setSavingReset] = useState(false);

  const [editTargetId, setEditTargetId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRoll, setEditRoll] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [tableError, setTableError] = useState<string | null>(null);

  const loadStudents = useCallback(async () => {
    setFetching(true);
    try {
      setStudents(await api.listStudentAccounts());
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (profile) {
      loadStudents();
    }
  }, [profile, loadStudents]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      await api.createStudentAccount({
        full_name: fullName.trim(),
        password,
        roll_number: rollNumber.trim() || undefined,
        email: email.trim() || undefined,
      });
      setFullName("");
      setPassword("");
      setRollNumber("");
      setEmail("");
      await loadStudents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create student");
    } finally {
      setCreating(false);
    }
  };

  const handleResetPassword = async (studentId: string) => {
    if (!newPasswordDraft.trim()) return;
    setSavingReset(true);
    setTableError(null);
    try {
      const updated = await api.resetStudentPassword(studentId, newPasswordDraft);
      setStudents((prev) => prev.map((s) => (s.id === studentId ? updated : s)));
      setResetTargetId(null);
      setNewPasswordDraft("");
    } catch (err) {
      setTableError(err instanceof Error ? err.message : "Failed to reset password");
    } finally {
      setSavingReset(false);
    }
  };

  const startEdit = (stu: StudentAccount) => {
    setTableError(null);
    setResetTargetId(null);
    setEditTargetId(stu.id);
    setEditName(stu.full_name);
    setEditEmail(stu.email);
    setEditRoll(stu.roll_number || "");
  };

  const handleSaveEdit = async (studentId: string) => {
    if (!editName.trim() || !editEmail.trim()) {
      setTableError("Name and email cannot be empty.");
      return;
    }
    setSavingEdit(true);
    setTableError(null);
    try {
      const updated = await api.updateStudentAccount(studentId, {
        full_name: editName.trim(),
        email: editEmail.trim(),
        roll_number: editRoll.trim(),
      });
      setStudents((prev) => prev.map((s) => (s.id === studentId ? updated : s)));
      setEditTargetId(null);
    } catch (err) {
      setTableError(err instanceof Error ? err.message : "Failed to update student details");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (stu: StudentAccount) => {
    if (!window.confirm(`Remove student account for ${stu.full_name}?`)) return;
    await api.deleteStudentAccount(stu.id);
    setStudents((prev) => prev.filter((s) => s.id !== stu.id));
  };

  if (loading || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading student manager...
      </div>
    );
  }

  return (
    <AppShell profile={profile}>
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Manage Student Accounts</h1>
            <p className="text-sm text-slate-500">
              Create student logins using names &amp; passwords, view saved passwords, or reset them anytime.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to Portal
          </Link>
        </div>

        {/* Create Student Form */}
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
        >
          <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
            <UserPlus className="h-4 w-4 text-indigo-600" /> Add New Student Account
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Student Name *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Riya Sharma"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Password *
              </label>
              <input
                type="text"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="e.g., riya2026"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Roll # (optional)
              </label>
              <input
                type="text"
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="e.g., CS-07"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email (auto if blank)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="riya@class.local"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              {creating ? "Creating..." : "Create Student Account"}
            </button>
          </div>
        </form>

        {/* Roster & Saved Passwords Table */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
              <Users className="h-4 w-4 text-indigo-600" />
              Student Roster &amp; Saved Passwords ({students.length})
            </div>
            <button
              type="button"
              onClick={() => {
                const allShown = students.every((s) => visiblePwIds[s.id]);
                const next: Record<string, boolean> = {};
                students.forEach((s) => {
                  next[s.id] = !allShown;
                });
                setVisiblePwIds(next);
              }}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Toggle All Passwords
            </button>
          </div>

          {tableError && (
            <div className="mx-6 mt-4 rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-800">
              {tableError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Roll #</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Login Email</th>
                  <th className="py-3 px-4">Saved Password</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {students.map((stu) => {
                  const shown = Boolean(visiblePwIds[stu.id]);
                  const isEditing = editTargetId === stu.id;
                  return (
                    <tr key={stu.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 text-slate-500">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editRoll}
                            onChange={(e) => setEditRoll(e.target.value)}
                            placeholder="Roll #"
                            className="w-24 rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-900"
                          />
                        ) : (
                          stu.roll_number || "—"
                        )}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            placeholder="Student name"
                            className="w-44 rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-900"
                          />
                        ) : (
                          <Link
                            href={`/teacher/students/${stu.id}`}
                            className="hover:text-indigo-600"
                          >
                            {stu.full_name}
                          </Link>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 text-xs">
                        {isEditing ? (
                          <input
                            type="email"
                            value={editEmail}
                            onChange={(e) => setEditEmail(e.target.value)}
                            placeholder="student@class.local"
                            className="w-52 rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-900"
                          />
                        ) : (
                          stu.email
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <code className="px-2 py-0.5 rounded bg-slate-100 text-xs font-mono text-slate-800">
                            {shown ? stu.password : "••••••••"}
                          </code>
                          <button
                            type="button"
                            onClick={() =>
                              setVisiblePwIds((prev) => ({ ...prev, [stu.id]: !shown }))
                            }
                            className="p-1 text-slate-400 hover:text-slate-700"
                            title={shown ? "Hide password" : "View password"}
                          >
                            {shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                        {resetTargetId === stu.id && (
                          <div className="mt-2 flex items-center gap-2">
                            <input
                              type="text"
                              value={newPasswordDraft}
                              onChange={(e) => setNewPasswordDraft(e.target.value)}
                              placeholder="New password..."
                              className="w-36 rounded-md border border-slate-300 px-2.5 py-1 text-xs"
                            />
                            <button
                              type="button"
                              disabled={savingReset}
                              onClick={() => handleResetPassword(stu.id)}
                              className="px-2.5 py-1 rounded bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setResetTargetId(null)}
                              className="px-2 py-1 rounded border border-slate-200 text-xs text-slate-600"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-3">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                disabled={savingEdit}
                                onClick={() => handleSaveEdit(stu.id)}
                                className="px-2.5 py-1 rounded bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
                              >
                                {savingEdit ? "Saving..." : "Save"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditTargetId(null)}
                                className="px-2 py-1 rounded border border-slate-200 text-xs text-slate-600 hover:bg-slate-100"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEdit(stu)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-indigo-700"
                              >
                                <Pencil className="h-3.5 w-3.5" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditTargetId(null);
                                  setResetTargetId(stu.id);
                                  setNewPasswordDraft("");
                                }}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                              >
                                <KeyRound className="h-3.5 w-3.5" /> Reset Password
                              </button>
                              <Link
                                href={`/teacher/students/${stu.id}`}
                                className="text-xs font-medium text-slate-600 hover:text-slate-900"
                              >
                                Record
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleDelete(stu)}
                                className="p-1 text-slate-400 hover:text-rose-600"
                                title="Delete student"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!fetching && students.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No students created yet. Add your first student above.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
