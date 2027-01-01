"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileUp, GraduationCap, MessageSquareWarning, Send } from "lucide-react";
import { API_BASE, apiFetch } from "@/lib/api";
import { useStudio } from "@/lib/context";
import MathRenderer from "@/components/MathRenderer";
import VoiceInputButton from "@/components/VoiceInputButton";

interface IngestedDoc {
  id: number;
  source_type: string;
  title: string;
  preview: string;
  extracted_skills: string[];
}

interface VivaTurn {
  question: string;
  answer?: string;
  score_pct?: number | null;
  rigor_critique?: string;
  math_or_code_gap?: string;
  ideal_defense_bullet?: string;
}

export default function ThesisVivaPage() {
  const { setPageContext } = useStudio();
  const [docs, setDocs] = useState<IngestedDoc[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<number | null>(null);
  const [focusTopic, setFocusTopic] = useState<string>(
    "Sequential Ancilla-Reset QRC vs VQC & QSVM for Anomaly Detection"
  );
  const [uploading, setUploading] = useState<boolean>(false);

  const [currentQuestion, setCurrentQuestion] = useState<string>("");
  const [candidateAnswer, setCandidateAnswer] = useState<string>("");
  const [turns, setTurns] = useState<VivaTurn[]>([]);
  const [loadingViva, setLoadingViva] = useState<boolean>(false);

  const loadDocs = useCallback(async () => {
    const all = await apiFetch<IngestedDoc[]>("/api/ingest/documents");
    const thesisDocs = all.filter(
      (d) => d.source_type === "thesis" || d.source_type === "paper"
    );
    setDocs(thesisDocs);
    if (thesisDocs.length > 0 && !selectedDocId) {
      setSelectedDocId(thesisDocs[0].id);
    }
    setPageContext({
      route: "/thesis",
      concept_title: "MTech QML Thesis & SCES 2027 Viva Defense Simulator",
    });
  }, [selectedDocId, setPageContext]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  const handleUploadThesisPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("source_type", "thesis");
      fd.append("title", file.name);
      fd.append("create_concepts", "true");
      await fetch(`${API_BASE}/api/ingest/upload`, {
        method: "POST",
        body: fd,
      });
      await loadDocs();
    } finally {
      setUploading(false);
    }
  };

  const startViva = async () => {
    setLoadingViva(true);
    try {
      const res = await apiFetch<{ next_examiner_question: string }>(
        "/api/assessment/viva",
        {
          method: "POST",
          body: JSON.stringify({
            mode: "thesis_qml",
            focus_topic: focusTopic,
            document_id: selectedDocId,
          }),
        }
      );
      setCurrentQuestion(res.next_examiner_question);
    } finally {
      setLoadingViva(false);
    }
  };

  const submitVivaAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!candidateAnswer.trim() || !currentQuestion) return;
    setLoadingViva(true);
    try {
      const res = await apiFetch<{
        next_examiner_question: string;
        answer_score_pct: number | null;
        rigor_critique: string;
        math_or_code_gap: string;
        ideal_defense_bullet: string;
      }>("/api/assessment/viva", {
        method: "POST",
        body: JSON.stringify({
          mode: "thesis_qml",
          focus_topic: focusTopic,
          question_asked: currentQuestion,
          candidate_answer: candidateAnswer,
          document_id: selectedDocId,
        }),
      });

      setTurns((prev) => [
        {
          question: currentQuestion,
          answer: candidateAnswer,
          score_pct: res.answer_score_pct,
          rigor_critique: res.rigor_critique,
          math_or_code_gap: res.math_or_code_gap,
          ideal_defense_bullet: res.ideal_defense_bullet,
        },
        ...prev,
      ]);
      setCandidateAnswer("");
      setCurrentQuestion(res.next_examiner_question);
    } finally {
      setLoadingViva(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wider text-emerald-400 font-semibold flex items-center gap-1.5">
            <GraduationCap className="w-4 h-4" />
            Derive & Defend Every Line Unassisted • QNN • QSVM • VQC • Ancilla-QRC
          </div>
          <h1 className="text-2xl font-bold text-white mt-1">
            MTech Thesis & SCES 2027 Viva Defense Simulator
          </h1>
        </div>

        <label className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white cursor-pointer flex items-center gap-2">
          <FileUp className="w-4 h-4" />
          {uploading ? "Extracting PDF..." : "Upload Thesis / SCES 2027 PDF"}
          <input
            type="file"
            accept=".pdf,.txt,.tex,.md"
            onChange={handleUploadThesisPdf}
            className="hidden"
          />
        </label>
      </div>

      {/* Ground-Zero QML Rebuild Shortcut Pills */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2.5">
        <div className="text-xs font-bold text-slate-200">
          Direct Ground-Zero QML First-Principles Theory Modules
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { slug: "qml-complex-hilbert-dirac", label: "1. Complex Hilbert Spaces & Dirac" },
            { slug: "qml-qubits-bloch-gates", label: "2. Qubits, Bloch Sphere & SU(2)" },
            { slug: "qml-entanglement-density-partial-trace", label: "3. Density Matrices & Partial Trace" },
            { slug: "qml-vqc-qnn-parameter-shift", label: "4. VQC, QNN & Parameter-Shift" },
            { slug: "qml-qsvm-quantum-kernels", label: "5. QSVM & Quantum Kernels" },
            { slug: "qml-qrc-ancilla-reset", label: "6. Ancilla-Reset QRC & Ridge" },
            { slug: "qml-barren-plateaus-shot-noise", label: "7. Barren Plateaus & Shot Noise" },
          ].map((m) => (
            <Link
              key={m.slug}
              href={`/learn/${m.slug}`}
              className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs text-indigo-300"
            >
              {m.label} →
            </Link>
          ))}
        </div>
      </div>

      {/* Examiner Setup */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Active Thesis / Paper Document Context
            </label>
            <select
              value={selectedDocId ?? ""}
              onChange={(e) => setSelectedDocId(Number(e.target.value))}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            >
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Examiner Grill Topic
            </label>
            <select
              value={focusTopic}
              onChange={(e) => setFocusTopic(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            >
              <option>Sequential Ancilla-Reset QRC vs VQC & QSVM for Anomaly Detection</option>
              <option>CPTP Partial Trace Contraction & Fading Memory Proof</option>
              <option>McClean Barren Plateaus vs Convex Ridge Readout & Shot Noise</option>
              <option>Honest Classical Controls (RBF-SVM, Z-Score, ESN) & Zero Leakage Protocol</option>
              <option>Parameter-Shift Rule Derivation & Fidelity Kernel Concentration</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={startViva}
          disabled={loadingViva}
          className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-bold text-white flex items-center gap-2"
        >
          <MessageSquareWarning className="w-4 h-4" />
          {currentQuestion ? "Draw Fresh Examiner Question" : "Start Harsh Viva Defense Round"}
        </button>

        {currentQuestion && (
          <form onSubmit={submitVivaAnswer} className="space-y-3 pt-2">
            <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/40 space-y-1">
              <div className="text-[11px] font-bold uppercase text-amber-300">
                External Viva Examiner Question
              </div>
              <div className="text-sm text-white">
                <MathRenderer text={currentQuestion} />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-400">
                Type or speak your viva defense out loud:
              </span>
              <VoiceInputButton
                label="Speak Viva Defense (Mic)"
                onTranscriptAppend={(spoken) =>
                  setCandidateAnswer((prev) => (prev ? `${prev} ${spoken}` : spoken))
                }
              />
            </div>

            <textarea
              rows={5}
              value={candidateAnswer}
              onChange={(e) => setCandidateAnswer(e.target.value)}
              placeholder="Write your rigorous mathematical & experimental defense (include equations, trace norms, shot budgets, and classical baseline trade-offs)..."
              className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs text-white"
            />

            <button
              type="submit"
              disabled={loadingViva || !candidateAnswer.trim()}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white flex items-center gap-2"
            >
              <Send className="w-3.5 h-3.5" />
              {loadingViva ? "Examiner Grading..." : "Submit Defense & Receive Follow-Up"}
            </button>
          </form>
        )}
      </div>

      {/* Graded Viva Transcript */}
      {turns.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-white">Graded Defense Transcript</h3>
          {turns.map((t, i) => (
            <div
              key={i}
              className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-300">Q: {t.question}</span>
                <span className="px-2.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 font-mono font-bold">
                  Score: {t.score_pct}%
                </span>
              </div>
              <div className="p-2.5 rounded bg-slate-950 text-slate-300">
                <strong>Your Defense:</strong> {t.answer}
              </div>
              <div className="text-emerald-300">
                <strong>Critique:</strong> {t.rigor_critique}
              </div>
              {t.math_or_code_gap && (
                <div className="text-rose-300">
                  <strong>Gap to Close:</strong> {t.math_or_code_gap}
                </div>
              )}
              {t.ideal_defense_bullet && (
                <div className="p-2.5 rounded bg-indigo-950/40 border border-indigo-500/30 text-indigo-200">
                  <strong>Model First-Principles Defense:</strong> {t.ideal_defense_bullet}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
