"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";

import { AppShell } from "@/components/AppShell";
import { TopicBuilder } from "@/components/TopicBuilder";
import { api } from "@/lib/apiClient";
import type { TopicDetail } from "@/lib/types";
import { useAuth } from "@/lib/useAuth";

export default function EditTopicPage() {
  const params = useParams<{ id: string }>();
  const topicId = params.id;
  const { profile, loading } = useAuth("teacher");
  const [topic, setTopic] = useState<TopicDetail | null>(null);

  useEffect(() => {
    if (profile && topicId) {
      api.getTopic(topicId).then(setTopic);
    }
  }, [profile, topicId]);

  if (loading || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading topic editor...
      </div>
    );
  }

  return (
    <AppShell profile={profile}>
      {topic ? (
        <TopicBuilder initialTopic={topic} />
      ) : (
        <div className="py-16 text-center text-sm text-slate-500">Loading task &amp; quiz...</div>
      )}
    </AppShell>
  );
}
