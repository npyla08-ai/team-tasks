"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BookOpen,
  CheckCheck,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  Trophy,
  UserCheck,
  Users,
} from "lucide-react";

import { api, setStoredToken } from "@/lib/apiClient";
import type { NotificationItem, Profile } from "@/lib/types";

interface AppShellProps {
  profile: Profile;
  children: React.ReactNode;
}

export function AppShell({ profile, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const loadNotifications = useCallback(async (force = false) => {
    try {
      if (!force && typeof window !== "undefined") {
        const cachedRaw = window.sessionStorage.getItem("class_tracker_notifs_cache");
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as {
            ts: number;
            unread_count: number;
            items: NotificationItem[];
          };
          setUnreadCount(cached.unread_count);
          setNotifications(cached.items);
          if (Date.now() - cached.ts < 15000) {
            return;
          }
        }
      }
      const data = await api.listNotifications();
      setUnreadCount(data.unread_count);
      setNotifications(data.items);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(
          "class_tracker_notifs_cache",
          JSON.stringify({ ts: Date.now(), ...data })
        );
      }
    } catch {
      // Ignore transient polling failures
    }
  }, []);

  useEffect(() => {
    loadNotifications(false);
    const timer = setInterval(() => loadNotifications(true), 60000);
    return () => clearInterval(timer);
  }, [loadNotifications, pathname]);

  const handleSignOut = async () => {
    await api.logout().catch(() => {});
    setStoredToken(null);
    router.push("/login");
  };

  const handleNotificationClick = async (item: NotificationItem) => {
    if (!item.is_read) {
      await api.markNotificationRead(item.id).catch(() => {});
      setUnreadCount((c) => Math.max(0, c - 1));
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
    }
    setDrawerOpen(false);
    router.push(item.link_path || "/dashboard");
  };

  const handleMarkAllRead = async () => {
    await api.markAllNotificationsRead().catch(() => {});
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const navItems =
    profile.role === "teacher"
      ? [
          { href: "/dashboard", label: "Class Matrix & Tasks", icon: LayoutDashboard },
          { href: "/doubts", label: "Doubts & Q&A", icon: HelpCircle },
          { href: "/teacher/students", label: "Manage Students", icon: Users },
          { href: "/teacher/topics/new", label: "New Daily Task", icon: PlusCircle },
        ]
      : [
          { href: "/dashboard", label: "Daily Topics", icon: BookOpen },
          { href: "/class-progress", label: "Class Progress", icon: Trophy },
          { href: "/doubts", label: "Doubts & Q&A", icon: HelpCircle },
          { href: "/progress", label: "My Record", icon: UserCheck },
        ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-8">
          <Link href="/dashboard" className="flex items-center gap-2.5 font-semibold text-slate-900">
            <div className="h-9 w-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold leading-tight">ClassTrack</div>
              <div className="text-[11px] text-slate-500 leading-tight">Daily Progress &amp; Mastery</div>
            </div>
          </Link>

          <nav className="flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setDrawerOpen((o) => !o);
                if (!drawerOpen) loadNotifications(true);
              }}
              className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            {drawerOpen && (
              <div className="absolute right-0 mt-2 w-96 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                  <span className="text-sm font-semibold text-slate-800">
                    In-App Notifications ({unreadCount} unread)
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-xs font-medium text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                    >
                      <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-sm text-slate-500">
                      No notifications yet.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => handleNotificationClick(n)}
                        className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                          !n.is_read ? "bg-indigo-50/50" : "bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-medium text-slate-900">{n.title}</span>
                          {!n.is_read && (
                            <span className="mt-1.5 h-2 w-2 rounded-full bg-indigo-600 shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">{n.body}</p>
                        <span className="text-[11px] text-slate-400 mt-1 block">
                          {new Date(n.created_at).toLocaleString()}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="h-6 w-px bg-slate-200" />

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-sm font-medium text-slate-900 leading-tight">
                {profile.full_name}
              </div>
              <div className="text-xs text-slate-500 leading-tight flex items-center justify-end gap-1.5">
                <span
                  className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                    profile.role === "teacher"
                      ? "bg-purple-100 text-purple-700"
                      : "bg-sky-100 text-sky-700"
                  }`}
                >
                  {profile.role}
                </span>
                {profile.roll_number && <span>{profile.roll_number}</span>}
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">{children}</main>
    </div>
  );
}
