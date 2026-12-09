"use client";

import React, { useEffect, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { StudentRecordView } from "@/components/StudentRecordView";
import { api } from "@/lib/apiClient";
import type { StudentDashboard } from "@/lib/types";
import { useAuth } from "@/lib/useAuth";

export default function StudentProgressPage() {
  const { profile, loading } = useAuth("student");
  const [record, setRecord] = useState<StudentDashboard | null>(null);

  useEffect(() => {
    if (profile) {
      api.getStudentDashboard().then(setRecord);
    }
  }, [profile]);

  if (loading || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading progress record...
      </div>
    );
  }

  return (
    <AppShell profile={profile}>
      {record ? (
        <StudentRecordView record={record} />
      ) : (
        <div className="py-16 text-center text-sm text-slate-500">Loading your record...</div>
      )}
    </AppShell>
  );
}
