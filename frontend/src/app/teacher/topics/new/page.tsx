"use client";

import React from "react";

import { AppShell } from "@/components/AppShell";
import { TopicBuilder } from "@/components/TopicBuilder";
import { useAuth } from "@/lib/useAuth";

export default function NewTopicPage() {
  const { profile, loading } = useAuth("teacher");

  if (loading || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading topic builder...
      </div>
    );
  }

  return (
    <AppShell profile={profile}>
      <TopicBuilder />
    </AppShell>
  );
}
