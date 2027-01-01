from __future__ import annotations

import ast
import json
import sqlite3
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

from app.config import DATA_DIR, settings

PERSISTENT_MPL_CACHE = DATA_DIR / "mpl_cache"
PERSISTENT_MPL_CACHE.mkdir(parents=True, exist_ok=True)

BLOCKED_MODULES: set[str] = {
    "subprocess",
    "shutil",
    "socket",
    "requests",
    "urllib",
    "urllib3",
    "http",
    "ftplib",
    "smtplib",
    "telnetlib",
    "ctypes",
    "importlib",
    "pty",
    "resource",
    "signal",
    "multiprocessing",
    "threading",
    "webbrowser",
    "pip",
    "ensurepip",
    "venv",
}

BLOCKED_CALL_NAMES: set[str] = {
    "eval",
    "exec",
    "compile",
    "__import__",
    "breakpoint",
    "input",
}

BLOCKED_OS_ATTRS: set[str] = {
    "system",
    "popen",
    "spawnl",
    "spawnle",
    "spawnlp",
    "spawnlpe",
    "spawnv",
    "spawnve",
    "spawnvp",
    "spawnvpe",
    "execl",
    "execle",
    "execlp",
    "execlpe",
    "execv",
    "execve",
    "execvp",
    "execvpe",
    "fork",
    "kill",
    "remove",
    "unlink",
    "rmdir",
    "removedirs",
}


class SandboxSecurityError(ValueError):
    """Raised when user code violates AST sandbox rules."""


def validate_python_ast(code: str) -> None:
    try:
        tree = ast.parse(code)
    except SyntaxError:
        # Let normal Python execution surface clean syntax error line numbers
        return

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root_mod = alias.name.split(".")[0]
                if root_mod in BLOCKED_MODULES:
                    raise SandboxSecurityError(
                        f"Blocked import '{alias.name}': network/process/system modules are disabled in sandbox."
                    )
        elif isinstance(node, ast.ImportFrom):
            if node.module:
                root_mod = node.module.split(".")[0]
                if root_mod in BLOCKED_MODULES:
                    raise SandboxSecurityError(
                        f"Blocked import from '{node.module}': network/process/system modules are disabled in sandbox."
                    )
                if root_mod == "os":
                    for alias in node.names:
                        if alias.name in BLOCKED_OS_ATTRS or alias.name == "*":
                            raise SandboxSecurityError(
                                f"Blocked 'from os import {alias.name}' in sandbox."
                            )
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in BLOCKED_CALL_NAMES:
                raise SandboxSecurityError(
                    f"Blocked builtin call '{node.func.id}()' in sandbox."
                )
            if isinstance(node.func, ast.Attribute):
                if node.func.attr in BLOCKED_OS_ATTRS:
                    if isinstance(node.func.value, ast.Name) and node.func.value.id in {"os", "posix"}:
                        raise SandboxSecurityError(
                            f"Blocked system call 'os.{node.func.attr}()' in sandbox."
                        )
        elif isinstance(node, ast.Attribute):
            if node.attr in {"__subclasses__", "__builtins__", "__globals__", "__loader__"}:
                raise SandboxSecurityError(
                    f"Blocked reflection attribute '{node.attr}' in sandbox."
                )


