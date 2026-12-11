"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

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
  const pathname = usePathname();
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

    const handleProfile = (p: Profile) => {
      if (requiredRole && p.role !== requiredRole) {
        router.replace("/dashboard");
        return false;
      }
      if (p.role === "student" && p.needs_name_setup && pathname !== "/onboarding") {
        router.replace("/onboarding");
        return false;
      }
      return true;
    };

    const cached = getCachedProfile();
    if (cached) {
      if (!handleProfile(cached)) {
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
        if (!handleProfile(me)) return;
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
  }, [requiredRole, router, pathname]);

  return { profile, loading, authError };
}
