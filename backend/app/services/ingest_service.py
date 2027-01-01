from __future__ import annotations

import io
import json
import re
from typing import Any

import httpx
try:
    import pdfplumber
except ImportError:
    pdfplumber = None
from bs4 import BeautifulSoup
from pydantic import BaseModel, Field
from pypdf import PdfReader
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import ConceptNode, IngestedDocument, Track
from app.services.dag_service import add_edge_safe, recompute_unlock_statuses
from app.services.llm_service import generate_structured


class ExtractedIngestSchema(BaseModel):
    suggested_track_title: str
    extracted_skills: list[str] = Field(min_length=2, max_length=12)
    ordered_concepts: list[str] = Field(min_length=2, max_length=10)


SKILL_KEYWORD_CATALOG: list[tuple[str, list[str], str]] = [
    ("Python & Backend Engineering", ["python", "oop", "generator", "asyncio", "typing"], "phase1-python-swe"),
    ("FastAPI & REST Microservices", ["fastapi", "rest", "api", "pydantic", "uvicorn", "microservice"], "phase1-python-swe"),
    ("Docker, Linux & CI/CD", ["docker", "kubernetes", "ci/cd", "github actions", "linux", "bash", "container"], "phase1-python-swe"),
    ("SQL & Window Analytics", ["sql", "postgres", "postgresql", "sqlite", "mysql", "cte", "window function", "join"], "phase1-sql-zero-to-fraud"),
    ("Data Structures & Algorithms", ["dsa", "data structures", "algorithms", "leetcode", "graph", "dynamic programming", "complexity"], "phase1-dsa-core"),
    ("Statistics & Hypothesis Testing", ["statistics", "p-value", "hypothesis", "a/b test", "confidence interval", "bayesian"], "phase1-math-statistics"),
    ("Linear Algebra & Optimization", ["linear algebra", "svd", "eigen", "convex", "gradient", "matrix"], "phase1-math-statistics"),
    ("Classical ML & Gradient Boosting", ["scikit-learn", "xgboost", "lightgbm", "random forest", "logistic regression", "svm", "pca"], "phase2-classical-ml-anomaly"),
    ("Fraud & Anomaly Detection", ["anomaly", "fraud", "isolation forest", "lof", "one-class", "cusum", "conformal", "imbalanced", "pr-auc"], "phase2-classical-ml-anomaly"),
    ("Core CS (OS, DBMS, Networks)", ["operating system", "dbms", "computer networks", "tcp", "virtual memory", "indexing", "acid"], "phase2-core-cs"),
    ("Deep Learning & PyTorch", ["pytorch", "deep learning", "neural network", "transformer", "cnn", "rnn", "autoencoder", "llm"], "phase3-deep-learning-dsa2"),
    ("Quantum Computing & QML (QNN/QSVM/VQC/QRC)", ["quantum", "qml", "qubit", "vqc", "qsvm", "qnn", "qrc", "reservoir", "hilbert", "bloch", "barren plateau"], "phase3-qml-thesis-rebuild"),
    ("Quantitative Finance & Risk", ["quant", "sharpe", "volatility", "backtest", "var", "time-series", "alpha"], "phase4-quant-finance-optional"),
]


def extract_text_from_pdf_bytes(pdf_bytes: bytes) -> str:
    pages_txt: list[str] = []
    if pdfplumber is not None:
        try:
            with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
                for page in pdf.pages[:40]:
                    t = page.extract_text() or ""
                    if t.strip():
                        pages_txt.append(t)
        except Exception:
            pass

    if not pages_txt:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        for page in reader.pages[:40]:
            t = page.extract_text() or ""
            if t.strip():
                pages_txt.append(t)

    return "\n\n".join(pages_txt).strip()


def extract_text_from_url(url: str) -> tuple[str, str]:
    resp = httpx.get(url, timeout=15.0, follow_redirects=True, headers={"User-Agent": "FirstPrinciplesStudio/1.0"})
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")
    for tag in soup(["script", "style", "noscript", "nav", "footer"]):
        tag.decompose()
    title = (soup.title.string.strip() if soup.title and soup.title.string else url)
    text = re.sub(r"\s+", " ", soup.get_text(separator=" ")).strip()
    return title[:240], text[:30000]