_HARNESS_TEMPLATE = r'''
import base64
import io
import json
import math
import sys
import time
import traceback

with open("test_spec.json", "r", encoding="utf-8") as _sf:
    _INIT_SPEC = json.load(_sf)
with open("user_solution.py", "r", encoding="utf-8") as _uf:
    _INIT_SRC = _uf.read()

_NEEDS_MPL = bool(
    _INIT_SPEC.get("expects_plot")
    or ("matplotlib" in _INIT_SRC)
    or ("plt." in _INIT_SRC)
)
_NEEDS_NP = bool(
    _NEEDS_MPL
    or ("numpy" in _INIT_SRC)
    or ("np." in _INIT_SRC)
    or ("scipy" in _INIT_SRC)
    or ("sklearn" in _INIT_SRC)
    or ("pandas" in _INIT_SRC)
)

np = None
plt = None
if _NEEDS_NP:
    import numpy as np

_CAPTURED_PLOT_B64 = None

def _capture_current_figure():
    global _CAPTURED_PLOT_B64
    if plt is None and "matplotlib.pyplot" in sys.modules:
        figs_mod = sys.modules["matplotlib.pyplot"]
    else:
        figs_mod = plt
    if figs_mod is None:
        return
    figs = figs_mod.get_fignums()
    if not figs:
        return
    fig = figs_mod.figure(figs[-1])
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=130, bbox_inches="tight")
    buf.seek(0)
    _CAPTURED_PLOT_B64 = base64.b64encode(buf.read()).decode("ascii")

if _NEEDS_MPL:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    def _patched_show(*args, **kwargs):
        _capture_current_figure()

    _orig_savefig = plt.savefig
    def _patched_savefig(*args, **kwargs):
        _capture_current_figure()
        if args and isinstance(args[0], io.BytesIO):
            return _orig_savefig(*args, **kwargs)

    plt.show = _patched_show
    plt.savefig = _patched_savefig

def _values_equal(actual, expected, tol=1e-5):
    if np is not None and isinstance(actual, np.ndarray):
        actual = actual.tolist()
    if np is not None and isinstance(expected, np.ndarray):
        expected = expected.tolist()
    if isinstance(expected, float) or isinstance(actual, float):
        try:
            if actual is None or expected is None:
                return actual is expected
            return math.isclose(float(actual), float(expected), rel_tol=tol, abs_tol=tol)
        except Exception:
            return actual == expected
    if isinstance(expected, (list, tuple)) and isinstance(actual, (list, tuple)):
        if len(actual) != len(expected):
            return False
        return all(_values_equal(a, b, tol) for a, b in zip(actual, expected))
    if isinstance(expected, dict) and isinstance(actual, dict):
        if set(actual.keys()) != set(expected.keys()):
            return False
        return all(_values_equal(actual[k], expected[k], tol) for k in expected)
    return actual == expected

def _main():
    spec = _INIT_SPEC
    ns = {"__name__": "__main__"}
    if np is not None:
        ns["np"] = np
    if plt is not None:
        ns["plt"] = plt
    t0 = time.perf_counter()
    exec_err = ""
    test_results = []
    passed = 0
    total = 0

    try:
        user_src = _INIT_SRC
        code_obj = compile(user_src, "solution.py", "exec")
        exec(code_obj, ns, ns)
        _capture_current_figure()
    except Exception:
        exec_err = traceback.format_exc()

    tests = spec.get("tests") or []
    entry_fn = spec.get("entry_fn")
    custom_assertions = spec.get("assertion_code")
    assertion_list = spec.get("assertion_list") or []
    setup_code = spec.get("setup_code") or ""

    if not exec_err:
        if setup_code:
            try:
                exec(compile(setup_code, "setup.py", "exec"), ns, ns)
            except Exception as exc:
                exec_err = f"Setup error: {exc}"

    if not exec_err:
        if entry_fn and tests:
            total = len(tests)
            fn = ns.get(entry_fn)
            if not callable(fn):
                for idx, tc in enumerate(tests, start=1):
                    test_results.append({
                        "name": tc.get("name", f"Test {idx}"),
                        "passed": False,
                        "detail": f"Function '{entry_fn}' was not defined."
                    })
            else:
                for idx, tc in enumerate(tests, start=1):
                    t_name = tc.get("name", f"Test {idx}")
                    args = tc.get("args", [])
                    kwargs = tc.get("kwargs", {})
                    expected = tc.get("expected")
                    tol = float(tc.get("tol", 1e-5))
                    try:
                        actual = fn(*args, **kwargs)
                        _capture_current_figure()
                        ok = _values_equal(actual, expected, tol=tol)
                        if ok:
                            passed += 1
                            test_results.append({
                                "name": t_name,
                                "passed": True,
                                "detail": "Passed"
                            })
                        else:
                            test_results.append({
                                "name": t_name,
                                "passed": False,
                                "detail": f"Expected {repr(expected)}, got {repr(actual)}"
                            })
                    except Exception as exc:
                        test_results.append({
                            "name": t_name,
                            "passed": False,
                            "detail": f"Raised {type(exc).__name__}: {exc}"
                        })
        elif assertion_list:
            total = len(assertion_list)
            for idx, stmt in enumerate(assertion_list, start=1):
                try:
                    exec(compile(stmt, f"test_{idx}.py", "exec"), ns, ns)
                    passed += 1
                    test_results.append({
                        "name": f"Unit Test {idx}",
                        "passed": True,
                        "detail": stmt[:120],
                    })
                except Exception as exc:
                    test_results.append({
                        "name": f"Unit Test {idx}",
                        "passed": False,
                        "detail": f"{type(exc).__name__}: {exc} | {stmt[:100]}",
                    })
        elif custom_assertions:
            total = 1
            try:
                exec(compile(custom_assertions, "assertions.py", "exec"), ns, ns)
                _capture_current_figure()
                passed = 1
                test_results.append({"name": "Benchmark Test Suite", "passed": True, "detail": "All assertions passed"})
            except Exception as exc:
                passed = 0
                test_results.append({
                    "name": "Benchmark Test Suite",
                    "passed": False,
                    "detail": f"{type(exc).__name__}: {exc}"
                })
        else:
            # Scratchpad execution mode
            total = 1
            passed = 1
            test_results.append({"name": "Script Execution", "passed": True, "detail": "Executed cleanly"})
    else:
        total = max(1, len(tests))
        passed = 0
        test_results.append({"name": "Runtime / Syntax", "passed": False, "detail": "Execution raised an error"})

    if spec.get("expects_plot"):
        total += 1
        if _CAPTURED_PLOT_B64:
            passed += 1
            test_results.append({"name": "Matplotlib Plot Capture", "passed": True, "detail": "Figure rendered"})
        else:
            test_results.append({
                "name": "Matplotlib Plot Capture",
                "passed": False,
                "detail": "Expected a Matplotlib figure (call plt.plot(...) / plt.show())."
            })

    dt_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    if plt is not None:
        plt.close("all")
    out_payload = {
        "passed_tests": passed,
        "total_tests": total,
        "runtime_ms": dt_ms,
        "exec_err": exec_err,
        "plot_base64": _CAPTURED_PLOT_B64,
        "test_results": test_results,
    }
    with open("result_meta.json", "w", encoding="utf-8") as rf:
        json.dump(out_payload, rf)

if __name__ == "__main__":
    _main()
'''


