"""DWG 转换独立扩展接口（第一版不内置实现）。

DWG 为闭源格式，需外部转换器（如 ODA File Converter / LibreDWG）注入。
转换器协议：callable(dwg_path:str, out_dxf_path:str) -> bool。
"""

from __future__ import annotations

from pathlib import Path
from typing import Callable, Protocol

from ..models import ParsedEngineeringData
from ..file_store import RawFileStore


class DWGConverter(Protocol):
    """DWG->DXF 转换器协议。"""

    def __call__(self, dwg_path: str, out_dxf_path: str) -> bool: ...


class DWGConversionParser:
    """DWG 转换扩展点：转换后委托 DXFParser 解析。"""

    def __init__(self, project_root: str | Path, converter: Callable[[str, str], bool] | None = None):
        self.store = RawFileStore(project_root)
        self.converter = converter

    def parse(self, path: str | Path, project_name: str) -> ParsedEngineeringData:
        """未提供转换器时明确报告 NOT_IMPLEMENTED。"""
        source = self.store.add(path, "dwg_converted")
        data = ParsedEngineeringData(project_name=project_name, parser="dwg_converted")
        data.sources.append(source)
        if self.converter is None:
            data.warnings.append("DWG 转换器未配置：请先提供外部 DWG->DXF 转换器")
            return data
        out = self.store.raw_dir / f"{source.sha256[:16]}.dxf"
        ok = self.converter(str(path), str(out))
        if not ok or not out.exists():
            data.warnings.append("DWG 转换失败，未生成 DXF")
            return data
        from .dxf_parser import DXFParser
        converted = DXFParser(self.store.root.parent).parse(out, project_name)
        converted.sources = data.sources + converted.sources
        return converted
