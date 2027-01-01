from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.services.llm_service import stream_tutor_chat

router = APIRouter(prefix="/api/tutor", tags=["contextual sse tutor chat"])


class TutorChatRequest(BaseModel):
    message: str
    page_context: dict[str, Any] = Field(default_factory=dict)
    history: list[dict[str, str]] = Field(default_factory=list)
    use_live_web: bool = False


@router.post("/chat")
def post_tutor_chat_stream(
    payload: TutorChatRequest,
    db: Session = Depends(get_db),
) -> StreamingResponse:
    generator = stream_tutor_chat(
        db=db,
        user_message=payload.message,
        page_context=payload.page_context,
        history=payload.history,
        use_live_web=payload.use_live_web,
    )
    return StreamingResponse(
        generator,
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