def run_python_sandbox(
    code: str,
    test_spec: dict[str, Any] | None = None,
    timeout_seconds: int | None = None,
) -> dict[str, Any]:
    timeout = timeout_seconds or settings.sandbox_timeout_seconds

    try:
        validate_python_ast(code)
    except SandboxSecurityError as sec_err:
        return {
            "language": "python",
            "passed_tests": 0,
            "total_tests": 1,
            "all_passed": False,
            "runtime_ms": 0.0,
            "stdout": "",
            "stderr": f"SandboxSecurityError: {sec_err}",
            "plot_base64": None,
            "test_results": [
                {"name": "AST Security Check", "passed": False, "detail": str(sec_err)}
            ],
            "sql_output": None,
        }

    with tempfile.TemporaryDirectory(prefix="fps_py_sbx_") as tmpdir:
        tmp_path = Path(tmpdir)

        (tmp_path / "user_solution.py").write_text(code, encoding="utf-8")
        (tmp_path / "test_spec.json").write_text(
            json.dumps(test_spec or {}), encoding="utf-8"
        )
        harness_path = tmp_path / "_runner_harness.py"
        harness_path.write_text(_HARNESS_TEMPLATE, encoding="utf-8")

        env = {
            "MPLBACKEND": "Agg",
            "MPLCONFIGDIR": str(PERSISTENT_MPL_CACHE),
            "PYTHONNOUSERSITE": "1",
            "PYTHONDONTWRITEBYTECODE": "1",
            "HOME": str(tmp_path),
            "PATH": "/usr/bin:/bin",
        }

        t_wall = time.perf_counter()
        try:
            proc = subprocess.run(
                [sys.executable, "-I", str(harness_path)],
                cwd=str(tmp_path),
                env=env,
                timeout=timeout,
                capture_output=True,
                text=True,
            )
        except subprocess.TimeoutExpired as te:
            dt_ms = round((time.perf_counter() - t_wall) * 1000.0, 2)
            return {
                "language": "python",
                "passed_tests": 0,
                "total_tests": 1,
                "all_passed": False,
                "runtime_ms": dt_ms,
                "stdout": (te.stdout or "") if isinstance(te.stdout, str) else "",
                "stderr": f"TimeoutExpired: Execution exceeded {timeout}s limit (possible infinite loop).",
                "plot_base64": None,
                "test_results": [
                    {
                        "name": "Time Limit Check",
                        "passed": False,
                        "detail": f"Timed out after {timeout} seconds.",
                    }
                ],
                "sql_output": None,
            }

        meta_file = tmp_path / "result_meta.json"
        if meta_file.exists():
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
            stderr_combined = (proc.stderr or "") + (meta.get("exec_err") or "")
            passed = int(meta["passed_tests"])
            total = int(meta["total_tests"])
            return {
                "language": "python",
                "passed_tests": passed,
                "total_tests": total,
                "all_passed": total > 0 and passed == total and not meta.get("exec_err"),
                "runtime_ms": float(meta["runtime_ms"]),
                "stdout": (proc.stdout or "")[:12000],
                "stderr": stderr_combined[:12000],
                "plot_base64": meta.get("plot_base64"),
                "test_results": meta.get("test_results", []),
                "sql_output": None,
            }

        dt_ms = round((time.perf_counter() - t_wall) * 1000.0, 2)
        return {
            "language": "python",
            "passed_tests": 0,
            "total_tests": 1,
            "all_passed": False,
            "runtime_ms": dt_ms,
            "stdout": (proc.stdout or "")[:12000],
            "stderr": (proc.stderr or "Subprocess exited without result metadata.")[:12000],
            "plot_base64": None,
            "test_results": [
                {"name": "Runner Process", "passed": False, "detail": f"Exit code {proc.returncode}"}
            ],
            "sql_output": None,
        }