def detect_skills_deterministic(raw_text: str) -> list[dict[str, Any]]:
    lower = raw_text.lower()
    matched: list[dict[str, Any]] = []
    for skill_label, keywords, track_slug in SKILL_KEYWORD_CATALOG:
        hits = [kw for kw in keywords if kw in lower]
        if hits:
            matched.append({
                "skill_name": skill_label,
                "matched_keywords": hits,
                "mapped_track_slug": track_slug,
            })
    if not matched:
        matched.append({
            "skill_name": "First-Principles Technical Problem Solving",
            "matched_keywords": ["general"],
            "mapped_track_slug": "phase1-python-swe",
        })
    return matched


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s[:90] or "custom-concept"


def ingest_content_and_map_concepts(
    db: Session,
    source_type: str,
    title: str,
    raw_text: str,
    create_concepts: bool = True,
) -> dict[str, Any]:
    det_matches = detect_skills_deterministic(raw_text)
    skill_names = [m["skill_name"] for m in det_matches]

    parsed_llm, _cits, _err = generate_structured(
        db=db,
        prompt=(
            f"Extract key technical skills and an ordered prerequisite sequence of 3 to 6 concrete study concepts "
            f"from this {source_type} document titled '{title}':\n\n{raw_text[:8000]}"
        ),
        schema_cls=ExtractedIngestSchema,
        tier="fast",
        use_google_search=False,
    )

    if parsed_llm is not None:
        skill_names = parsed_llm.extracted_skills
        concept_titles = parsed_llm.ordered_concepts
        track_title = parsed_llm.suggested_track_title
    else:
        # Clean deterministic extraction from headings / bullet lines or detected skill catalog
        lines = [ln.strip(" -•*\t") for ln in raw_text.splitlines() if 10 <= len(ln.strip()) <= 95]
        heading_candidates = [ln for ln in lines if not ln.endswith(".")][:5]
        concept_titles = heading_candidates if len(heading_candidates) >= 2 else [
            f"{m['skill_name']} — Core Invariants & Drill" for m in det_matches[:4]
        ]
        track_title = f"Ingested Track: {title[:60]}"

    doc = IngestedDocument(
        source_type=source_type,
        title=title[:255],
        raw_text=raw_text[:60000],
        extracted_skills_json=json.dumps(skill_names),
    )
    db.add(doc)
    db.flush()

    created_nodes: list[dict[str, Any]] = []
    if create_concepts and concept_titles:
        tr_slug = _slugify(f"ingested-{title[:40]}-{doc.id}")
        tr = Track(
            slug=tr_slug,
            title=track_title[:210],
            priority_weight=8 if source_type in {"jd", "syllabus", "thesis", "paper"} else 6,
            phase=2 if source_type == "jd" else 4,
            target_completion_week=14 if source_type == "jd" else 19,
            description=f"Dynamically generated from ingested {source_type}: {title}",
        )
        db.add(tr)
        db.flush()

        prev_node_id: int | None = None
        for idx, c_title in enumerate(concept_titles[:6], start=1):
            base_slug = _slugify(f"ing-{doc.id}-{idx}-{c_title[:45]}")
            existing = db.scalar(select(ConceptNode).where(ConceptNode.slug == base_slug))
            if existing:
                node = existing
            else:
                node = ConceptNode(
                    track_id=tr.id,
                    slug=base_slug,
                    title=c_title[:230],
                    difficulty=min(5, 2 + (idx // 2)),
                    estimated_minutes=90,
                    mastery_score=10.0,
                    status="available" if idx == 1 else "locked",
                    is_critical_path=(source_type in {"jd", "thesis", "paper"}),
                )
                db.add(node)
                db.flush()

            if prev_node_id is not None and prev_node_id != node.id:
                add_edge_safe(db, prev_node_id, node.id, "hard_prereq")
            prev_node_id = node.id
            created_nodes.append({"id": node.id, "slug": node.slug, "title": node.title})

        recompute_unlock_statuses(db)

    db.commit()
    db.refresh(doc)
    return {
        "document_id": doc.id,
        "title": doc.title,
        "source_type": doc.source_type,
        "extracted_skills": skill_names,
        "created_concepts": created_nodes,
    }
