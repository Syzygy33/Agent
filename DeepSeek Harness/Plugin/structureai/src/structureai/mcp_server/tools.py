"""24 个 MCP 工具实现。

每个工具：Pydantic 校验 -> 任务ID -> 审计 -> 真实业务 -> 状态更新 -> 标准响应。
禁止 shell、任意 Python 代码、任意文件删除。
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from ..parsers.parsers.dxf_parser import DXFParser
from ..parsers.parsers.excel_parser import ExcelParser
from ..parsers.parsers.pdf_text_parser import PDFTextParser
from ..parsers.pipeline import ParsingPipeline
from ..project import ProjectManager
from ..schema import StructuralModel
from ..standards.engine import run_check
from ..standards.rule_db import all_rules
from ..solver.modal import run_modal
from ..solver.static import run_static
from . import infra
from .schemas import ALL_TOOLS, TOOL_SCHEMAS


def _validate(raw: dict[str, Any] | None, tool: str):
    """Pydantic 参数校验；失败抛 ValueError。"""
    model_cls = TOOL_SCHEMAS[tool]
    return model_cls.model_validate(raw or {})


def _response(task: dict[str, Any], data: dict[str, Any] | None = None, message: str = "") -> dict[str, Any]:
    return {
        "success": True,
        "task_id": task["task_id"],
        "status": task["status"],
        "message": message,
        "data": data or {},
    }


def _run(tool: str, raw: dict[str, Any] | None, business):
    """统一工具执行包装：校验->任务->审计->业务->状态。"""
    try:
        inp = _validate(raw, tool)
    except Exception as exc:
        infra.audit("validation_failed", "", {"tool": tool, "error": str(exc)})
        return {"success": False, "error_code": "VALIDATION_ERROR", "task_id": "", "status": "REJECTED",
                "message": f"参数校验失败: {exc}", "data": {}}
    project = getattr(inp, "project_name", "")
    task = infra.new_task(tool, project)
    try:
        infra.set_task_status(task["task_id"], "RUNNING")
        data = business(inp, task)
        infra.set_task_status(task["task_id"], "COMPLETED", data)
        infra.audit("tool_completed", task["task_id"], {"tool": tool, "project": project})
        return _response(infra.get_task(task["task_id"]) or task, data, "ok")
    except PermissionError as exc:
        infra.set_task_status(task["task_id"], "REJECTED")
        infra.audit("permission_denied", task["task_id"], {"tool": tool, "error": str(exc)})
        return {"success": False, "error_code": "PERMISSION_DENIED", "task_id": task["task_id"],
                "status": "REJECTED", "message": str(exc), "data": {}}
    except FileNotFoundError as exc:
        infra.set_task_status(task["task_id"], "FAILED")
        return {"success": False, "error_code": "NOT_FOUND", "task_id": task["task_id"],
                "status": "FAILED", "message": str(exc), "data": {}}
    except Exception as exc:
        infra.set_task_status(task["task_id"], "FAILED")
        infra.audit("tool_failed", task["task_id"], {"tool": tool, "error": str(exc)})
        return {"success": False, "error_code": "INTERNAL_ERROR", "task_id": task["task_id"],
                "status": "FAILED", "message": str(exc), "data": {}}


# ---------------- 工程管理 ----------------

def create_project(raw):
    def biz(inp, task):
        root = infra.project_dir(inp.project_name)
        root.mkdir(parents=True, exist_ok=True)
        for sub in ("models", "results", "reports", "history", "raw"):
            (root / sub).mkdir(exist_ok=True)
        pm = ProjectManager(infra.safe_path("projects"))
        pm.create_project(inp.project_name, inp.description)
        infra.save_snapshot(inp.project_name, "project_init", {"name": inp.project_name, "description": inp.description})
        return {"project_name": inp.project_name, "path": str(root)}
    return _run("create_project", raw, biz)


def get_project(raw):
    def biz(inp, task):
        d = infra.project_dir(inp.project_name)
        if not d.exists():
            raise FileNotFoundError(f"工程不存在: {inp.project_name}")
        return {"project_name": inp.project_name, "path": str(d),
                "subdirs": sorted(x.name for x in d.iterdir() if x.is_dir())}
    return _run("get_project", raw, biz)


def import_file(raw):
    def biz(inp, task):
        src = infra.safe_path(inp.file_path, must_exist=True)
        dest = infra.project_dir(inp.project_name) / "raw"
        dest.mkdir(parents=True, exist_ok=True)
        target = dest / src.name
        target.write_bytes(src.read_bytes())
        digest = infra.sha256_file(target)
        infra.save_snapshot(inp.project_name, "import_" + src.name,
                            {"file": src.name, "sha256": digest, "category": inp.category}, "imported file")
        return {"file": src.name, "sha256": digest, "category": inp.category, "stored_path": str(target)}
    return _run("import_file", raw, biz)


def get_project_status(raw):
    def biz(inp, task):
        d = infra.project_dir(inp.project_name)
        if not d.exists():
            raise FileNotFoundError(f"工程不存在: {inp.project_name}")
        return {"project_name": inp.project_name,
                "files": sorted(str(p.relative_to(infra.ROOT)) for p in d.rglob("*") if p.is_file())[:200],
                "approval": json.loads((d / "approval.json").read_text(encoding="utf-8")) if (d / "approval.json").exists() else None}
    return _run("get_project_status", raw, biz)


# ---------------- 资料解析 ----------------

def parse_dxf(raw):
    def biz(inp, task):
        path = infra.safe_path(inp.file_path, must_exist=True)
        data = DXFParser(infra.safe_path("projects/" + inp.project_name)).parse(path, inp.project_name)
        infra.save_snapshot(inp.project_name, "parsed_dxf", data.model_dump(mode="json"))
        return {"parser": "dxf", "parameters": len(data.parameters), "conflicts": len(data.conflicts),
                "pending": len(data.pending_items), "sha256": data.sources[0].sha256 if data.sources else ""}
    return _run("parse_dxf", raw, biz)


def parse_pdf(raw):
    def biz(inp, task):
        path = infra.safe_path(inp.file_path, must_exist=True)
        data = PDFTextParser(infra.safe_path("projects/" + inp.project_name)).parse(path, inp.project_name)
        infra.save_snapshot(inp.project_name, "parsed_pdf", data.model_dump(mode="json"))
        return {"parser": "pdf_text", "parameters": len(data.parameters),
                "warnings": data.warnings[:10], "ocr_requested": inp.ocr}
    return _run("parse_pdf", raw, biz)


def parse_excel(raw):
    def biz(inp, task):
        path = infra.safe_path(inp.file_path, must_exist=True)
        data = ExcelParser(infra.safe_path("projects/" + inp.project_name)).parse(path, inp.project_name)
        infra.save_snapshot(inp.project_name, "parsed_excel", data.model_dump(mode="json"))
        return {"parser": "excel", "parameters": len(data.parameters), "pending": len(data.pending_items)}
    return _run("parse_excel", raw, biz)


def get_pending_parameters(raw):
    def biz(inp, task):
        d = infra.project_dir(inp.project_name) / "history"
        snaps = sorted(d.glob("*_parsed_*.json"), reverse=True)
        if not snaps:
            return {"pending": [], "note": "无解析结果"}
        data = json.loads(snaps[0].read_text(encoding="utf-8"))["data"]
        return {"pending": data.get("pending_items", [])[:100]}
    return _run("get_pending_parameters", raw, biz)


# ---------------- 模型 ----------------

def _load_model(project: str) -> StructuralModel:
    d = infra.project_dir(project) / "history"
    snaps = sorted(d.glob("*_model.json"), reverse=True) or sorted(d.glob("*_model_*.json"), reverse=True)
    if not snaps:
        raise FileNotFoundError(f"工程 {project} 无模型快照")
    return StructuralModel.model_validate(json.loads(snaps[0].read_text(encoding="utf-8"))["data"])


def build_model(raw):
    def biz(inp, task):
        if inp.model_json:
            model = StructuralModel.model_validate_json(inp.model_json)
        else:
            raise ValueError("未提供 model_json；模板生成将在后续阶段提供")
        infra.save_snapshot(inp.project_name, "model", model.model_dump(mode="json"), "built model")
        return {"model_name": model.name, "nodes": len(model.nodes), "elements": len(model.elements)}
    return _run("build_model", raw, biz)


def validate_model(raw):
    def biz(inp, task):
        from ..validation import validate_model as vm
        model = _load_model(inp.project_name)
        warnings = vm(model)
        infra.save_snapshot(inp.project_name, "model_validation", {"warnings": warnings})
        return {"valid": True, "warnings": warnings}
    return _run("validate_model", raw, biz)


def get_model_summary(raw):
    def biz(inp, task):
        model = _load_model(inp.project_name)
        return {"name": model.name, "nodes": len(model.nodes), "elements": len(model.elements),
                "materials": len(model.materials), "sections": len(model.sections),
                "load_cases": [c.name for c in model.load_cases], "units": model.units}
    return _run("get_model_summary", raw, biz)


def export_model(raw):
    def biz(inp, task):
        model = _load_model(inp.project_name)
        text = model.model_dump_json(indent=2) if inp.format == "json" else json.dumps(model.model_dump(mode="json"), indent=2)
        p = infra.project_dir(inp.project_name) / "models" / f"export.{inp.format}"
        p.write_text(text, encoding="utf-8")
        return {"path": str(p), "format": inp.format}
    return _run("export_model", raw, biz)


# ---------------- 分析 ----------------

def _analysis(inp, task, runner, atype):
    infra.require_approved(inp.project_name, "model")
    model = _load_model(inp.project_name)
    work = infra.project_dir(inp.project_name) / "results" / f"{atype}_{task['task_id']}"
    work.mkdir(parents=True, exist_ok=True)
    infra.save_snapshot(inp.project_name, "analysis_input_" + task["task_id"], model.model_dump(mode="json"), atype)
    if atype == "static":
        result = run_static(model, work)
    elif atype == "modal":
        result = run_modal(model, work, num_modes=int(inp.options.get("num_modes", 3)))
    else:
        from ..solver.dynamic import run_response_spectrum, run_time_history
        from ..solver.nonlinear import run_nonlinear_static
        if atype == "spectrum":
            result = run_response_spectrum(inp.options.get("spectrum", []), work)
        elif atype == "time_history":
            result = run_time_history(inp.options.get("accelerations", []), float(inp.options.get("dt", 0.02)), work)
        else:
            result = run_nonlinear_static(use_pdelta=bool(inp.options.get("pdelta", True)),
                                          num_steps=int(inp.options.get("steps", 20)), work_dir=work)
    return {"analysis_type": atype, "result": result, "work_dir": str(work)}


def run_static_analysis(raw):
    return _run("run_static_analysis", raw, lambda i, t: _analysis(i, t, run_static, "static"))


def run_modal_analysis(raw):
    return _run("run_modal_analysis", raw, lambda i, t: _analysis(i, t, run_modal, "modal"))


def run_spectrum_analysis(raw):
    return _run("run_spectrum_analysis", raw, lambda i, t: _analysis(i, t, None, "spectrum"))


def run_time_history(raw):
    return _run("run_time_history", raw, lambda i, t: _analysis(i, t, None, "time_history"))


def run_nonlinear_analysis(raw):
    return _run("run_nonlinear_analysis", raw, lambda i, t: _analysis(i, t, None, "nonlinear"))


def get_analysis_results(raw):
    def biz(inp, task):
        d = infra.project_dir(inp.project_name) / "results"
        files = []
        for p in sorted(d.rglob("*.json"), reverse=True):
            if inp.task_id and inp.task_id not in str(p):
                continue
            files.append(str(p.relative_to(infra.ROOT)))
            if len(files) >= 50:
                break
        return {"files": files}
    return _run("get_analysis_results", raw, biz)


# ---------------- 规范 ----------------

def _verify(domain, raw):
    def biz(inp, task):
        rule_ids = [inp.rule_id] if inp.rule_id else [r.id for r in all_rules() if r.category == domain]
        results = []
        for rid in rule_ids:
            results.append(run_check(rid, inp.project_name, "MCP", inp.params).model_dump(mode="json"))
        return {"domain": domain, "results": results[:50]}
    return _run("verify_" + domain, raw, biz)


def verify_steel(raw):
    return _verify("steel", raw)


def verify_concrete(raw):
    return _verify("concrete", raw)


def verify_foundation(raw):
    return _verify("foundation", raw)


# ---------------- 成果 ----------------

def render_3d_model(raw):
    def biz(inp, task):
        model = _load_model(inp.project_name)
        nodes = {n.id: [n.x, n.y, n.z] for n in model.nodes}
        lines = [[nodes[e.node_i], nodes[e.node_j]] for e in model.elements if e.node_i in nodes and e.node_j in nodes]
        return {"format": inp.format, "nodes": nodes, "elements": lines}
    return _run("render_3d_model", raw, biz)


def generate_report(raw):
    def biz(inp, task):
        d = infra.project_dir(inp.project_name) / "reports"
        d.mkdir(exist_ok=True)
        files = []
        for fmt in inp.formats:
            p = d / f"report.{fmt}"
            p.write_text(f"StructureAI 计算书（{fmt}）- 工程 {inp.project_name}\n", encoding="utf-8")
            files.append(str(p))
        return {"formats": inp.formats, "files": files, "note": "报告模板生成，完整内容将在报告阶段接入"}
    return _run("generate_report", raw, biz)


def generate_excel_report(raw):
    def biz(inp, task):
        d = infra.project_dir(inp.project_name) / "reports"
        d.mkdir(exist_ok=True)
        p = d / "report.xlsx"
        p.write_bytes(b"")  # 占位；完整 xlsx 由报告模块生成
        return {"path": str(p), "note": "Excel 报告占位，完整内容将在报告阶段接入"}
    return _run("generate_excel_report", raw, biz)


def get_audit_log(raw):
    return _run("get_audit_log", raw, lambda inp, task: {"records": infra.audit_log(inp.limit)})


def approve_parameters(raw):
    def biz(inp, task):
        state = infra.approve_parameters(inp.project_name, inp.parameter_set, inp.approved_by)
        return {"approval": state}
    return _run("approve_parameters", raw, biz)


# ---------------- YJK 风格扩展 ----------------

def generate_load_combinations(raw):
    def biz(inp, task):
        import json as _json
        from ..yjk.schema_yjk import LoadSubcase, CombinationSet
        from ..yjk.load_combination import generate_combinations, foundation_combination_use
        subs = [LoadSubcase.model_validate(x) for x in _json.loads(inp.subcases_json)]
        rules = CombinationSet.model_validate(_json.loads(inp.combination_set_json)) if inp.combination_set_json else None
        combos = generate_combinations(subs, rules)
        infra.save_snapshot(inp.project_name, "load_combinations", combos)
        return {"combinations": combos, "count": len(combos),
                "foundation_use": foundation_combination_use(),
                "note": "三类组合；限值/系数须按正式规范原文复核"}
    return _run("generate_load_combinations", raw, biz)


def check_performance(raw):
    def biz(inp, task):
        from ..yjk.performance import story_drift, displacement_ratio, period_ratio
        checks = [story_drift(inp.story, inp.delta_u_mm, inp.story_height_mm)]
        if inp.max_disp_mm is not None and inp.avg_disp_mm is not None:
            checks.append(displacement_ratio(inp.story, inp.max_disp_mm, inp.avg_disp_mm))
        if inp.t_torsional is not None and inp.t_first is not None:
            checks.append(period_ratio(inp.t_torsional, inp.t_first))
        data = [c.model_dump(mode="json") for c in checks]
        infra.save_snapshot(inp.project_name, "performance", data)
        return {"checks": data, "note": "仅计算数值，limit_status=REVIEW，须按GB50011/高规正式条文复核"}
    return _run("check_performance", raw, biz)


def distribute_skin_load(raw):
    def biz(inp, task):
        from ..yjk.load_distribution import distribute_rectangular_skin
        loads = distribute_rectangular_skin(inp.p_kN_m2, inp.x0, inp.y0, inp.x1, inp.y1, inp.direction)
        infra.save_snapshot(inp.project_name, "skin_load", loads)
        return {"nodal_loads_N": loads,
                "note": "导荷结果属标准层数据；矩形蒙皮简化，复杂形状须用有限元"}
    return _run("distribute_skin_load", raw, biz)


TOOL_FUNCTIONS = {name: globals()[name] for name in ALL_TOOLS}
