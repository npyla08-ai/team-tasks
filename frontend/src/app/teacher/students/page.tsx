"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  FolderPlus,
  Github,
  Layers,
  Pencil,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/apiClient";
import type { Batch, StudentAccount, StudentSignupRequest } from "@/lib/types";
import { useAuth } from "@/lib/useAuth";

export default function ManageStudentsPage() {
  const { profile, loading } = useAuth("teacher");
  const [batches, setBatches] = useState<Batch[]>([]);
  const [students, setStudents] = useState<StudentAccount[]>([]);
  const [requests, setRequests] = useState<StudentSignupRequest[]>([]);
  const [fetching, setFetching] = useState(true);

  // Selected batch filter: "all" | "unassigned" | <batch_id>
  const [activeBatchTab, setActiveBatchTab] = useState<string>("all");

  // Create Batch form
  const [batchName, setBatchName] = useState("");
  const [batchDesc, setBatchDesc] = useState("");
  const [creatingBatch, setCreatingBatch] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [editBatchName, setEditBatchName] = useState("");

  // Create Student form (in batch or outside batch)
  const [stuName, setStuName] = useState("");
  const [stuEmail, setStuEmail] = useState("");
  const [stuRoll, setStuRoll] = useState("");
  const [stuBatchId, setStuBatchId] = useState<string>("");
  const [creatingStu, setCreatingStu] = useState(false);
  const [stuError, setStuError] = useState<string | null>(null);

  // Pending GitHub requests
  const [rollDrafts, setRollDrafts] = useState<Record<string, string>>({});
  const [batchDrafts, setBatchDrafts] = useState<Record<string, string>>({});
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const [reqError, setReqError] = useState<string | null>(null);

  // Single & bulk move
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [bulkTargetBatchId, setBulkTargetBatchId] = useState<string>("");
  const [movingBulk, setMovingBulk] = useState(false);
  const [movingStuId, setMovingStuId] = useState<string | null>(null);

  // Edit student row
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
      const [batchList, stuList, reqList] = await Promise.all([
        api.listBatches(),
        api.listStudentAccounts(),
        api.listSignupRequests(),
      ]);
      setBatches(batchList);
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

  // Keep Create Student batch selector synced when switching into a batch tab
  const selectBatchTab = (tab: string) => {
    setActiveBatchTab(tab);
    setSelectedIds({});
    if (tab !== "all" && tab !== "unassigned") {
      setStuBatchId(tab);
    } else if (tab === "unassigned") {
      setStuBatchId("");
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBatchError(null);
    if (!batchName.trim()) return;
    setCreatingBatch(true);
    try {
      const created = await api.createBatch({
        name: batchName.trim(),
        description: batchDesc.trim(),
      });
      setBatchName("");
      setBatchDesc("");
      await loadData();
      selectBatchTab(created.id);
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : "Failed to create batch");
    } finally {
      setCreatingBatch(false);
    }
  };

  const handleSaveBatchRename = async (batchId: string) => {
    if (!editBatchName.trim()) return;
    setBatchError(null);
    try {
      await api.updateBatch(batchId, { name: editBatchName.trim() });
      setEditingBatchId(null);
      await loadData();
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : "Failed to rename batch");
    }
  };

  const handleDeleteBatch = async (b: Batch) => {
    if (
      !window.confirm(
        `Delete batch "${b.name}"? Students in this batch will NOT be deleted—they will move to Outside Batch (Unassigned).`
      )
    ) {
      return;
    }
    await api.deleteBatch(b.id);
    if (activeBatchTab === b.id) setActiveBatchTab("all");
    if (stuBatchId === b.id) setStuBatchId("");
    await loadData();
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setStuError(null);
    if (!stuName.trim()) return;
    setCreatingStu(true);
    try {
      await api.createStudentAccount({
        full_name: stuName.trim(),
        email: stuEmail.trim() || undefined,
        roll_number: stuRoll.trim() || undefined,
        batch_id: stuBatchId || null,
      });
      setStuName("");
      setStuEmail("");
      setStuRoll("");
      await loadData();
    } catch (err) {
      setStuError(err instanceof Error ? err.message : "Failed to create student");
    } finally {
      setCreatingStu(false);
    }
  };

  const handleMoveSingleBatch = async (studentId: string, nextBatchId: string) => {
    setMovingStuId(studentId);
    setTableError(null);
    try {
      await api.moveStudentBatch(studentId, nextBatchId || null);
      await loadData();
    } catch (err) {
      setTableError(err instanceof Error ? err.message : "Failed to move student batch");
    } finally {
      setMovingStuId(null);
    }
  };

  const handleBulkMove = async () => {
    const ids = Object.entries(selectedIds)
      .filter(([, checked]) => checked)
      .map(([id]) => id);
    if (ids.length === 0) return;
    setMovingBulk(true);
    setTableError(null);
    try {
      await api.bulkAssignBatch(ids, bulkTargetBatchId || null);
      setSelectedIds({});
      await loadData();
    } catch (err) {
      setTableError(err instanceof Error ? err.message : "Failed to move selected students");
    } finally {
      setMovingBulk(false);
    }
  };

  const handleApproveRequest = async (req: StudentSignupRequest) => {
    setReqError(null);
    setBusyReqId(req.id);
    try {
      const roll = rollDrafts[req.id]?.trim();
      const chosenBatch = batchDrafts[req.id] ?? (activeBatchTab !== "all" && activeBatchTab !== "unassigned" ? activeBatchTab : "");
      await api.approveSignupRequest(req.id, {
        ...(roll ? { roll_number: roll } : {}),
        batch_id: chosenBatch || null,
      });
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
    await loadData();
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
      await loadData();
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
  const unassignedCount = students.filter((s) => !s.batch_id).length;

  const visibleStudents = students.filter((s) => {
    if (activeBatchTab === "all") return true;
    if (activeBatchTab === "unassigned") return !s.batch_id;
    return s.batch_id === activeBatchTab;
  });

  const selectedCount = visibleStudents.filter((s) => selectedIds[s.id]).length;
  const allVisibleSelected =
    visibleStudents.length > 0 && visibleStudents.every((s) => selectedIds[s.id]);

  return (
    <AppShell profile={profile}>
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Manage Batches, Students &amp; GitHub Requests
            </h1>
            <p className="text-sm text-slate-500">
              Organize students into batches, create students inside or outside batches, and move
              students freely between batches.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to Portal
          </Link>
        </div>

        {/* Batches Management & Filter Tabs */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
              <Layers className="h-4 w-4 text-indigo-600" />
              Class Batches ({batches.length})
            </div>

            <form onSubmit={handleCreateBatch} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                required
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                placeholder="New batch name (e.g., Morning Batch)"
                className="w-60 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <input
                type="text"
                value={batchDesc}
                onChange={(e) => setBatchDesc(e.target.value)}
                placeholder="Notes (optional)"
                className="w-44 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={creatingBatch}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                {creatingBatch ? "Creating..." : "Create Batch"}
              </button>
            </form>
          </div>

          {batchError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-800">
              {batchError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => selectBatchTab("all")}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                activeBatchTab === "all"
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              All Students ({students.length})
            </button>

            {batches.map((b) => {
              const isActive = activeBatchTab === b.id;
              const isRenaming = editingBatchId === b.id;
              return (
                <div
                  key={b.id}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                    isActive
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-indigo-50/60 text-indigo-900 border-indigo-200 hover:bg-indigo-100/70"
                  }`}
                >
                  {isRenaming ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={editBatchName}
                        onChange={(e) => setEditBatchName(e.target.value)}
                        className="w-36 rounded bg-white text-slate-900 px-2 py-0.5 text-xs border border-indigo-300"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveBatchRename(b.id)}
                        className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px]"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingBatchId(null)}
                        className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => selectBatchTab(b.id)}
                        className="text-left"
                        title={b.description || b.name}
                      >
                        {b.name} ({b.student_count})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBatchId(b.id);
                          setEditBatchName(b.name);
                        }}
                        className={`p-0.5 rounded ${
                          isActive ? "text-indigo-200 hover:text-white" : "text-indigo-500 hover:text-indigo-800"
                        }`}
                        title="Rename batch"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBatch(b)}
                        className={`p-0.5 rounded ${
                          isActive ? "text-indigo-200 hover:text-white" : "text-slate-400 hover:text-rose-600"
                        }`}
                        title="Delete batch (keeps students as Unassigned)"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => selectBatchTab("unassigned")}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                activeBatchTab === "unassigned"
                  ? "bg-amber-600 text-white border-amber-600"
                  : "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100"
              }`}
            >
              Outside Batch / Unassigned ({unassignedCount})
            </button>
          </div>
        </div>

        {/* Pending GitHub Join Requests */}
        <div className="bg-white rounded-xl border border-indigo-200 overflow-hidden shadow-sm">
          <div className="px-6 py-4 bg-indigo-50/70 border-b border-indigo-200 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
              <UserPlus className="h-4 w-4 text-indigo-600" />
              Pending GitHub Join Requests ({pendingRequests.length})
            </div>
            <span className="text-xs text-slate-600">
              Assign an optional batch &amp; roll # when accepting
            </span>
          </div>

          {reqError && (
            <div className="mx-6 mt-4 rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-800">
              {reqError}
            </div>
          )}

          {pendingRequests.length === 0 ? (
            <div className="p-5 text-sm text-slate-500 flex items-center gap-2">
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

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={
                        batchDrafts[req.id] ??
                        (activeBatchTab !== "all" && activeBatchTab !== "unassigned"
                          ? activeBatchTab
                          : "")
                      }
                      onChange={(e) =>
                        setBatchDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="">Outside Batch (Unassigned)</option>
                      {batches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={rollDrafts[req.id] ?? ""}
                      onChange={(e) =>
                        setRollDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Roll # (optional)"
                      className="w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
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

        {/* Create Student (Inside a Batch or Outside Any Batch) */}
        <form
          onSubmit={handleCreateStudent}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
              <UserPlus className="h-4 w-4 text-indigo-600" />
              Add Student{" "}
              {stuBatchId
                ? `to "${batches.find((b) => b.id === stuBatchId)?.name || "Selected Batch"}"`
                : "(Outside Batch / Unassigned)"}
            </div>
            <span className="text-xs text-slate-500">
              If you add their GitHub email here, their GitHub login links automatically.
            </span>
          </div>

          {stuError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-800">
              {stuError}
            </div>
          )}

          <div className="grid grid-cols-12 gap-3">
            <div className="col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Student Name *
              </label>
              <input
                type="text"
                required
                value={stuName}
                onChange={(e) => setStuName(e.target.value)}
                placeholder="e.g., Riya Sharma"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                GitHub Email (recommended)
              </label>
              <input
                type="email"
                value={stuEmail}
                onChange={(e) => setStuEmail(e.target.value)}
                placeholder="student@gmail.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Roll # (optional)
              </label>
              <input
                type="text"
                value={stuRoll}
                onChange={(e) => setStuRoll(e.target.value)}
                placeholder="CS-07"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Batch</label>
              <select
                value={stuBatchId}
                onChange={(e) => setStuBatchId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Outside Batch (Unassigned)</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 flex items-end">
              <button
                type="submit"
                disabled={creatingStu}
                className="w-full py-2 px-3 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                {creatingStu ? "Adding..." : "Add Student"}
              </button>
            </div>
          </div>
        </form>

        {/* Roster & Batch Move Table */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
              <Users className="h-4 w-4 text-indigo-600" />
              {activeBatchTab === "all"
                ? `All Students (${visibleStudents.length})`
                : activeBatchTab === "unassigned"
                ? `Outside Batch / Unassigned (${visibleStudents.length})`
                : `${batches.find((b) => b.id === activeBatchTab)?.name || "Batch"} (${visibleStudents.length})`}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {selectedCount > 0 && (
                <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-1.5">
                  <span className="text-xs font-semibold text-indigo-900">
                    {selectedCount} selected:
                  </span>
                  <select
                    value={bulkTargetBatchId}
                    onChange={(e) => setBulkTargetBatchId(e.target.value)}
                    className="rounded border border-indigo-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="">Move Outside Batch (Unassigned)</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        Move to {b.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={movingBulk}
                    onClick={handleBulkMove}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <ArrowRightLeft className="h-3 w-3" />
                    {movingBulk ? "Moving..." : "Move"}
                  </button>
                </div>
              )}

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
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const next: Record<string, boolean> = {};
                        visibleStudents.forEach((s) => {
                          next[s.id] = checked;
                        });
                        setSelectedIds(next);
                      }}
                      className="h-4 w-4 rounded text-indigo-600"
                      aria-label="Select all visible students"
                    />
                  </th>
                  <th className="py-3 px-3">Roll #</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Batch (Move Anytime)</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">GitHub ID &amp; Handle</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {visibleStudents.map((stu) => {
                  const isEditing = editTargetId === stu.id;
                  return (
                    <tr key={stu.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedIds[stu.id])}
                          onChange={(e) =>
                            setSelectedIds((prev) => ({
                              ...prev,
                              [stu.id]: e.target.checked,
                            }))
                          }
                          className="h-4 w-4 rounded text-indigo-600"
                        />
                      </td>
                      <td className="py-3 px-3 text-slate-500 whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editRoll}
                            onChange={(e) => setEditRoll(e.target.value)}
                            placeholder="Roll #"
                            className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-900"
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
                            className="w-40 rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-900"
                          />
                        ) : (
                          <div className="flex items-center gap-2 flex-wrap">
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
                      <td className="py-3 px-4">
                        <select
                          disabled={movingStuId === stu.id}
                          value={stu.batch_id || ""}
                          onChange={(e) => handleMoveSingleBatch(stu.id, e.target.value)}
                          className={`rounded-md border px-2.5 py-1 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                            stu.batch_id
                              ? "border-indigo-200 bg-indigo-50/70 text-indigo-900"
                              : "border-amber-200 bg-amber-50/70 text-amber-900"
                          }`}
                        >
                          <option value="">Outside Batch (Unassigned)</option>
                          {batches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-slate-600 text-xs">
                        {isEditing ? (
                          <input
                            type="email"
                            value={editEmail}
                            onChange={(e) => setEditEmail(e.target.value)}
                            placeholder="student@example.com"
                            className="w-48 rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-900"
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
                {!fetching && visibleStudents.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No students in this view yet. Add a student above or move students from
                      another batch.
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
