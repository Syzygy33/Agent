"""自动化测试记录框架。

每个测试必须记录：测试输入、理论参考值、实际计算值、相对误差、测试结论、失败原因。
记录落盘为 benchmark JSON；禁止修改理论参考值以迁就程序。
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(r"D:\Cache\StructureAI")
BENCHMARK_DIR = ROOT / "benchmarks"
BENCHMARK_DIR.mkdir(parents=True, exist_ok=True)


class TestRecord:
    """单个测试的完整记录。"""

    def __init__(
        self,
        test_id: str,
        category: str,
        method: str,
        description: str,
        inputs: dict[str, Any],
        reference: float | dict[str, Any],
        actual: float | dict[str, Any],
        tolerance: float = 1e-6,
        notes: str = "",
    ):
        self.test_id = test_id
        self.category = category
        self.method = method
        self.description = description
        self.inputs = inputs
        self.reference = reference
        self.actual = actual
        self.tolerance = tolerance
        self.notes = notes
        self.timestamp = datetime.now(timezone.utc).isoformat()
        self.failure_reason = ""
        self.status = ""
        self.relative_error: float | None = None
        self._evaluate()

    def _evaluate(self) -> None:
        if isinstance(self.reference, (int, float)) and isinstance(self.actual, (int, float)):
            ref = float(self.reference)
            act = float(self.actual)
            if abs(ref) < 1e-15:
                self.relative_error = abs(act - ref)
            else:
                self.relative_error = abs(act - ref) / abs(ref)
            passed = self.relative_error <= self.tolerance
            self.status = "PASS" if passed else "FAIL"
            if not passed:
                self.failure_reason = (
                    f"相对误差 {self.relative_error:.3e} 超过容差 {self.tolerance:.3e}；"
                    f"参考值={ref}, 实际值={act}"
                )
        else:
            self.status = "PASS" if self.reference == self.actual else "FAIL"
            if self.status == "FAIL":
                self.failure_reason = f"参考值 {self.reference} 与实际值 {self.actual} 不一致"

    def to_dict(self) -> dict[str, Any]:
        return {
            "test_id": self.test_id,
            "category": self.category,
            "method": self.method,
            "description": self.description,
            "test_input": self.inputs,
            "theoretical_reference": self.reference,
            "actual_value": self.actual,
            "relative_error": self.relative_error,
            "tolerance": self.tolerance,
            "test_conclusion": self.status,
            "failure_reason": self.failure_reason,
            "notes": self.notes,
            "timestamp": self.timestamp,
        }


class BenchmarkStore:
    """benchmark 数据持久化。"""

    def __init__(self, name: str = "benchmarks.json"):
        self.path = BENCHMARK_DIR / name

    def save(self, records: list[TestRecord]) -> None:
        data = [r.to_dict() for r in records]
        self.path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    def load(self) -> list[dict[str, Any]]:
        if not self.path.exists():
            return []
        return json.loads(self.path.read_text(encoding="utf-8"))


def assert_record(record: TestRecord) -> None:
    """pytest 断言入口：记录失败原因但不修改参考值。"""
    assert record.status == "PASS", record.failure_reason
