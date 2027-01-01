from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class SandboxRunRequest(BaseModel):
    language: Literal["python", "sql"] = "python"
    code: str
    problem_id: int | None = None
    study_block_id: int | None = None


class TestCaseResult(BaseModel):
    name: str
    passed: bool
    detail: str


class SqlTableOutput(BaseModel):
    columns: list[str]
    rows: list[list[str | int | float | None]]
    expected_columns: list[str] = Field(default_factory=list)
    expected_rows: list[list[str | int | float | None]] = Field(default_factory=list)


class SandboxRunResponse(BaseModel):
    language: str
    passed_tests: int
    total_tests: int
    all_passed: bool
    runtime_ms: float
    stdout: str
    stderr: str
    plot_base64: str | None = None
    test_results: list[TestCaseResult] = Field(default_factory=list)
    sql_output: SqlTableOutput | None = None
    mastery_update: dict | None = None


class GenerateArenaProblemRequest(BaseModel):
    language: Literal["python", "sql"] = "python"
    topic: str = "Sliding Window Anomaly Detection"
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    concept_id: int | None = None
