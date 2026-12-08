"""PDF 文字层解析器：提取文本与表格，按页追踪来源。

对于扫描 PDF（文字层为空），明确报告需要 OCR，不伪造识别结果。
"""

from __future__ import annotations

from pathlib import Path

import pdfplumber

from ..file_store import RawFileStore
from ..models import ParsedEngineeringData
from ..recognition import add_parameter, build_pending_items, detect_conflicts, recognize_all


class PDFTextParser:
    """PDF 文字层解析器。"""

    def __init__(self, project_root: str | Path):
        self.store = RawFileStore(project_root)

    def parse(self, path: str | Path, project_name: str) -> ParsedEngineeringData:
        """解析 PDF 文字层。"""
        source = self.store.add(path, "pdf_text")
        data = ParsedEngineeringData(project_name=project_name, parser="pdf_text")
        data.sources.append(source)
        all_text: list[str] = []
        with pdfplumber.open(str(path)) as pdf:
            for idx, page in enumerate(pdf.pages, start=1):
                text = page.extract_text() or ""
                page_source = source.model_copy(update={"page": idx})
                if text:
                    all_text.append(text)
                    add_parameter(data, f"page_text_p{idx}", text[:1000], "other", page_source, 0.85)
                tables = page.extract_tables() or []
                for ti, table in enumerate(tables):
                    add_parameter(
                        data, f"table_p{idx}_{ti}", str(table)[:1500], "other",
                        page_source.model_copy(update={"location": f"table{ti}"}), 0.8,
                    )
                if not text and not tables:
                    data.warnings.append(f"第 {idx} 页无文字层，可能是扫描页，需 OCR 扩展接口")
        if not all_text:
            data.warnings.append("整份 PDF 无文字层，应使用 OCR 扩展接口")
        recognize_all("\n".join(all_text), source, data)
        detect_conflicts(data)
        build_pending_items(data)
        return data
