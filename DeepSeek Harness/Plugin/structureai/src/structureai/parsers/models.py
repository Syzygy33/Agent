"""工程资料解析的标准化数据模型。

设计原则：
1. 所有解析器统一输出 ParsedEngineeringData。
2. 每个识别参数都带来源追踪（文件、SHA256、页码、CAD 图层）。
3. 每个参数带置信度；关键参数未经人工确认不得进入正式计算模型。
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

SourceKind = Literal["dxf", "pdf_text", "pdf_ocr", "excel", "manual", "dwg_converted"]

ConfidenceLevel = Literal["high", "medium", "low"]


class SourceRef(BaseModel):
    """来源追踪：文件 + SHA256 + 页码/图层。"""

    model_config = ConfigDict(extra="forbid")

    file_name: str
    sha256: str
    source_kind: SourceKind
    page: int | None = None
    cad_layer: str | None = None
    location: str | None = None
    raw_text: str | None = None

    def describe(self) -> str:
        parts = [self.file_name[:60], f"sha256={self.sha256[:12]}"]
        if self.page is not None:
            parts.append(f"page={self.page}")
        if self.cad_layer:
            parts.append(f"layer={self.cad_layer}")
        if self.location:
            parts.append(f"at={self.location}")
        return " | ".join(parts)


class RecognizedParameter(BaseModel):
    """一条识别出的工程参数。"""

    model_config = ConfigDict(extra="forbid")

    name: str
    value: Any
    unit: str | None = None
    value_si: float | None = None
    category: Literal["unit", "material", "section", "axis", "dimension", "load", "geometry", "other"]
    source: SourceRef
    confidence: float = Field(ge=0.0, le=1.0)
    confidence_level: ConfidenceLevel = "low"
    key: bool = False
    confirmed: bool = False

    @field_validator("confidence_level", mode="before")
    @classmethod
    def _auto_level(cls, v: str, info: Any) -> str:
        return v


class Conflict(BaseModel):
    """参数冲突：同名参数出现不同取值。"""

    model_config = ConfigDict(extra="forbid")

    name: str
    values: list[dict[str, Any]]
    resolution: Literal["unresolved", "manual", "ignored"] = "unresolved"
    note: str = ""


class PendingItem(BaseModel):
    """待确认参数清单条目。"""

    model_config = ConfigDict(extra="forbid")

    name: str
    reason: Literal["missing", "low_confidence", "conflict", "key_unconfirmed"]
    suggestion: Any = None
    source: SourceRef | None = None


class ParsedEngineeringData(BaseModel):
    """所有解析器的统一输出。"""

    model_config = ConfigDict(extra="forbid")

    project_name: str
    parser: str
    parsed_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    sources: list[SourceRef] = Field(default_factory=list)
    parameters: list[RecognizedParameter] = Field(default_factory=list)
    conflicts: list[Conflict] = Field(default_factory=list)
    pending_items: list[PendingItem] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)

    def parameters_by_name(self, name: str) -> list[RecognizedParameter]:
        return [p for p in self.parameters if p.name == name]

    def get_confirmed_model_params(self) -> dict[str, Any]:
        """只返回已人工确认的关键参数，供正式计算模型使用。"""
        return {
            p.name: p.value_si if p.value_si is not None else p.value
            for p in self.parameters
            if p.confirmed and not any(c.name == p.name and c.resolution == "unresolved" for c in self.conflicts)
        }
