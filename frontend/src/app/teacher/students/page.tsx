"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Github,
  Pencil,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/apiClient";
import type { StudentAccount, StudentSignupRequest } from "@/lib/types";
import { useAuth } from "@/lib/useAuth";

export default function ManageStudentsPage() {
  const { profile, loading } = useAuth("teacher");
  const [students, setStudents] = useState<StudentAccount[]>([]);
  const [requests, setRequests] = useState<StudentSignupRequest[]>([]);
  const [fetching, setFetching] = useState(true);

  const [rollDrafts, setRollDrafts] = useState<Record<string, string>>({});
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const [reqError, setReqError] = useState<string | null>(null);

  const [editTargetId, setEditTargetId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRoll, setEditRoll] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [tableError, setTableError] = useState<string | null>(null);
  const [cleaningUnlinked, setCleaningUnlinked] = useState(false);

  const loadData = useCallback(async () => {
    setFetching(true);
    try {
      const [stuList, reqList] = await Promise.all([
        api.listStudentAccounts(),
        api.listSignupRequests(),
      ]);
      setStudents(stuList);
      setRequests(reqList);
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (profile) {
      loadData();
    }
  }, [profile, loadData]);

  const handleApproveRequest = async (req: StudentSignupRequest) => {
    setReqError(null);
    setBusyReqId(req.id);
    try {
      const roll = rollDrafts[req.id]?.trim();
      await api.approveSignupRequest(req.id, roll ? { roll_number: roll } : undefined);
      await loadData();
    } catch (err) {
      setReqError(err instanceof Error ? err.message : "Failed to approve request");
    } finally {
      setBusyReqId(null);
    }
  };

  const handleRejectRequest = async (req: StudentSignupRequest) => {
    if (!window.confirm(`Decline GitHub join request from @${req.github_username}?`)) return;
    setReqError(null);
    setBusyReqId(req.id);
    try {
      await api.rejectSignupRequest(req.id);
      await loadData();
    } catch (err) {
      setReqError(err instanceof Error ? err.message : "Failed to decline request");
    } finally {
      setBusyReqId(null);
    }
  };

  const startEdit = (stu: StudentAccount) => {
    setTableError(null);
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

  const handleCleanupUnlinked = async () => {
    const count = students.filter((s) => !s.github_id).length;
    if (
      count === 0 ||
      !window.confirm(
        `Remove ${count} old unlinked student account(s) (and their past progress) from the roster and matrix?`
      )
    ) {
      return;
    }
    setCleaningUnlinked(true);
    setTableError(null);
    try {
      await api.deleteUnlinkedStudents();
      setStudents((prev) => prev.filter((s) => Boolean(s.github_id)));
    } catch (err) {
      setTableError(err instanceof Error ? err.message : "Failed to remove unlinked accounts");
    } finally {
      setCleaningUnlinked(false);
    }
  };

  if (loading || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading student manager...
      </div>
    );
  }

  const pendingRequests = requests.filter((r) => r.status === "pending");
  const rejectedRequests = requests.filter((r) => r.status === "rejected");
  const unlinkedCount = students.filter((s) => !s.github_id).length;

  return (
    <AppShell profile={profile}>
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Manage Students &amp; GitHub Requests
            </h1>
            <p className="text-sm text-slate-500">
              Accept student GitHub signup requests to create their accounts, and view saved GitHub
              emails and IDs.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to Portal
          </Link>
        </div>

        {/* Pending GitHub Join Requests */}
        <div className="bg-white rounded-xl border border-indigo-200 overflow-hidden shadow-sm">
          <div className="px-6 py-4 bg-indigo-50/70 border-b border-indigo-200 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
              <UserPlus className="h-4 w-4 text-indigo-600" />
              Pending GitHub Join Requests ({pendingRequests.length})
            </div>
            <span className="text-xs text-slate-600">
              Students sign in with GitHub &amp; choose their username after approval
            </span>
          </div>

          {reqError && (
            <div className="mx-6 mt-4 rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-800">
              {reqError}
            </div>
          )}

          {pendingRequests.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" />
              No pending GitHub join requests right now.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingRequests.map((req) => (
                <div
                  key={req.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/60"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">
                        {req.github_name || req.github_username}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 text-white text-xs font-medium">
                        <Github className="h-3 w-3" /> @{req.github_username}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[11px] font-semibold">
                        Pending Approval
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 flex items-center gap-3 flex-wrap">
                      <span>
                        <strong>GitHub Email:</strong> {req.github_email}
                      </span>
                      <span>
                        <strong>GitHub ID:</strong>{" "}
                        <code className="px-1.5 py-0.5 rounded bg-slate-100 font-mono">
                          {req.github_id}
                        </code>
                      </span>
                      <span className="text-slate-400">
                        Requested {new Date(req.created_at).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={rollDrafts[req.id] ?? ""}
                      onChange={(e) =>
                        setRollDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Roll # (optional)"
                      className="w-32 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      disabled={busyReqId === req.id}
                      onClick={() => handleApproveRequest(req)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {busyReqId === req.id ? "Accepting..." : "Accept & Create"}
                    </button>
                    <button
                      type="button"
                      disabled={busyReqId === req.id}
                      onClick={() => handleRejectRequest(req)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {rejectedRequests.length > 0 && (
            <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 space-y-2">
              <div className="text-xs font-semibold text-slate-600">
                Declined Requests ({rejectedRequests.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {rejectedRequests.map((req) => (
                  <div
                    key={req.id}
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-600"
                  >
                    <span>
                      @{req.github_username} ({req.github_email})
                    </span>
                    <button
                      type="button"
                      disabled={busyReqId === req.id}
                      onClick={() => handleApproveRequest(req)}
                      className="text-emerald-700 font-semibold hover:underline"
                    >
                      Accept Anyway
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Roster & Saved GitHub Accounts Table */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
              <Users className="h-4 w-4 text-indigo-600" />
              Approved Student Roster &amp; GitHub Details ({students.length})
            </div>
            {unlinkedCount > 0 && (
              <button
                type="button"
                disabled={cleaningUnlinked}
                onClick={handleCleanupUnlinked}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {cleaningUnlinked
                  ? "Removing..."
                  : `Remove ${unlinkedCount} Old Unlinked Account${unlinkedCount === 1 ? "" : "s"}`}
              </button>
            )}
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
                  <th className="py-3 px-4">Chosen Name</th>
                  <th className="py-3 px-4">GitHub Email</th>
                  <th className="py-3 px-4">GitHub ID &amp; Handle</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {students.map((stu) => {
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
                          <div className="flex items-center gap-2">
                            <Link
                              href={`/teacher/students/${stu.id}`}
                              className="hover:text-indigo-600"
                            >
                              {stu.full_name}
                            </Link>
                            {stu.needs_name_setup && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                Awaiting name setup
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 text-xs">
                        {isEditing ? (
                          <input
                            type="email"
                            value={editEmail}
                            onChange={(e) => setEditEmail(e.target.value)}
                            placeholder="student@example.com"
                            className="w-52 rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-900"
                          />
                        ) : (
                          stu.github_email || stu.email
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {stu.github_id ? (
                          <div className="flex items-center gap-2 flex-wrap">
                            <code className="px-2 py-0.5 rounded bg-slate-100 text-xs font-mono text-slate-800">
                              ID: {stu.github_id}
                            </code>
                            {stu.github_username && (
                              <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                                <Github className="h-3.5 w-3.5" /> @{stu.github_username}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Not linked</span>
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
                              <Link
                                href={`/teacher/students/${stu.id}`}
                                className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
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
                      No approved students yet. Ask students to sign in with GitHub and accept their
                      requests above.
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
