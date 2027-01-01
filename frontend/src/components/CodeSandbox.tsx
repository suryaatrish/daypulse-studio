"use client";

import React, { useEffect, useState } from "react";
import Editor from "@monaco-editor/react";
import { CheckCircle2, Clock, Code2, Play, ShieldAlert, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useStudio } from "@/lib/context";

export interface SandboxTestResult {
  name: string;
  passed: boolean;
  detail: string;
}

export interface SqlTableOutput {
  columns: string[];
  rows: Array<Array<string | number | null>>;
  expected_columns: string[];
  expected_rows: Array<Array<string | number | null>>;
}

export interface SandboxRunResult {
  language: string;
  passed_tests: number;
  total_tests: number;
  all_passed: boolean;
  runtime_ms: number;
  stdout: string;
  stderr: string;
  plot_base64: string | null;
  test_results: SandboxTestResult[];
  sql_output: SqlTableOutput | null;
  mastery_update?: Record<string, unknown> | null;
}

interface CodeSandboxProps {
  language: "python" | "sql";
  initialCode: string;
  problemId?: number | null;
  drillMode?: boolean;
  submitGrade?: boolean;
  height?: string;
  onResult?: (res: SandboxRunResult) => void;
}

export default function CodeSandbox({
  language,
  initialCode,
  problemId = null,
  drillMode = true,
  submitGrade = true,
  height = "340px",
  onResult,
}: CodeSandboxProps) {
  const [code, setCode] = useState<string>(initialCode);
  const [running, setRunning] = useState<boolean>(false);
  const [result, setResult] = useState<SandboxRunResult | null>(null);
  const [usePlainEditor, setUsePlainEditor] = useState<boolean>(false);
  const { setPageContext } = useStudio();

  useEffect(() => {
    setCode(initialCode);
    setResult(null);
  }, [initialCode, problemId, language]);

  const handleCodeChange = (val: string | undefined) => {
    const next = val ?? "";
    setCode(next);
    setPageContext((prev) => ({ ...prev, code: next }));
  };

  const executeCode = async () => {
    setRunning(true);
    try {
      const res = await apiFetch<SandboxRunResult>(
        `/api/arena/run?submit_grade=${submitGrade ? "true" : "false"}`,
        {
          method: "POST",
          body: JSON.stringify({
            language,
            code,
            problem_id: problemId,
          }),
        }
      );
      setResult(res);
      setPageContext((prev) => ({
        ...prev,
        code,
        error: res.stderr || (!res.all_passed ? JSON.stringify(res.test_results) : ""),
      }));
      if (onResult) onResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Execution error";
      setResult({
        language,
        passed_tests: 0,
        total_tests: 1,
        all_passed: false,
        runtime_ms: 0,
        stdout: "",
        stderr: msg,
        plot_base64: null,
        test_results: [{ name: "API Connection", passed: false, detail: msg }],
        sql_output: null,
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-950/80 border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-xs font-mono uppercase">
            {language}
          </span>
          {drillMode && (
            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5" />
              Unassisted Drill Mode: Autocomplete OFF
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setUsePlainEditor((p) => !p)}
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 flex items-center gap-1"
            title="Switch between Monaco and fast native code editor"
          >
            <Code2 className="w-3.5 h-3.5" />
            {usePlainEditor ? "Monaco Editor" : "Fast Plain Editor"}
          </button>
          <button
            type="button"
            onClick={() => setCode(initialCode)}
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={executeCode}
            disabled={running}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 shadow-sm"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? "Running..." : problemId ? "Run & Grade Tests" : "Run in Sandbox"}
          </button>
        </div>
      </div>

      {/* Editor Surface */}
      <div className="border-b border-slate-800">
        {usePlainEditor ? (
          <textarea
            value={code}
            onChange={(e) => handleCodeChange(e.target.value)}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            style={{ height }}
            className="w-full p-4 bg-slate-950 text-slate-100 font-mono text-sm focus:outline-none resize-y"
          />
        ) : (
          <Editor
            height={height}
            language={language === "sql" ? "sql" : "python"}
            theme="vs-dark"
            value={code}
            onChange={handleCodeChange}
            loading={
              <textarea
                value={code}
                onChange={(e) => handleCodeChange(e.target.value)}
                spellCheck={false}
                style={{ height }}
                className="w-full p-4 bg-slate-950 text-slate-100 font-mono text-sm focus:outline-none"
              />
            }
            options={{
              minimap: { enabled: false },
              fontSize: 13.5,
              fontFamily: "JetBrains Mono, Menlo, Monaco, monospace",
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 4,
              quickSuggestions: drillMode ? false : true,
              suggestOnTriggerCharacters: drillMode ? false : true,
              parameterHints: { enabled: !drillMode },
              wordBasedSuggestions: drillMode ? "off" : "currentDocument",
              inlineSuggest: { enabled: !drillMode },
              acceptSuggestionOnEnter: drillMode ? "off" : "on",
              tabCompletion: drillMode ? "off" : "on",
            }}
          />
        )}
      </div>

      {/* Output & Grader Pane */}
      {result && (
        <div className="p-4 bg-slate-950/90 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {result.all_passed ? (
                <span className="px-2.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Passed {result.passed_tests}/{result.total_tests} Checks
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center gap-1.5">
                  <XCircle className="w-4 h-4" />
                  Passed {result.passed_tests}/{result.total_tests} Checks
                </span>
              )}
            </div>
            <span className="text-xs text-slate-400 font-mono flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> {result.runtime_ms} ms
            </span>
          </div>

          {/* Per-test Breakdown */}
          {result.test_results?.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {result.test_results.map((tr, idx) => (
                <div
                  key={idx}
                  className={`p-2.5 rounded-lg border text-xs ${
                    tr.passed
                      ? "bg-emerald-950/30 border-emerald-800/60 text-emerald-200"
                      : "bg-rose-950/30 border-rose-800/60 text-rose-200"
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    {tr.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    )}
                    {tr.name}
                  </div>
                  <div className="text-slate-300 mt-1 font-mono text-[11px] break-all">
                    {tr.detail}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* SQL Rendered Table */}
          {result.sql_output && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-300">
                Your Query Result ({result.sql_output.rows.length} rows)
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="min-w-full text-xs font-mono">
                  <thead className="bg-slate-900 text-slate-300">
                    <tr>
                      {result.sql_output.columns.map((c, i) => (
                        <th key={i} className="px-3 py-2 text-left border-b border-slate-800">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {result.sql_output.rows.map((r, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-900/50">
                        {r.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-1.5 text-slate-200">
                            {cell === null ? <span className="text-slate-500">NULL</span> : String(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Stdout & Stderr */}
          {result.stdout && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                Standard Output
              </div>
              <pre className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-emerald-300 overflow-x-auto">
                {result.stdout}
              </pre>
            </div>
          )}

          {result.stderr && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-rose-400 mb-1">
                Traceback / Security Diagnostics
              </div>
              <pre className="p-3 rounded-lg bg-rose-950/40 border border-rose-800/80 text-xs font-mono text-rose-200 overflow-x-auto">
                {result.stderr}
              </pre>
            </div>
          )}

          {/* Captured Matplotlib Figure */}
          {result.plot_base64 && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-indigo-300 mb-1">
                Captured Matplotlib Figure
              </div>
              <div className="p-3 rounded-lg bg-white flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`data:image/png;base64,${result.plot_base64}`}
                  alt="Captured Matplotlib Plot"
                  className="max-h-[360px] w-auto rounded"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
