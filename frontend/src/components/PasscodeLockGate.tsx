"use client";

import React, { useEffect, useState } from "react";
import { Lock, Unlock } from "lucide-react";
import { apiFetch, getSavedPasscode, setSavedPasscode } from "@/lib/api";

export default function PasscodeLockGate() {
  const [lockedOpen, setLockedOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    const checkStatus = async () => {
      try {
        const st = await apiFetch<{ locked: boolean; unlocked: boolean }>("/api/auth/status");
        if (st.locked && !st.unlocked) {
          setLockedOpen(true);
        }
      } catch {
        // Offline mode: never block offline DayPulse browsing
      }
    };
    checkStatus();

    const onAuthRequired = () => {
      setLockedOpen(true);
    };
    window.addEventListener("dp-auth-required", onAuthRequired);
    return () => window.removeEventListener("dp-auth-required", onAuthRequired);
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setVerifying(true);
    setError("");
    try {
      await apiFetch("/api/auth/verify", {
        method: "POST",
        body: JSON.stringify({ passcode: code.trim() }),
      });
      setSavedPasscode(code.trim());
      setLockedOpen(false);
      setCode("");
      window.location.reload();
    } catch {
      setError("Incorrect passcode. Try again.");
    } finally {
      setVerifying(false);
    }
  };

  if (!lockedOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
      <form
        onSubmit={handleUnlock}
        className="w-full max-w-sm rounded-2xl border p-6 space-y-4 shadow-2xl"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-strong)",
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: "var(--accent-terracotta)" }}
          >
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-serif text-lg font-semibold" style={{ color: "var(--ink-primary)" }}>
              Personal Workspace Locked
            </h2>
            <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
              Enter your DayPulse Studio passcode to unlock cloud sync &amp; AI features on this device.
            </p>
          </div>
        </div>

        <input
          type="password"
          name="studio_passcode"
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Enter personal passcode / PIN"
          className="w-full min-h-[44px] rounded-xl border px-3.5 text-sm font-mono"
          style={{
            backgroundColor: "var(--bg-surface-alt)",
            borderColor: "var(--border-strong)",
            color: "var(--ink-primary)",
          }}
        />

        {error && (
          <div className="text-xs font-medium" style={{ color: "var(--accent-rose)" }}>
            {error}
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={verifying || !code.trim()}
            className="flex-1 min-h-[44px] rounded-xl text-xs font-bold text-white inline-flex items-center justify-center gap-2 disabled:opacity-50"
            style={{ backgroundColor: "var(--accent-terracotta)" }}
          >
            <Unlock className="w-4 h-4" />
            {verifying ? "Verifying..." : "Unlock Device"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!getSavedPasscode()) setLockedOpen(false);
            }}
            className="min-h-[44px] px-3 rounded-xl border text-xs font-semibold"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-muted)",
            }}
          >
            Offline Only
          </button>
        </div>
      </form>
    </div>
  );
}
