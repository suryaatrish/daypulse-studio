"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Bell, Briefcase, CheckCircle2, Clock, GraduationCap, Loader2, Sparkles, X } from "lucide-react";
import {
  checkDueWebNotifications,
  checkNewJobAndExamAlerts,
  fireInstantNotification,
  loadNotificationRules,
  requestAllNotificationPermissions,
  scheduleAllNativeNotifications,
  type NotificationRule,
  type StudioAlertItem,
} from "@/lib/daypulse/notifications";

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState<StudioAlertItem[]>([]);
  const [rules, setRules] = useState<NotificationRule[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [permStatus, setPermStatus] = useState<string>("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setRules(loadNotificationRules());
    scheduleAllNativeNotifications(loadNotificationRules()).catch(() => {});

    const poll = async () => {
      checkDueWebNotifications();
      const { alerts: list, newAlerts } = await checkNewJobAndExamAlerts();
      if (list.length > 0) setAlerts(list);
      if (newAlerts.length > 0) setUnreadCount((c) => c + newAlerts.length);
    };

    poll();
    const timer = setInterval(poll, 20_000);
    return () => clearInterval(timer);
  }, []);

  const activeCourseBuild = alerts.find(
    (a) => a.category === "course" && a.title.startsWith("Building Course")
  );

  const enableAlerts = async () => {
    const ok = await requestAllNotificationPermissions();
    setPermStatus(ok ? "Notifications enabled & scheduled ✓" : "Permission denied in OS/browser settings");
    if (ok) {
      await fireInstantNotification(
        "DayPulse Studio Alerts Active",
        "Daily task alarms plus job, exam & application reminders are enabled."
      );
    }
    setTimeout(() => setPermStatus(""), 4000);
  };

  return (
    <>
      {activeCourseBuild && (
        <Link
          href="/exams"
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border animate-pulse"
          style={{
            backgroundColor: "var(--accent-terracotta-soft)",
            borderColor: "var(--accent-terracotta)",
            color: "var(--accent-terracotta)",
          }}
          title={activeCourseBuild.detail}
        >
          <Loader2 className="w-3 h-3 animate-spin" />
          <span className="max-w-[165px] truncate">{activeCourseBuild.title}</span>
        </Link>
      )}
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setUnreadCount(0);
          setRules(loadNotificationRules());
        }}
        className="relative p-2 rounded-md border transition hover:opacity-80"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
          color: "var(--ink-secondary)",
        }}
        title="Notifications & Job/Exam Alerts"
        aria-label="Open notifications"
      >
        <Bell className="w-3.5 h-3.5" />
        {(unreadCount > 0 || alerts.length > 0) && (
          <span
            className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-bold text-white flex items-center justify-center"
            style={{ backgroundColor: "var(--accent-terracotta)" }}
          >
            {unreadCount > 0 ? unreadCount : Math.min(9, alerts.length)}
          </span>
        )}
      </button>

      {open &&
        mounted &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex justify-end bg-black/60 backdrop-blur-[2px]"
            onClick={() => setOpen(false)}
          >
            <div
              className="w-full max-w-md h-[100dvh] border-l p-5 flex flex-col gap-4 overflow-y-auto shadow-2xl"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-strong)",
                paddingTop: "max(1.25rem, env(safe-area-inset-top))",
                paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))",
              }}
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg font-semibold" style={{ color: "var(--ink-primary)" }}>
                  Alerts &amp; Scheduled Reminders
                </h3>
                <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                  Daily tasks, jobs, exams, applications &amp; due reviews
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-2 rounded-lg border"
                style={{ borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}
                aria-label="Close notifications"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={enableAlerts}
                className="flex-1 min-h-[40px] px-3 rounded-lg text-xs font-semibold text-white"
                style={{ backgroundColor: "var(--accent-terracotta)" }}
              >
                Enable OS / Browser Notifications
              </button>
              <Link
                href="/daypulse/settings"
                onClick={() => setOpen(false)}
                className="min-h-[40px] px-3 rounded-lg border text-xs font-medium inline-flex items-center"
                style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              >
                Edit Times
              </Link>
            </div>

            {permStatus && (
              <div
                className="rounded-lg px-3 py-2 text-xs font-medium"
                style={{ backgroundColor: "var(--accent-sage-soft)", color: "var(--accent-sage)" }}
              >
                {permStatus}
              </div>
            )}

            {/* Jobs, Exams & Applications Section */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--ink-muted)" }}>
                <Briefcase className="w-3.5 h-3.5" /> Jobs, Exams &amp; Applications ({alerts.length})
              </div>
              {alerts.length === 0 ? (
                <div className="text-xs rounded-lg border p-3" style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}>
                  Connect to MacBook Studio server to load live job, exam &amp; spaced-review alerts.
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {alerts.slice(0, 15).map((a) => (
                    <Link
                      key={a.id}
                      href={a.href}
                      onClick={() => setOpen(false)}
                      className="block rounded-lg border p-3 transition hover:opacity-90"
                      style={{
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: a.urgency === "high" ? "var(--accent-terracotta)" : "var(--border-hairline)",
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="px-1.5 py-0.5 rounded font-mono text-[10px] uppercase font-semibold"
                          style={{
                            backgroundColor:
                              a.category === "course"
                                ? "var(--accent-terracotta-soft)"
                                : a.category === "exam"
                                  ? "var(--accent-plum-soft)"
                                  : a.category === "application"
                                    ? "var(--accent-sage-soft)"
                                    : "var(--accent-cobalt-soft)",
                            color:
                              a.category === "course"
                                ? "var(--accent-terracotta)"
                                : a.category === "exam"
                                  ? "var(--accent-plum)"
                                  : a.category === "application"
                                    ? "var(--accent-sage)"
                                    : "var(--accent-cobalt)",
                          }}
                        >
                          {a.category}
                        </span>
                        {a.category === "course" ? (
                          <Sparkles className="w-3.5 h-3.5" style={{ color: "var(--accent-terracotta)" }} />
                        ) : a.category === "exam" ? (
                          <GraduationCap className="w-3.5 h-3.5 opacity-60" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 opacity-60" />
                        )}
                      </div>
                      <div className="text-xs font-semibold mt-1" style={{ color: "var(--ink-primary)" }}>
                        {a.title}
                      </div>
                      <div className="text-[11px] mt-0.5" style={{ color: "var(--ink-muted)" }}>
                        {a.detail}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Daily Task Reminders Preview */}
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
              <div className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--ink-muted)" }}>
                <Clock className="w-3.5 h-3.5" /> Daily Time-Based Alarms ({rules.filter((r) => r.enabled).length} active)
              </div>
              <div className="space-y-1.5">
                {rules
                  .filter((r) => r.enabled)
                  .sort((a, b) => a.time.localeCompare(b.time))
                  .map((r) => (
                    <div
                      key={r.id}
                      className="rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate" style={{ color: "var(--ink-primary)" }}>
                          {r.title}
                        </div>
                        <div className="text-[11px] truncate" style={{ color: "var(--ink-muted)" }}>
                          {r.body}
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold shrink-0" style={{ color: "var(--accent-terracotta)" }}>
                        {r.time}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
          </div>,
          document.body
        )}
    </>
  );
}
