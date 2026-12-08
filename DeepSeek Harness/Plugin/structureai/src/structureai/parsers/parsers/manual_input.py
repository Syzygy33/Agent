"""人工录入工程参数。

人工输入默认置信度 1.0；关键参数仍需显式确认才进入正式模型。
"""

from __future__ import annotations

from typing import Any

from ..file_store import sha256_bytes
from ..models import ParsedEngineeringData, SourceRef
from ..recognition import add_parameter, build_pending_items, detect_conflicts, KEY_PARAMETERS


class ManualInputParser:
    """人工录入解析器。"""

    def parse(self, project_name: str, params: dict[str, Any], confirm_key: bool = False) -> ParsedEngineeringData:
        """录入参数字典。

        Args:
            project_name: 工程名。
            params: {参数名: 值}。
            confirm_key: 是否同时确认关键参数。
        """
        digest = sha256_bytes(repr(sorted(params.items())).encode("utf-8"))
        source = SourceRef(file_name="<manual-input>", sha256=digest, source_kind="manual")
        data = ParsedEngineeringData(project_name=project_name, parser="manual")
        data.sources.append(source)
        for name, value in params.items():
            key = name in KEY_PARAMETERS
            add_parameter(
                data, name, value, "other", source, 1.0,
                key=key, confirmed=bool(key and confirm_key),
            )
        detect_conflicts(data)
        build_pending_items(data)
        return data
