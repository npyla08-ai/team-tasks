"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import {
  api,
  API_URL,
  ApiError,
  getCachedProfile,
  getStoredToken,
  setStoredToken,
} from "./apiClient";
import type { Profile } from "./types";

export function useAuth(requiredRole?: "teacher" | "student") {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return () => {
        active = false;
      };
    }

    const cached = getCachedProfile();
    if (cached) {
      if (requiredRole && cached.role !== requiredRole) {
        router.replace("/dashboard");
        return () => {
          active = false;
        };
      }
      setProfile(cached);
      setLoading(false);
    }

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
          setStoredToken(null);
          router.replace("/login");
          return;
        }
        if (!cached) {
          setAuthError(
            `Unable to reach backend (${API_URL}): ${
              err instanceof Error ? err.message : "Network or CORS error"
            }`
          );
        }
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [requiredRole, router]);

  return { profile, loading, authError };
}