def _normalize_sql_cell(val: Any) -> str | int | float | None:
    if val is None:
        return None
    if isinstance(val, float):
        return round(val, 4)
    if isinstance(val, (int, str)):
        return val
    return str(val)


def _normalize_sql_rows(rows: list[tuple[Any, ...]]) -> list[list[str | int | float | None]]:
    return [[_normalize_sql_cell(c) for c in row] for row in rows]


def run_sql_sandbox(
    query: str,
    test_spec: dict[str, Any] | None = None,
) -> dict[str, Any]:
    spec = test_spec or {}
    schema_sql = spec.get("schema_sql", "")
    seed_sql = spec.get("seed_sql", "")
    expected_sql = spec.get("expected_sql", "")
    order_matters = bool(spec.get("order_matters", True))

    stripped = query.strip()
    if not stripped:
        return {
            "language": "sql",
            "passed_tests": 0,
            "total_tests": 1,
            "all_passed": False,
            "runtime_ms": 0.0,
            "stdout": "",
            "stderr": "Empty SQL query.",
            "plot_base64": None,
            "test_results": [{"name": "Query Non-Empty", "passed": False, "detail": "Query is empty"}],
            "sql_output": None,
        }

    # Block ATTACH / PRAGMA write escapes
    upper_q = stripped.upper()
    for forbidden in ("ATTACH ", "DETACH ", "PRAGMA "):
        if forbidden in upper_q:
            return {
                "language": "sql",
                "passed_tests": 0,
                "total_tests": 1,
                "all_passed": False,
                "runtime_ms": 0.0,
                "stdout": "",
                "stderr": f"Blocked SQL keyword: {forbidden.strip()}",
                "plot_base64": None,
                "test_results": [
                    {"name": "SQL Safety Check", "passed": False, "detail": f"Keyword {forbidden.strip()} is disabled."}
                ],
                "sql_output": None,
            }

    conn = sqlite3.connect(":memory:")
    t0 = time.perf_counter()
    try:
        if schema_sql:
            conn.executescript(schema_sql)
        if seed_sql:
            conn.executescript(seed_sql)

        # Prevent infinite recursive CTE loops (~500,000 VM opcodes limit)
        steps = {"count": 0}
        max_steps = 500_000

        def _progress_guard() -> int:
            steps["count"] += 1
            if steps["count"] > max_steps or (time.perf_counter() - t0) > 4.5:
                return 1
            return 0

        conn.set_progress_handler(_progress_guard, 2000)

        cur = conn.cursor()
        cur.execute(stripped)
        user_cols = [desc[0] for desc in (cur.description or [])]
        user_rows = _normalize_sql_rows(cur.fetchall())
        dt_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        if not expected_sql:
            return {
                "language": "sql",
                "passed_tests": 1,
                "total_tests": 1,
                "all_passed": True,
                "runtime_ms": dt_ms,
                "stdout": f"Returned {len(user_rows)} row(s).",
                "stderr": "",
                "plot_base64": None,
                "test_results": [
                    {"name": "SQL Scratch Query", "passed": True, "detail": f"{len(user_rows)} row(s) returned"}
                ],
                "sql_output": {
                    "columns": user_cols,
                    "rows": user_rows[:200],
                    "expected_columns": [],
                    "expected_rows": [],
                },
            }

        # Run expected reference query on a clean in-memory DB so user DML couldn't mutate state
        ref_conn = sqlite3.connect(":memory:")
        try:
            if schema_sql:
                ref_conn.executescript(schema_sql)
            if seed_sql:
                ref_conn.executescript(seed_sql)
            ref_cur = ref_conn.cursor()
            ref_cur.execute(expected_sql)
            exp_cols = [desc[0] for desc in (ref_cur.description or [])]
            exp_rows = _normalize_sql_rows(ref_cur.fetchall())
        finally:
            ref_conn.close()

        test_results: list[dict[str, Any]] = []
        passed = 0
        total = 3

        # Check 1: Column count
        if len(user_cols) == len(exp_cols):
            passed += 1
            test_results.append({
                "name": "Column Count & Projection",
                "passed": True,
                "detail": f"Matched {len(exp_cols)} column(s): {', '.join(user_cols)}",
            })
        else:
            test_results.append({
                "name": "Column Count & Projection",
                "passed": False,
                "detail": f"Expected {len(exp_cols)} columns ({', '.join(exp_cols)}), got {len(user_cols)} ({', '.join(user_cols)}).",
            })

        # Check 2: Row count
        if len(user_rows) == len(exp_rows):
            passed += 1
            test_results.append({
                "name": "Row Count",
                "passed": True,
                "detail": f"Matched {len(exp_rows)} row(s).",
            })
        else:
            test_results.append({
                "name": "Row Count",
                "passed": False,
                "detail": f"Expected {len(exp_rows)} row(s), got {len(user_rows)} row(s).",
            })

        # Check 3: Exact cell values
        if order_matters:
            values_match = user_rows == exp_rows
        else:
            values_match = sorted(map(str, user_rows)) == sorted(map(str, exp_rows))

        if values_match and len(user_cols) == len(exp_cols):
            passed += 1
            test_results.append({
                "name": "Result Set Accuracy" + (" (Order-Sensitive)" if order_matters else ""),
                "passed": True,
                "detail": "All rows and values match expected output.",
            })
        else:
            diff_msg = "Row values or ordering differ from expected output."
            for idx, (u_r, e_r) in enumerate(zip(user_rows, exp_rows)):
                if u_r != e_r:
                    diff_msg = f"First mismatch at row {idx + 1}: expected {e_r}, got {u_r}."
                    break
            test_results.append({
                "name": "Result Set Accuracy" + (" (Order-Sensitive)" if order_matters else ""),
                "passed": False,
                "detail": diff_msg,
            })

        return {
            "language": "sql",
            "passed_tests": passed,
            "total_tests": total,
            "all_passed": passed == total,
            "runtime_ms": dt_ms,
            "stdout": f"Returned {len(user_rows)} row(s) in {dt_ms} ms.",
            "stderr": "",
            "plot_base64": None,
            "test_results": test_results,
            "sql_output": {
                "columns": user_cols,
                "rows": user_rows[:200],
                "expected_columns": exp_cols,
                "expected_rows": exp_rows[:200],
            },
        }
    except Exception as exc:
        dt_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return {
            "language": "sql",
            "passed_tests": 0,
            "total_tests": 1,
            "all_passed": False,
            "runtime_ms": dt_ms,
            "stdout": "",
            "stderr": f"SQLite Error: {exc}",
            "plot_base64": None,
            "test_results": [{"name": "SQL Execution", "passed": False, "detail": str(exc)}],
            "sql_output": None,
        }
    finally:
        conn.close()
