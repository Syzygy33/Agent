"""解析管道：合并多来源识别结果、检测冲突、人工确认门禁。

未经人工确认的关键参数不得进入正式计算模型。
"""

from __future__ import annotations

from typing import Any

from .models import ParsedEngineeringData, SourceRef
from .recognition import build_pending_items, confirm_parameter, detect_conflicts, require_confirmation


class ParsingPipeline:
    """多来源数据解析与确认管道。"""

    def __init__(self, project_name: str):
        self.project_name = project_name
        self.results: list[ParsedEngineeringData] = []

    def add(self, parsed: ParsedEngineeringData) -> "ParsingPipeline":
        """添加一个解析结果。"""
        self.results.append(parsed)
        return self

    def merge(self) -> ParsedEngineeringData:
        """合并所有来源，重新检测冲突并生成待确认清单。"""
        merged = ParsedEngineeringData(project_name=self.project_name, parser="merged")
        for r in self.results:
            merged.sources.extend(r.sources)
            merged.parameters.extend(r.parameters)
            merged.warnings.extend(r.warnings)
        detect_conflicts(merged)
        build_pending_items(merged)
        return merged

    def confirm(self, data: ParsedEngineeringData, name: str, value: Any) -> bool:
        """人工确认参数。"""
        return confirm_parameter(data, name, value)

    def formal_parameter(self, data: ParsedEngineeringData, name: str) -> Any:
        """正式计算模型取参（受门禁保护）。"""
        p = require_confirmation(data, name)
        return p.value_si if p.value_si is not None else p.value
