"""扫描 PDF OCR 独立扩展接口（第一版不内置实现）。

设计：通过外部 OCR 适配器注入；未提供适配器时明确报 NOT_IMPLEMENTED，
不伪造识别结果。适配器协议：callable(bytes, page:int) -> str。
"""

from __future__ import annotations

from pathlib import Path
from typing import Callable, Protocol

from ..file_store import RawFileStore
from ..models import ParsedEngineeringData, SourceRef
from ..recognition import add_parameter, build_pending_items, detect_conflicts, recognize_all


class OCRAdapter(Protocol):
    """OCR 适配器协议。"""

    def __call__(self, page_image: bytes, page_number: int) -> str: ...


class ScannedPDFOCRParser:
    """扫描 PDF OCR 解析器扩展点。"""

    def __init__(self, project_root: str | Path, adapter: Callable[[bytes, int], str] | None = None):
        self.store = RawFileStore(project_root)
        self.adapter = adapter

    def parse(self, path: str | Path, project_name: str) -> ParsedEngineeringData:
        """若注入了 OCR 适配器则调用，否则返回明确的未实现状态。"""
        source = self.store.add(path, "pdf_ocr")
        data = ParsedEngineeringData(project_name=project_name, parser="pdf_ocr")
        data.sources.append(source)
        if self.adapter is None:
            data.warnings.append("OCR 适配器未配置：扫描 PDF 未识别，需外部 OCR 扩展")
            return data
        try:
            import pypdfium2 as pdfium
        except ImportError:
            data.warnings.append("pypdfium2 不可用，无法渲染扫描页")
            return data
        pdf = pdfium.PdfDocument(str(path))
        texts: list[str] = []
        try:
            for i in range(len(pdf)):
                image = pdf[i].render(scale=2).to_pil()
                import io
                buf = io.BytesIO()
                image.save(buf, format="PNG")
                text = self.adapter(buf.getvalue(), i + 1)
                page_src = SourceRef(
                    file_name=source.file_name, sha256=source.sha256,
                    source_kind="pdf_ocr", page=i + 1,
                )
                texts.append(text)
                add_parameter(data, f"ocr_page_{i+1}", text[:1000], "other", page_src, 0.6)
        finally:
            pdf.close()
        recognize_all("\n".join(texts), source, data)
        detect_conflicts(data)
        build_pending_items(data)
        return data
