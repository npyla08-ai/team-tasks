"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { api, ApiError } from "./apiClient";
import type { Profile } from "./types";

export function useAuth(requiredRole?: "teacher" | "student") {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .getMe()
      .then((me) => {
        if (!active) return;
        if (requiredRole && me.role !== requiredRole) {
          router.replace("/dashboard");
          return;
        }
        setProfile(me);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          router.replace("/login");
          return;
        }
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [requiredRole, router]);

  return { profile, loading };
}
