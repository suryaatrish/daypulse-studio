import { Capacitor } from "@capacitor/core";

const SERVER_URL_KEY = "dp_studio_server_url";
const PASSCODE_KEY = "dp_studio_passcode";
const DEFAULT_MAC_URL = (process.env.NEXT_PUBLIC_DEFAULT_MAC_URL || "").trim().replace(/\/+$/, "");

export function getSavedPasscode(): string {
  if (typeof window === "undefined") return "";
  return (window.localStorage.getItem(PASSCODE_KEY) || "").trim();
}

export function setSavedPasscode(code: string): void {
  if (typeof window === "undefined") return;
  const cleaned = code.trim();
  if (cleaned) {
    window.localStorage.setItem(PASSCODE_KEY, cleaned);
  } else {
    window.localStorage.removeItem(PASSCODE_KEY);
  }
}

export function getSavedServerUrl(): string {
  if (typeof window === "undefined") return DEFAULT_MAC_URL;
  const stored = window.localStorage.getItem(SERVER_URL_KEY);
  if (stored !== null) return stored.trim().replace(/\/+$/, "");
  return DEFAULT_MAC_URL;
}

export function setSavedServerUrl(url: string): void {
  if (typeof window === "undefined") return;
  const cleaned = url.trim().replace(/\/+$/, "");
  window.localStorage.setItem(SERVER_URL_KEY, cleaned);
}

export function getApiBase(): string {
  if (process.env.NEXT_PUBLIC_API_BASE_URL) {
    return process.env.NEXT_PUBLIC_API_BASE_URL.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
    return getSavedServerUrl();
  }
  return "";
}

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "";

export async function apiFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const base = getApiBase();
  if (typeof window !== "undefined" && Capacitor.isNativePlatform() && !base) {
    throw new Error("MacBook server URL not configured");
  }
  const url = `${base}${path}`;
  const headers: Record<string, string> = {
    ...(options?.headers as Record<string, string> | undefined),
  };
  if (!(options?.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const passcode = getSavedPasscode();
  if (passcode && !headers["X-Studio-Passcode"]) {
    headers["X-Studio-Passcode"] = passcode;
  }

  const res = await fetch(url, {
    ...options,
    headers,
    cache: "no-store",
  });

  if (res.status === 401 && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("dp-auth-required"));
  }

  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const errJson = await res.json();
      if (errJson?.detail) {
        detail =
          typeof errJson.detail === "string"
            ? errJson.detail
            : JSON.stringify(errJson.detail);
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function isBackendReachable(timeoutMs = 2200): Promise<boolean> {
  const base = getApiBase();
  if (typeof window !== "undefined" && Capacitor.isNativePlatform() && !base) {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/api/health`, {
      cache: "no-store",
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
