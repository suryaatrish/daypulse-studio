# FirstPrinciples Studio

Personal First-Principles AI Tutor, Live IST Daily Execution Copilot, Sandboxed Python/SQL Interview Arena, Visual Concept Lab, Guided GitHub Portfolio Builder, MTech QML Viva Defense Simulator, and May 2027 Career/Exam Engine.

---

## 1. Quick Start (Single Command)

```bash
cd "first-principles-studio"
cp .env.example .env      # Optional: paste GEMINI_API_KEY in .env (or enter it in http://localhost:3000/settings)
./start.sh
```

*(On Windows, double-click or run `start.bat`.)*

- **Frontend Workspace:** `http://localhost:3000`
- **FastAPI Interactive Docs:** `http://127.0.0.1:8000/docs`
- **SQLite Database:** `backend/data/first_principles.db`

---

## 2. Environment Setup (`.env` or `/settings`)

```env
GEMINI_API_KEY=your_key_here
GEMINI_REASONING_MODEL=gemini-2.5-pro
GEMINI_FAST_MODEL=gemini-2.5-flash
APP_TIMEZONE=Asia/Kolkata
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000
```

- **Graceful Local Mode:** If `GEMINI_API_KEY` is omitted, FirstPrinciples Studio never crashes — all pre-seeded first-principles lessons, KaTeX derivations, Plotly interactive sliders, isolated Python + Matplotlib and SQLite sandboxes, SM-2 spaced repetition, and deterministic closed-loop re-planning operate locally out of the box, with a clean banner linking to `/settings`.
- **Live Grounded Mode:** Once `GEMINI_API_KEY` is configured via `.env` or `/settings`, `llm_service.py` routes deep derivations, Viva grading, and JD skill-gap analysis to `gemini-2.5-pro` and real-time SSE Tutor Chat + hints to `gemini-2.5-flash`, with live **Google Search Grounding** citations.

---

## 3. Running Automated Backend Verification Suites

```bash
cd backend
./.venv/bin/pytest -v
```

Verifies:
1. All normalized SQLite tables + idempotent seeding of learner profile, 21-week 4-phase May 2027 curriculum (10 tracks, 44 concepts, 44 DAG edges), 24 Python/SQL Arena problems, and 2 guided Portfolio Projects.
2. DAG acyclicity enforcement rejecting cycle insertions.
3. Isolated `python -I` subprocess sandbox (5s timeout, AST import security guard, unit-test grading, headless `Agg` Matplotlib PNG base64 capture) & in-memory SQLite SQL query grading.
4. Live FastAPI endpoints, Daily Check-In adaptation, `<65%` struggle remediation trigger & `replan_logs` diff generation, JD gap push-to-plan, and SSE Tutor Chat streaming.
