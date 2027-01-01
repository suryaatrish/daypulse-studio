"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceInputButtonProps {
  onTranscriptAppend: (spokenText: string) => void;
  label?: string;
}

export default function VoiceInputButton({
  onTranscriptAppend,
  label = "Speak Answer (Voice Feynman)",
}: VoiceInputButtonProps) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      if (recRef.current) {
        try {
          recRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const toggleListening = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      setInterim("");
      return;
    }

    setErrorMsg("");
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg("Browser speech recognition unavailable — use Chrome/Edge or type directly.");
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let finalChunk = "";
        let interimChunk = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const text = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            finalChunk += text + " ";
          } else {
            interimChunk += text;
          }
        }
        setInterim(interimChunk.trim());
        if (finalChunk.trim()) {
          onTranscriptAppend(finalChunk.trim());
        }
      };

      rec.onerror = (ev) => {
        if (ev.error && ev.error !== "no-speech" && ev.error !== "aborted") {
          setErrorMsg(`Mic error: ${ev.error}`);
        }
        setListening(false);
      };

      rec.onend = () => {
        setListening(false);
        setInterim("");
      };

      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setErrorMsg("Could not access microphone. Check browser mic permissions.");
      setListening(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={toggleListening}
        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition ${
          listening
            ? "bg-rose-600 border-rose-500 text-white animate-pulse"
            : "bg-slate-950 border-slate-700 text-emerald-300 hover:bg-slate-800"
        }`}
      >
        {listening ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
        {listening ? "Stop Dictation (Listening...)" : label}
      </button>

      {interim && (
        <span className="text-[11px] italic text-amber-300 truncate max-w-md">
          Hearing: “{interim}”
        </span>
      )}

      {errorMsg && <span className="text-[11px] text-rose-400">{errorMsg}</span>}
    </div>
  );
}
