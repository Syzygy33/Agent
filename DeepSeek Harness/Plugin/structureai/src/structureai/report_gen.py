"""StructureAI 计算书生成器（DOCX / PDF / XLSX）。

所有内容来自 ReportDataSource 的真实计算数据；无结果时不生成通过结论。
"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any

from docx import Document
from docx.shared import Pt
from openpyxl import Workbook
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from .reports_data import NOT_AVAILABLE, ReportDataSource

SOFTWARE_VERSION = "StructureAI 0.5.0"


def _fmt(v: Any) -> str:
    if v is None:
        return NOT_AVAILABLE
    if isinstance(v, float):
        return f"{v:.6g}"
    return str(v)


class ReportGenerator:
    """统一报告生成器。"""

    def __init__(self, project_name: str, output_dir: str | Path):
        self.src = ReportDataSource(project_name)
        self.ctx = self.src.build_context()
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.images: dict[str, Path | None] = {}

    def _conclusion(self) -> str:
        """结论：无结果不得通过；有 FAIL 必须列出。"""
        if not self.ctx["has_results"]:
            return "未取得实际计算结果，不能给出结构安全或验算通过结论。"
        failed = self.ctx["failed_checks"]
        if failed:
            return f"存在 {len(failed)} 项未通过验算，详见不通过项目清单，不能判定为满足要求。"
        pending = self.ctx["pending_items"]
        if pending:
            return f"已完成计算，但有 {len(pending)} 项需人工复核，结论待审核。"
        return "所有已验算项目均满足要求（仅限已实现且适用的验算项）。"

    def _sections(self) -> list[tuple[str, list[str]]]:
        """按统一章节组织内容。"""
        c = self.ctx
        model = c["model"] or {}
        tasks = c["tasks"]
        lines_model = [
            f"工程名称：{c['project_name']}",
            f"节点数：{_fmt(len(model.get('nodes', [])) if model else None)}",
            f"单元数：{_fmt(len(model.get('elements', [])) if model else None)}",
            f"材料数：{_fmt(len(model.get('materials', [])) if model else None)}",
            f"截面数：{_fmt(len(model.get('sections', [])) if model else None)}",
        ]
        lines_tasks = []
        for t in tasks:
            r = t["result"]
            lines_tasks.append(f"- {t['analysis_type']} @ {t['created_at']}: 收敛={_fmt(r.get('converged'))}")
        lines_checks = []
        for item in c["checks"]:
            chk = item["check"]
            lines_checks.append(
                f"- {chk.get('check_name', chk.get('check_id'))}: 条文 {_fmt(chk.get('clause'))}, "
                f"利用率 {_fmt(chk.get('utilization'))}, 状态 {chk.get('status')}"
            )
        if not lines_checks:
            lines_checks.append(NOT_AVAILABLE)
        lines_pending = [f"- {p['check'].get('check_name')}: {p['check'].get('status')}" for p in c["pending_items"]]
        if not lines_pending:
            lines_pending.append("无待审核项目" if c["has_results"] else NOT_AVAILABLE)
        lines_failed = [f"- {f['check'].get('check_name')}: {f['check'].get('conclusion')}" for f in c["failed_checks"]]
        if not lines_failed:
            lines_failed.append("无不通过项目" if c["has_results"] else NOT_AVAILABLE)
        return [
            ("1 工程概况", lines_model),
            ("2 设计依据与规范版本", ["依据 Zotero 规范原文登记的版本与条文号；未核实条文保持 NOT_IMPLEMENTED。"] + [f"- {p.get('name')}: {p.get('version')}" for p in c["standards_pending"][:8]]),
            ("3 计算假定与模型参数", lines_model),
            ("4 荷载与工况", [f"任务数：{len(tasks)}", f"分析类型：{', '.join(sorted(set(t['analysis_type'] for t in tasks))) if tasks else NOT_AVAILABLE}"]),
            ("5 计算方法与任务记录", lines_tasks or [NOT_AVAILABLE]),
            ("6 位移与内力结果", [f"静力结果：{_fmt(next((t['result'] for t in tasks if t['analysis_type']=='static'), None) is not None)}"]),
            ("7 模态结果", [f"模态结果：{_fmt(next((t['result'] for t in tasks if t['analysis_type']=='modal'), None) is not None)}"]),
            ("8 规范验算", lines_checks),
            ("9 计算结论", [self._conclusion()]),
            ("10 不通过项目", lines_failed),
            ("11 待人工复核事项", lines_pending),
            ("12 软件与任务信息", [f"软件版本：{SOFTWARE_VERSION}", f"任务ID：{', '.join(c['task_ids']) if c['task_ids'] else NOT_AVAILABLE}", f"生成时间：{datetime.now().isoformat(timespec='seconds')}"]),
            ("13 工程师审核", [str(c.get('engineer_approval', '未审核'))]),
        ]

    def generate_docx(self) -> Path:
        doc = Document()
        doc.add_heading("StructureAI 结构计算书", 0)
        p = doc.add_paragraph()
        p.add_run(f"工程：{self.ctx['project_name']}").bold = True
        doc.add_paragraph(f"软件版本：{SOFTWARE_VERSION}")
        doc.add_heading("目录", level=1)
        for title, _ in self._sections():
            doc.add_paragraph(title)
        for title, lines in self._sections():
            doc.add_heading(title, level=1)
            for line in lines:
                doc.add_paragraph(line)
        for name, path in self.images.items():
            if path and path.exists():
                doc.add_heading(f"附图：{name}", level=2)
                doc.add_picture(str(path))
        out = self.output_dir / "calculation_report.docx"
        doc.save(str(out))
        return out

    def generate_pdf(self) -> Path:
        out = self.output_dir / "calculation_report.pdf"
        c = canvas.Canvas(str(out), pagesize=A4)
        width, height = A4
        y = height - 50
        c.setFont("Helvetica-Bold", 16)
        c.drawString(50, y, "StructureAI Calculation Report")
        y -= 30
        c.setFont("Helvetica", 10)
        c.drawString(50, y, f"Project: {self.ctx['project_name']}   Software: {SOFTWARE_VERSION}")
        y -= 25
        for title, lines in self._sections():
            if y < 90:
                c.showPage(); y = height - 50
            c.setFont("Helvetica-Bold", 12)
            c.drawString(50, y, title)
            y -= 18
            c.setFont("Helvetica", 9)
            for line in lines:
                if y < 60:
                    c.showPage(); y = height - 50
                c.drawString(60, y, line[:100])
                y -= 12
        c.save()
        return out

    def generate_xlsx(self) -> Path:
        wb = Workbook()
        ws = wb.active
        ws.title = "验算汇总"
        ws.append(["工程", "验算项", "条文号", "利用率", "状态", "结论"])
        for item in self.ctx["checks"]:
            ck = item["check"]
            ws.append([
                self.ctx["project_name"], ck.get("check_name", ck.get("check_id")),
                ck.get("clause"), _fmt(ck.get("utilization")), ck.get("status"), ck.get("conclusion"),
            ])
        ws2 = wb.create_sheet("不通过项目")
        ws2.append(["验算项", "状态", "结论"])
        for f in self.ctx["failed_checks"]:
            ws2.append([f["check"].get("check_name"), f["check"].get("status"), f["check"].get("conclusion")])
        ws3 = wb.create_sheet("待复核")
        ws3.append(["验算项", "状态", "规范依据"])
        for p in self.ctx["pending_items"]:
            ws3.append([p["check"].get("check_name"), p["check"].get("status"), p["check"].get("clause")])
        out = self.output_dir / "verification_table.xlsx"
        wb.save(str(out))
        return out

    def generate_all(self, images: dict[str, Path | None] | None = None) -> dict[str, Path]:
        if images:
            self.images = images
        return {
            "docx": self.generate_docx(),
            "pdf": self.generate_pdf(),
            "xlsx": self.generate_xlsx(),
        }
