"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  ExternalLink,
  Globe,
  MessageSquare,
  Send,
} from "lucide-react";
import { getApiBase } from "@/lib/api";
import { useStudio } from "@/lib/context";
import MathRenderer from "@/components/MathRenderer";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  citations?: Array<{ title: string; url: string }>;
}

export default function TutorChatSidebar() {
  const {
    pageContext,
    chatOpen,
    setChatOpen,
    queuedTutorPrompt,
    clearQueuedTutorPrompt,
    settingsStatus,
  } = useStudio();

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "I track whichever concept, equation, or problem you have open. Ask me to derive a step from scratch, check an edge case, or explain why a test failed.",
    },
  ]);
  const [input, setInput] = useState<string>("");
  const [useLiveWeb, setUseLiveWeb] = useState<boolean>(false);
  const [streaming, setStreaming] = useState<boolean>(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (settingsStatus) {
      setUseLiveWeb(settingsStatus.enable_live_web_default);
    }
  }, [settingsStatus]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  const sendMessage = useCallback(
    async (textToSend: string) => {
      const trimmed = textToSend.trim();
      if (!trimmed || streaming) return;

      const nextHistory = [...messages, { role: "user" as const, content: trimmed }];
      setMessages([...nextHistory, { role: "assistant", content: "" }]);
      setInput("");
      setStreaming(true);

      try {
        const res = await fetch(`${getApiBase()}/api/tutor/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            page_context: pageContext,
            history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
            use_live_web: useLiveWeb,
          }),
        });

        if (!res.ok || !res.body) {
          throw new Error(`Tutor stream failed (${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n\n");
          buffer = lines.pop() || "";

          for (const block of lines) {
            const line = block.trim();
            if (!line.startsWith("data:")) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;
            try {
              const evt = JSON.parse(jsonStr);
              if (evt.type === "token") {
                setMessages((prev) => {
                  const copy = [...prev];
                  const last = copy[copy.length - 1];
                  if (last && last.role === "assistant") {
                    copy[copy.length - 1] = {
                      ...last,
                      content: last.content + evt.text,
                    };
                  }
                  return copy;
                });
              } else if (evt.type === "done") {
                setMessages((prev) => {
                  const copy = [...prev];
                  const last = copy[copy.length - 1];
                  if (last && last.role === "assistant") {
                    copy[copy.length - 1] = {
                      ...last,
                      citations: evt.citations || [],
                    };
                  }
                  return copy;
                });
              } else if (evt.type === "error") {
                setMessages((prev) => {
                  const copy = [...prev];
                  copy[copy.length - 1] = {
                    role: "assistant",
                    content: `Error: ${evt.message}`,
                  };
                  return copy;
                });
              }
            } catch {
              // ignore partial chunk
            }
          }
        }
      } catch (err) {
        setMessages((prev) => {
          const copy = [...prev];
          copy[copy.length - 1] = {
            role: "assistant",
            content: err instanceof Error ? err.message : "Failed to reach tutor.",
          };
          return copy;
        });
      } finally {
        setStreaming(false);
      }
    },
    [messages, pageContext, streaming, useLiveWeb]
  );

  useEffect(() => {
    if (queuedTutorPrompt && !streaming) {
      const p = queuedTutorPrompt;
      clearQueuedTutorPrompt();
      sendMessage(p);
    }
  }, [queuedTutorPrompt, clearQueuedTutorPrompt, sendMessage, streaming]);

  if (!chatOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/25 backdrop-blur-[1px]"
      onClick={() => setChatOpen(false)}
    >
      <aside
        className="w-full max-w-md border-l flex flex-col h-full shadow-2xl"
        style={{
          backgroundColor: "var(--bg-sidebar)",
          borderColor: "var(--border-hairline)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
      {/* Header */}
      <div
        className="px-4 py-3.5 border-b flex items-center justify-between"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div className="min-w-0">
          <div className="font-serif text-base font-semibold leading-tight" style={{ color: "var(--ink-primary)" }}>
            Margin Tutor
          </div>
          <div className="text-[11px] font-mono truncate max-w-[180px]" style={{ color: "var(--ink-muted)" }}>
            {pageContext.concept_title || pageContext.route}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setUseLiveWeb((v) => !v)}
            className="px-2 py-1 rounded-md text-[11px] font-mono font-semibold flex items-center gap-1 border transition"
            style={
              useLiveWeb
                ? {
                    backgroundColor: "var(--accent-sage-soft)",
                    borderColor: "var(--accent-sage)",
                    color: "var(--accent-sage)",
                  }
                : {
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-muted)",
                  }
            }
            title="Toggle Google Search Grounding"
          >
            <Globe className="w-3 h-3" />
            Web
          </button>
          <button
            type="button"
            onClick={() => setChatOpen(false)}
            className="p-1 rounded hover:opacity-70"
            style={{ color: "var(--ink-muted)" }}
            title="Collapse sidebar"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quick Prompts */}
      <div
        className="px-3 py-2 border-b flex flex-wrap gap-1.5"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        {[
          "Derive from scratch",
          "Small hand trace",
          "Where does this break?",
          "Debug my code",
        ].map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => sendMessage(chip)}
            disabled={streaming}
            className="px-2.5 py-1 rounded-md border text-[11px] font-medium transition hover:opacity-80"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-secondary)",
            }}
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`p-3 rounded-xl border ${m.role === "user" ? "ml-6" : "mr-2"}`}
            style={
              m.role === "user"
                ? {
                    backgroundColor: "var(--accent-terracotta-soft)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }
                : {
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }
            }
          >
            <MathRenderer text={m.content || (streaming ? "..." : "")} />

            {m.citations && m.citations.length > 0 && (
              <div
                className="mt-2.5 pt-2 border-t space-y-1"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                <div className="text-[10px] font-mono uppercase font-bold" style={{ color: "var(--accent-sage)" }}>
                  Sources
                </div>
                {m.citations.map((c, ci) => (
                  <a
                    key={ci}
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 text-[11px] hover:underline truncate"
                    style={{ color: "var(--accent-cobalt)" }}
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">{c.title}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-3 border-t"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder="Ask a question..."
            className="flex-1 rounded-lg border px-3 py-2 text-xs focus:outline-none resize-none"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="p-2.5 rounded-lg text-white disabled:opacity-40 transition"
            style={{ backgroundColor: "var(--accent-terracotta)" }}
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
      </aside>
    </div>
  );
}
