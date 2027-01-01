from __future__ import annotations

from pydantic import BaseModel, Field


class ProfileResponse(BaseModel):
    id: int
    name: str
    age: int
    institution: str
    degree: str
    home_location: str
    preferred_locations: list[str]
    thesis_title: str
    publications_summary: str
    graduation_date: str
    timezone: str
    weekday_hours: float
    weekend_hours: float
    weekday_start_time: str
    weekend_start_time: str
    target_pay_min_lpa: float
    communication_rating: float
    target_tracks: list[str]
    resume_text: str


class ProfileUpdateRequest(BaseModel):
    name: str | None = None
    age: int | None = None
    institution: str | None = None
    degree: str | None = None
    home_location: str | None = None
    preferred_locations: list[str] | None = None
    thesis_title: str | None = None
    publications_summary: str | None = None
    graduation_date: str | None = None
    timezone: str | None = None
    weekday_hours: float | None = Field(default=None, ge=0.5, le=16.0)
    weekend_hours: float | None = Field(default=None, ge=0.5, le=16.0)
    weekday_start_time: str | None = None
    weekend_start_time: str | None = None
    target_pay_min_lpa: float | None = None
    communication_rating: float | None = None
    target_tracks: list[str] | None = None
    resume_text: str | None = None


class SettingsResponse(BaseModel):
    api_key_configured: bool
    api_key_masked: str
    api_key_source: str
    reasoning_model: str
    fast_model: str
    enable_live_web_default: bool


class SettingsUpdateRequest(BaseModel):
    gemini_api_key: str | None = None
    clear_api_key: bool = False
    reasoning_model: str | None = None
    fast_model: str | None = None
    enable_live_web_default: bool | None = None
