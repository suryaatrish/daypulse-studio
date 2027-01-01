import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { apiFetch } from "@/lib/api";
import { getCurrentTimeHHmm, getTodayIso, getWeekdayKey } from "./date";

export interface NotificationRule {
  id: number;
  key: string;
  time: string; // HH:mm
  title: string;
  body: string;
  enabled: boolean;
  weekday?: 1 | 2 | 3 | 4 | 5 | 6 | 7; // Capacitor: 1=Sun, 2=Mon ... 7=Sat
  category: "health" | "meal" | "move" | "study" | "recovery";
}

export interface StudioAlertItem {
  id: string;
  category: "job" | "exam" | "application" | "review" | "course";
  title: string;
  detail: string;
  href: string;
  urgency: "high" | "normal";
  updatedAt: string;
}

const RULES_KEY = "dp_notification_rules_v1";
const FIRED_TODAY_KEY = "dp_notif_fired_v1";
const SEEN_ALERTS_KEY = "dp_seen_studio_alerts_v1";

export const DEFAULT_NOTIFICATION_RULES: NotificationRule[] = [
  { id: 101, key: "morning_water", time: "07:35", title: "Morning Recovery", body: "Drink 500 ml water, 5-min stretch & log your sleep.", enabled: true, category: "recovery" },
  { id: 102, key: "breakfast", time: "08:30", title: "Breakfast Mess Check", body: "Log today's breakfast edits in DayPulse Fuel.", enabled: true, category: "meal" },
  { id: 103, key: "college_1", time: "10:00", title: "College / Thesis Block 1", body: "Start Block 1 (10:00–13:00) & remember hourly stand breaks.", enabled: true, category: "study" },
  { id: 104, key: "hydrate_am", time: "11:30", title: "Hydration Check", body: "Add +500 ml water toward your 3,250 ml daily target.", enabled: true, category: "health" },
  { id: 105, key: "lunch_walk", time: "13:20", title: "Lunch + Sun Walk", body: "Salad first, bottom-scoop oil & 10–15 min Post-Lunch Sun Walk.", enabled: true, category: "meal" },
  { id: 106, key: "college_2", time: "14:00", title: "College / Research Block 2", body: "Start Block 2 (14:00–17:00) — check FirstPrinciples queue.", enabled: true, category: "study" },
  { id: 107, key: "hydrate_pm", time: "15:30", title: "Afternoon Hydration", body: "Drink +500 ml before evening pool & strength training.", enabled: true, category: "health" },
  { id: 108, key: "chai_cutoff", time: "16:15", title: "Chai / Coffee Cutoff Soon", body: "Finish caffeine by 16:30 to protect 23:00 sleep quality.", enabled: true, category: "health" },
  { id: 109, key: "evening_snack", time: "17:00", title: "Evening Fuel Swap", body: "Choose clean room fuel (chana / fruit / sattu / chaach) over heavy mess snacks.", enabled: true, category: "meal" },
  { id: 110, key: "pool", time: "17:20", title: "Evening Pool (17:20–18:05)", body: "Unwind at pool — keep hangout drink water/unsweetened.", enabled: true, category: "move" },
  { id: 111, key: "workout", time: "18:10", title: "Workout / Cardio Window", body: "Time for today's Move session (18:10–18:50).", enabled: true, category: "move" },
  { id: 112, key: "wed_salad", time: "19:30", title: "Wednesday Mess Reminder", body: "No mess salad listed tonight — bring cucumber/muli/fruit.", enabled: true, weekday: 4, category: "meal" },
  { id: 113, key: "thu_special", time: "19:30", title: "Thursday Special Dinner", body: "Pre-load water/fruit first, veg/protein first, cap grain.", enabled: true, weekday: 5, category: "meal" },
  { id: 114, key: "dinner", time: "20:00", title: "Dinner + Post-Dinner Walk", body: "Log dinner edits and take a 10–15 min Post-Dinner Walk.", enabled: true, category: "meal" },
  { id: 115, key: "light_study", time: "20:15", title: "Light Study Block (60m Cap)", body: "Focused evening study / FirstPrinciples sprint until 21:15.", enabled: true, category: "study" },
  { id: 116, key: "me_time", time: "21:15", title: "Protected Me Time", body: "Wrap study — enjoy uninterrupted downtime (21:15–22:45).", enabled: true, category: "recovery" },
  { id: 117, key: "screen_dim", time: "22:45", title: "22:45 Wind-Down", body: "Dim screens & no late-night snacks — 23:00 bedtime ahead.", enabled: true, category: "recovery" },
  { id: 118, key: "sun_checkin", time: "08:00", title: "Sunday Body Check-In", body: "Log empty-stomach weight (kg) & bi-weekly bare waist (cm).", enabled: true, weekday: 1, category: "health" },
];

