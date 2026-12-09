"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";

import { AppShell } from "@/components/AppShell";
import { StudentRecordView } from "@/components/StudentRecordView";
import { api } from "@/lib/apiClient";
import type { StudentDashboard } from "@/lib/types";
import { useAuth } from "@/lib/useAuth";

export default function TeacherStudentRecordPage() {
  const params = useParams<{ id: string }>();
  const studentId = params.id;
  const { profile, loading } = useAuth("teacher");
  const [record, setRecord] = useState<StudentDashboard | null>(null);
  const [progressIdsByTopic, setProgressIdsByTopic] = useState<Record<string, string | null>>({});

  const loadRecord = useCallback(async () => {
    if (!studentId) return;
    const [rec, matrix] = await Promise.all([
      api.getTeacherStudentRecord(studentId),
      api.getTeacherMatrix(),
    ]);
    setRecord(rec);
    const row = matrix.students.find((s) => s.student.id === studentId);
    if (row) {
      const mapping: Record<string, string | null> = {};
      for (const [tid, cell] of Object.entries(row.cells)) {
        mapping[tid] = cell.progress_id;
      }
      setProgressIdsByTopic(mapping);
    }
  }, [studentId]);

  useEffect(() => {
    if (profile && studentId) {
      loadRecord();
    }
  }, [profile, studentId, loadRecord]);

  if (loading || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading student record...
      </div>
    );
  }

  return (
    <AppShell profile={profile}>
      {record ? (
        <StudentRecordView
          record={record}
          isTeacherView
          progressIdsByTopic={progressIdsByTopic}
          onRemarkSaved={loadRecord}
        />
      ) : (
        <div className="py-16 text-center text-sm text-slate-500">Loading student record...</div>
      )}
    </AppShell>
  );
}
