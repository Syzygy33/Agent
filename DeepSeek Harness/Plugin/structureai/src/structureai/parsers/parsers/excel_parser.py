"""Excel 工作簿解析器：逐工作表逐单元格解析，追踪工作表/单元格来源。"""

from __future__ import annotations

from pathlib import Path

from openpyxl import load_workbook

from ..file_store import RawFileStore
from ..models import ParsedEngineeringData
from ..recognition import add_parameter, build_pending_items, detect_conflicts, recognize_all


class ExcelParser:
    """Excel 工程参数表解析器。"""

    def __init__(self, project_root: str | Path):
        self.store = RawFileStore(project_root)

    def parse(self, path: str | Path, project_name: str) -> ParsedEngineeringData:
        """解析 Excel 工作簿。"""
        source = self.store.add(path, "excel")
        data = ParsedEngineeringData(project_name=project_name, parser="excel")
        data.sources.append(source)
        wb = load_workbook(str(path), data_only=True, read_only=True)
        texts: list[str] = []
        try:
            for ws in wb.worksheets:
                for row in ws.iter_rows():
                    for cell in row:
                        if cell.value is None:
                            continue
                        value = cell.value
                        text = str(value)
                        texts.append(text)
                        cell_source = source.model_copy(update={"location": f"{ws.title}!{cell.coordinate}"})
                        add_parameter(data, f"cell_{ws.title}_{cell.coordinate}", value, "other", cell_source, 0.9)
        finally:
            wb.close()
        recognize_all("\n".join(texts), source, data)
        detect_conflicts(data)
        build_pending_items(data)
        return data