export function loadNotificationRules(): NotificationRule[] {
  if (typeof window === "undefined") return DEFAULT_NOTIFICATION_RULES;
  try {
    const raw = window.localStorage.getItem(RULES_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_RULES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_NOTIFICATION_RULES;
  } catch {
    return DEFAULT_NOTIFICATION_RULES;
  }
}

export function saveNotificationRules(rules: NotificationRule[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(RULES_KEY, JSON.stringify(rules));
  scheduleAllNativeNotifications(rules).catch(() => {});
}

export async function requestAllNotificationPermissions(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await LocalNotifications.requestPermissions();
      if (res.display === "granted") {
        await scheduleAllNativeNotifications(loadNotificationRules());
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }
  if ("Notification" in window) {
    const perm = await Notification.requestPermission();
    return perm === "granted";
  }
  return false;
}

export async function scheduleAllNativeNotifications(
  rules: NotificationRule[]
): Promise<void> {
  if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== "granted") return;

    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }

    const toSchedule = rules
      .filter((r) => r.enabled)
      .map((r) => {
        const [hour, minute] = r.time.split(":").map(Number);
        return {
          id: r.id,
          title: r.title,
          body: r.body,
          schedule: {
            on: r.weekday
              ? { weekday: r.weekday, hour: hour || 8, minute: minute || 0 }
              : { hour: hour || 8, minute: minute || 0 },
            repeats: true,
            allowWhileIdle: true,
          },
        };
      });

    if (toSchedule.length > 0) {
      await LocalNotifications.schedule({ notifications: toSchedule });
    }
  } catch {
    // ignore if notification plugin unavailable
  }
}

export async function fireInstantNotification(title: string, body: string): Promise<void> {
  if (typeof window === "undefined") return;
  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display === "granted") {
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Math.floor(Date.now() % 100000) + 5000,
              title,
              body,
              schedule: { at: new Date(Date.now() + 800) },
            },
          ],
        });
      }
    } catch {
      // ignore
    }
    return;
  }
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      new Notification(title, { body, icon: "/icon-192.png" });
    } catch {
      // ignore
    }
  }
}

export async function fetchStudioAlerts(): Promise<StudioAlertItem[]> {
  try {
    const res = await apiFetch<{ alerts: StudioAlertItem[] }>("/api/daypulse/alerts");
    return res.alerts || [];
  } catch {
    return [];
  }
}

const WEEKDAY_TO_CAP: Record<string, number> = {
  sun: 1,
  mon: 2,
  tue: 3,
  wed: 4,
  thu: 5,
  fri: 6,
  sat: 7,
};

export function checkDueWebNotifications(): void {
  if (typeof window === "undefined" || Capacitor.isNativePlatform()) return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;

  const today = getTodayIso();
  const now = getCurrentTimeHHmm();
  const todayCapWd = WEEKDAY_TO_CAP[getWeekdayKey(today)] ?? 2;
  const rules = loadNotificationRules();

  let fired: Record<string, string> = {};
  try {
    fired = JSON.parse(window.localStorage.getItem(FIRED_TODAY_KEY) || "{}");
  } catch {
    fired = {};
  }

  let changed = false;
  for (const r of rules) {
    if (!r.enabled) continue;
    if (r.weekday && r.weekday !== todayCapWd) continue;
    const firedKey = `${today}:${r.key}`;
    if (fired[firedKey]) continue;
    // Fire if current time is within [r.time, r.time + 15 min]
    const [rh, rm] = r.time.split(":").map(Number);
    const [nh, nm] = now.split(":").map(Number);
    const diff = nh * 60 + nm - (rh * 60 + rm);
    if (diff >= 0 && diff <= 15) {
      fireInstantNotification(r.title, r.body);
      fired[firedKey] = now;
      changed = true;
    }
  }

  if (changed) {
    window.localStorage.setItem(FIRED_TODAY_KEY, JSON.stringify(fired));
  }
}

export async function checkNewJobAndExamAlerts(): Promise<{
  alerts: StudioAlertItem[];
  newAlerts: StudioAlertItem[];
}> {
  const alerts = await fetchStudioAlerts();
  if (typeof window === "undefined" || alerts.length === 0) {
    return { alerts, newAlerts: [] };
  }

  let seen: string[] = [];
  try {
    seen = JSON.parse(window.localStorage.getItem(SEEN_ALERTS_KEY) || "[]");
  } catch {
    seen = [];
  }
  const seenSet = new Set(seen);
  const newAlerts = alerts.filter((a) => !seenSet.has(a.id));

  // Notify on newly discovered jobs, exams, or applications (avoid flooding on very first load)
  if (seen.length > 0 && newAlerts.length > 0) {
    for (const a of newAlerts.slice(0, 3)) {
      const prefix =
        a.category === "job"
          ? "New Job Alert"
          : a.category === "exam"
            ? "Exam / Deadline Alert"
            : a.category === "application"
              ? "Application Update"
              : "Study Review Due";
      await fireInstantNotification(`${prefix}: ${a.title}`, a.detail);
    }
  }

  const nextSeen = Array.from(new Set([...seen, ...alerts.map((a) => a.id)])).slice(-200);
  window.localStorage.setItem(SEEN_ALERTS_KEY, JSON.stringify(nextSeen));

  return { alerts, newAlerts };
}
