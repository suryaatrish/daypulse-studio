from __future__ import annotations

import asyncio
import hashlib
import wave
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import DATA_DIR
from app.db.database import get_db
from app.services.llm_service import resolve_api_config

router = APIRouter(prefix="/api/tts", tags=["tts"])

TTS_CACHE_DIR = DATA_DIR / "tts_cache"
TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)

# Serialize upstream TTS calls so concurrent prefetches never trigger 503 rate limits
_EDGE_SEM = asyncio.Semaphore(1)
_GEMINI_SEM = asyncio.Semaphore(2)

STUDIO_VOICES = [
    {
        "id": "gemini:Charon",
        "label": "Charon · Warm Mentor (Gemini Studio)",
        "engine": "gemini",
        "voice_name": "Charon",
    },
    {
        "id": "gemini:Kore",
        "label": "Kore · Crisp Tutor (Gemini Studio)",
        "engine": "gemini",
        "voice_name": "Kore",
    },
    {
        "id": "gemini:Puck",
        "label": "Puck · Engaging Explainer (Gemini Studio)",
        "engine": "gemini",
        "voice_name": "Puck",
    },
    {
        "id": "gemini:Fenrir",
        "label": "Fenrir · Deep Calm Focus (Gemini Studio)",
        "engine": "gemini",
        "voice_name": "Fenrir",
    },
    {
        "id": "gemini:Aoede",
        "label": "Aoede · Natural Storyteller (Gemini Studio)",
        "engine": "gemini",
        "voice_name": "Aoede",
    },
    {
        "id": "gemini:Zephyr",
        "label": "Zephyr · Bright & Clear (Gemini Studio)",
        "engine": "gemini",
        "voice_name": "Zephyr",
    },
    {
        "id": "edge:en-US-AndrewMultilingualNeural",
        "label": "Andrew · Documentary (Edge Neural)",
        "engine": "edge",
        "voice_name": "en-US-AndrewMultilingualNeural",
    },
    {
        "id": "edge:en-US-AvaMultilingualNeural",
        "label": "Ava · Expressive (Edge Neural)",
        "engine": "edge",
        "voice_name": "en-US-AvaMultilingualNeural",
    },
]

VOICE_MAP = {v["id"]: v for v in STUDIO_VOICES}


class SpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4500)
    voice: str = Field(default="gemini:Charon")
    rate: float = Field(default=1.0, ge=0.75, le=1.6)


def _write_pcm_to_wav(pcm_bytes: bytes, wav_path: Path, sample_rate: int = 24000) -> None:
    tmp_path = wav_path.with_suffix(".tmp.wav")
    with wave.open(str(tmp_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)  # 16-bit signed PCM (audio/L16)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    tmp_path.replace(wav_path)


def _synthesize_gemini_sync(api_key: str, voice_name: str, text: str) -> bytes:
    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(api_version="v1beta"),
    )
    prompt = (
        "Narrate the following study explanation aloud like a warm, articulate human tutor "
        "(similar to 3Blue1Brown or a great podcast host). Use natural pacing, gentle pauses "
        "between ideas, and clear emphasis. Read ONLY the text below verbatim without adding "
        "extra commentary:\n\n"
        f"{text}"
    )
    resp = client.models.generate_content(
        model="gemini-2.5-flash-preview-tts",
        contents=prompt,
        config=types.GenerateContentConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice_name)
                )
            ),
        ),
    )
    candidates = getattr(resp, "candidates", None) or []
    if not candidates:
        raise RuntimeError("Gemini TTS returned no candidates")
    parts = getattr(candidates[0].content, "parts", None) or []
    for p in parts:
        inline = getattr(p, "inline_data", None)
        if inline and getattr(inline, "data", None):
            return bytes(inline.data)
    raise RuntimeError("Gemini TTS returned no inline audio data")


async def _synthesize_edge(voice_name: str, text: str, mp3_path: Path) -> None:
    import edge_tts

    async with _EDGE_SEM:
        if mp3_path.exists() and mp3_path.stat().st_size > 256:
            return
        last_err: Exception | None = None
        for attempt in range(3):
            try:
                tmp_path = mp3_path.with_suffix(".tmp.mp3")
                comm = edge_tts.Communicate(text=text, voice=voice_name, rate="+0%")
                await comm.save(str(tmp_path))
                if tmp_path.exists() and tmp_path.stat().st_size > 256:
                    tmp_path.replace(mp3_path)
                    return
                raise RuntimeError("Edge TTS produced empty file")
            except Exception as exc:
                last_err = exc
                await asyncio.sleep(0.5 * (attempt + 1))
        raise RuntimeError(f"Edge TTS failed after retries: {last_err}")


@router.get("/voices")
def list_studio_voices():
    return {"voices": STUDIO_VOICES}


@router.post("/speak")
async def synthesize_speech(payload: SpeakRequest, db: Session = Depends(get_db)):
    text = payload.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is empty.")

    voice_meta = VOICE_MAP.get(payload.voice, VOICE_MAP["gemini:Charon"])
    engine = voice_meta["engine"]
    voice_name = voice_meta["voice_name"]

    cfg = resolve_api_config(db)
    api_key = cfg.get("api_key", "")

    # 1. Primary path: Gemini 2.5 Flash Native Studio Audio (WAV cached on disk)
    if engine == "gemini" and api_key:
        cache_key = hashlib.sha256(f"gemini|{voice_name}|{text}".encode("utf-8")).hexdigest()[:32]
        wav_path = TTS_CACHE_DIR / f"{cache_key}.wav"
        if wav_path.exists() and wav_path.stat().st_size > 512:
            return FileResponse(
                path=wav_path,
                media_type="audio/wav",
                headers={"X-TTS-Engine": "gemini-studio", "X-TTS-Cache": "hit"},
            )
        try:
            async with _GEMINI_SEM:
                if not wav_path.exists() or wav_path.stat().st_size <= 512:
                    pcm_bytes = await asyncio.to_thread(
                        _synthesize_gemini_sync, api_key, voice_name, text
                    )
                    _write_pcm_to_wav(pcm_bytes, wav_path, sample_rate=24000)
            return FileResponse(
                path=wav_path,
                media_type="audio/wav",
                headers={"X-TTS-Engine": "gemini-studio", "X-TTS-Cache": "miss"},
            )
        except Exception:
            # Seamlessly fall back to serialized Edge Neural (never robotic browser TTS)
            voice_name = "en-US-AndrewMultilingualNeural"

    # 2. Secondary / Edge Neural path (serialized behind semaphore + retries)
    edge_voice = voice_name if engine == "edge" else "en-US-AndrewMultilingualNeural"
    cache_key = hashlib.sha256(f"edge|{edge_voice}|{text}".encode("utf-8")).hexdigest()[:32]
    mp3_path = TTS_CACHE_DIR / f"{cache_key}.mp3"
    if not mp3_path.exists() or mp3_path.stat().st_size <= 256:
        try:
            await _synthesize_edge(edge_voice, text, mp3_path)
        except Exception as exc:
            raise HTTPException(
                status_code=503,
                detail=f"Studio TTS unavailable: {exc}",
            ) from exc

    return FileResponse(
        path=mp3_path,
        media_type="audio/mpeg",
        headers={"X-TTS-Engine": "edge-neural"},
    )
