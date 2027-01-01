from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import IngestedDocument
from app.services.ingest_service import (
    extract_text_from_pdf_bytes,
    extract_text_from_url,
    ingest_content_and_map_concepts,
)

router = APIRouter(prefix="/api/ingest", tags=["universal knowledge ingestion"])


@router.get("/documents")
def list_ingested_documents(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    docs = list(db.scalars(select(IngestedDocument).order_by(desc(IngestedDocument.id)).limit(40)).all())
    return [
        {
            "id": d.id,
            "source_type": d.source_type,
            "title": d.title,
            "preview": d.raw_text[:360],
            "extracted_skills": json.loads(d.extracted_skills_json or "[]"),
            "created_at": d.created_at.isoformat(),
        }
        for d in docs
    ]


@router.post("/upload")
async def ingest_universal_document(
    source_type: str = Form(default="pdf"),
    title: str = Form(default=""),
    url: str = Form(default=""),
    raw_text: str = Form(default=""),
    create_concepts: bool = Form(default=True),
    file: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    extracted_txt = raw_text.strip()
    resolved_title = title.strip()

    if file is not None and file.filename:
        data = await file.read()
        if file.filename.lower().endswith(".pdf"):
            extracted_txt = extract_text_from_pdf_bytes(data)
        else:
            extracted_txt = data.decode("utf-8", errors="ignore")
        if not resolved_title:
            resolved_title = file.filename
    elif url.strip():
        try:
            url_title, extracted_txt = extract_text_from_url(url.strip())
            if not resolved_title:
                resolved_title = url_title
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Failed to fetch URL: {exc}") from exc

    if not extracted_txt:
        raise HTTPException(status_code=400, detail="Provide a non-empty PDF file, accessible URL, or pasted text.")

    if not resolved_title:
        resolved_title = f"Ingested {source_type.upper()} Resource"

    return ingest_content_and_map_concepts(
        db=db,
        source_type=source_type,
        title=resolved_title,
        raw_text=extracted_txt,
        create_concepts=create_concepts,
    )
