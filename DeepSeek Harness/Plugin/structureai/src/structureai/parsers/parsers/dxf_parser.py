"""DXF 解析器：解析 CAD 文本、图层、轴线和尺寸。

来源追踪包含 CAD 图层名与实体句柄。仅解析，不运行结构分析。
"""

from __future__ import annotations

from pathlib import Path

import ezdxf

from ..file_store import RawFileStore
from ..models import ParsedEngineeringData
from ..recognition import add_parameter, detect_conflicts, build_pending_items, recognize_all


class DXFParser:
    """DXF 文件解析器。"""

    def __init__(self, project_root: str | Path):
        self.store = RawFileStore(project_root)

    def parse(self, path: str | Path, project_name: str) -> ParsedEngineeringData:
        """解析 DXF 并返回标准工程数据。"""
        source = self.store.add(path, "dxf")
        data = ParsedEngineeringData(project_name=project_name, parser="dxf")
        data.sources.append(source)
        doc = ezdxf.readfile(str(path))
        msp = doc.modelspace()
        text_parts: list[str] = []
        for entity in msp:
            dxftype = entity.dxftype()
            layer = entity.dxf.layer
            handle = entity.dxf.handle
            text = ""
            if dxftype in ("TEXT", "MTEXT"):
                text = entity.dxf.text if dxftype == "TEXT" else entity.text
                text_parts.append(text)
            elif dxftype == "DIMENSION":
                text = str(getattr(entity.dxf, "text", "") or "")
                text_parts.append(text)
            if text:
                src = source.model_copy(update={"cad_layer": layer, "location": f"handle:{handle}"})
                add_parameter(data, "cad_text", text[:200], "other", src, 0.7)
                if dxftype == "DIMENSION":
                    add_parameter(data, "cad_dimension", text[:100], "dimension", src, 0.7)
        recognize_all("\n".join(text_parts), source, data)
        detect_conflicts(data)
        build_pending_items(data)
        return data
