"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FilePlus2, Link2, Upload } from "lucide-react";
import { API_BASE, apiFetch } from "@/lib/api";
import { useStudio } from "@/lib/context";

interface IngestedDocItem {
  id: number;
  source_type: string;
  title: string;
  preview: string;
  extracted_skills: string[];
  created_at: string;
}

export default function UniversalIngestPage() {
  const { setPageContext } = useStudio();
  const [docs, setDocs] = useState<IngestedDocItem[]>([]);
  const [sourceType, setSourceType] = useState<string>("syllabus");
  const [title, setTitle] = useState<string>("");
  const [url, setUrl] = useState<string>("");
  const [rawText, setRawText] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [createConcepts, setCreateConcepts] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [createdConcepts, setCreatedConcepts] = useState<
    Array<{ id: number; title: string }>
  >([]);

  const loadDocs = useCallback(async () => {
    const list = await apiFetch<IngestedDocItem[]>("/api/ingest/documents");
    setDocs(list);
    setPageContext({
      route: "/ingest",
      concept_title: "Universal Knowledge Ingestion Engine",
    });
  }, [setPageContext]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("source_type", sourceType);
      fd.append("title", title);
      fd.append("url", url);
      fd.append("raw_text", rawText);
      fd.append("create_concepts", createConcepts ? "true" : "false");
      if (file) fd.append("file", file);

      const res = await fetch(`${API_BASE}/api/ingest/upload`, {
        method: "POST",
        body: fd,
      });
      if (res.ok) {
        const data = await res.json();
        setCreatedConcepts(data.created_concepts || []);
        setTitle("");
        setUrl("");
        setRawText("");
        setFile(null);
        await loadDocs();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <div className="text-xs uppercase tracking-wider text-indigo-400 font-semibold flex items-center gap-1.5">
          <FilePlus2 className="w-4 h-4" />
          PDF • URL • Exam Syllabus • Research Paper • Job Description
        </div>
        <h1 className="text-2xl font-bold text-white mt-1">
          Universal Knowledge Ingestion → Dynamic Prerequisite Nodes
        </h1>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Source Type</label>
            <select
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            >
              <option value="pdf">PDF Textbook / Lecture Notes</option>
              <option value="syllabus">Govt / Technical Exam Syllabus</option>
              <option value="paper">Research Paper (QML / Anomaly Detection)</option>
              <option value="jd">Job Description</option>
              <option value="url">Web Documentation URL</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Document / Module Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., DRDO Scientist-B CS Notification 2027"
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1 flex items-center gap-1">
              <Upload className="w-3.5 h-3.5" /> Upload PDF / Text File (Optional)
            </label>
            <input
              type="file"
              accept=".pdf,.txt,.md"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-300"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1 flex items-center gap-1">
              <Link2 className="w-3.5 h-3.5" /> Or Fetch From Live URL (Optional)
            </label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">
            Or Paste Raw Notes / Syllabus / Paper Text
          </label>
          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Paste syllabus topics, equations, or technical notes here..."
            className="w-full rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs text-white"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={createConcepts}
            onChange={(e) => setCreateConcepts(e.target.checked)}
          />
          <span>
            Automatically synthesize a new Track & acyclic Prerequisite Concept Nodes in my Roadmap
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
        >
          {submitting ? "Parsing & Mapping Prerequisites..." : "Ingest & Map to Curriculum DAG"}
        </button>

        {createdConcepts.length > 0 && (
          <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/40 space-y-2 text-xs">
            <div className="font-bold text-emerald-300">
              Created {createdConcepts.length} New First-Principles Concept Nodes:
            </div>
            <div className="flex flex-wrap gap-2">
              {createdConcepts.map((c) => (
                <Link
                  key={c.id}
                  href={`/learn/${c.id}`}
                  className="px-2.5 py-1 rounded bg-slate-950 border border-emerald-500/40 text-emerald-200 hover:underline"
                >
                  Open Studio: {c.title} →
                </Link>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* Ingested Vault */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3">
        <h3 className="text-sm font-bold text-white">
          Ingested Knowledge Vault ({docs.length})
        </h3>
        <div className="space-y-2.5">
          {docs.map((d) => (
            <div
              key={d.id}
              className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">{d.title}</span>
                <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono uppercase text-[10px]">
                  {d.source_type}
                </span>
              </div>
              <p className="text-slate-400 line-clamp-2">{d.preview}</p>
              <div className="flex flex-wrap gap-1.5">
                {d.extracted_skills.map((s, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-slate-300"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
