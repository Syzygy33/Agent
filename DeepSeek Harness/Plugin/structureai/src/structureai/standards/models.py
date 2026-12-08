"""规范验算数据模型。

状态定义：
PASS            满足已实现且适用的验算条件
FAIL            明确不满足
REVIEW          需要工程师复核
NOT_IMPLEMENTED 尚未实现
INSUFFICIENT_DATA 缺少必要参数
"""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class CheckStatus(str, Enum):
    PASS = "PASS"
    FAIL = "FAIL"
    REVIEW = "REVIEW"
    NOT_IMPLEMENTED = "NOT_IMPLEMENTED"
    INSUFFICIENT_DATA = "INSUFFICIENT_DATA"


class SourceStatus(str, Enum):
    VERIFIED = "VERIFIED"
    UNVERIFIED = "UNVERIFIED"
    PENDING = "PENDING"


class CodeReference(BaseModel):
    """规范依据。条文号未知时 Clause 为空，禁止编造。"""

    model_config = ConfigDict(extra="forbid")

    standard_name: str
    version: str
    clause: str | None = None
    source_status: SourceStatus = SourceStatus.PENDING
    source_note: str = ""


class CheckRule(BaseModel):
    """验算规则定义。"""

    model_config = ConfigDict(extra="forbid")

    id: str
    category: str
    name: str
    code_ref: CodeReference
    formula: str
    parameters: list[str]
    limits: str | None = None
    applicability: str
    implemented: bool = False
    verified_by: str | None = None


class CheckResult(BaseModel):
    """单个验算项的标准输出。"""

    model_config = ConfigDict(extra="forbid")

    member_id: str
    load_case: str
    check_id: str
    check_name: str
    standard_name: str
    standard_version: str
    clause: str | None
    formula: str
    parameters: dict[str, Any] = Field(default_factory=dict)
    parameter_sources: dict[str, str] = Field(default_factory=dict)
    calculation_process: list[str] = Field(default_factory=list)
    result: Any = None
    capacity: Any = None
    utilization: float | None = None
    status: CheckStatus
    conclusion: str = ""
    timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
