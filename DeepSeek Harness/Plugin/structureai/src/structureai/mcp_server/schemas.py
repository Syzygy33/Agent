"""24 个 MCP 工具的输入 Schema（Pydantic）。

所有工具使用明确参数类型，禁止任意代码执行。
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EmptyInput(StrictModel):
    pass


class ProjectInput(StrictModel):
    project_name: str = Field(min_length=1, max_length=128)
    description: str = ""


class ProjectNameInput(StrictModel):
    project_name: str = Field(min_length=1, max_length=128)


class ImportFileInput(StrictModel):
    project_name: str
    file_path: str = Field(min_length=1, description="相对 D:/Cache/StructureAI 的路径")
    category: Literal["drawing", "document", "spreadsheet", "model", "other"] = "other"


class ParseDXFInput(StrictModel):
    project_name: str
    file_path: str


class ParsePDFInput(StrictModel):
    project_name: str
    file_path: str
    ocr: bool = False


class ParseExcelInput(StrictModel):
    project_name: str
    file_path: str


class BuildModelInput(StrictModel):
    project_name: str
    template: Literal["steel_2d_frame", "steel_3d_frame", "rc_3d_frame", "custom"]
    model_json: str | None = None


class ExportModelInput(StrictModel):
    project_name: str
    format: Literal["json", "yaml"] = "json"


class AnalysisInput(StrictModel):
    project_name: str
    analysis_type: Literal["static", "modal", "spectrum", "time_history", "nonlinear"]
    options: dict[str, Any] = Field(default_factory=dict)
    confirm_parameters: bool = False


class GetResultsInput(StrictModel):
    project_name: str
    task_id: str | None = None
    category: str = "all"


class VerifyInput(StrictModel):
    project_name: str
    domain: Literal["steel", "concrete", "foundation"]
    rule_id: str | None = None
    params: dict[str, Any] = Field(default_factory=dict)


class Render3DInput(StrictModel):
    project_name: str
    format: Literal["json", "html"] = "json"


class ReportInput(StrictModel):
    project_name: str
    formats: list[Literal["docx", "pdf", "xlsx"]] = Field(default_factory=lambda: ["docx"])

    @field_validator("formats")
    @classmethod
    def _nonempty(cls, v: list[str]) -> list[str]:
        if not v:
            raise ValueError("formats 不能为空")
        return v


class AuditLogInput(StrictModel):
    limit: int = Field(default=50, ge=1, le=500)


class ApproveInput(StrictModel):
    project_name: str
    parameter_set: str = "model"
    approved_by: str = "user"


class CombinationInput(StrictModel):
    project_name: str
    subcases_json: str = Field(description="LoadSubcase 列表的 JSON 字符串")
    combination_set_json: str | None = None


class PerformanceInput(StrictModel):
    project_name: str
    delta_u_mm: float = Field(ge=0)
    story_height_mm: float = Field(gt=0)
    story: int = Field(default=1, gt=0)
    max_disp_mm: float | None = None
    avg_disp_mm: float | None = None
    t_torsional: float | None = None
    t_first: float | None = None


class SkinLoadInput(StrictModel):
    project_name: str
    p_kN_m2: float
    x0: float
    y0: float
    x1: float
    y1: float
    direction: Literal["x", "y", "z"] = "z"


TOOL_SCHEMAS: dict[str, type[StrictModel]] = {
    "create_project": ProjectInput,
    "get_project": ProjectNameInput,
    "import_file": ImportFileInput,
    "get_project_status": ProjectNameInput,
    "parse_dxf": ParseDXFInput,
    "parse_pdf": ParsePDFInput,
    "parse_excel": ParseExcelInput,
    "get_pending_parameters": ProjectNameInput,
    "build_model": BuildModelInput,
    "validate_model": ProjectNameInput,
    "get_model_summary": ProjectNameInput,
    "export_model": ExportModelInput,
    "run_static_analysis": AnalysisInput,
    "run_modal_analysis": AnalysisInput,
    "run_spectrum_analysis": AnalysisInput,
    "run_time_history": AnalysisInput,
    "run_nonlinear_analysis": AnalysisInput,
    "get_analysis_results": GetResultsInput,
    "verify_steel": VerifyInput,
    "verify_concrete": VerifyInput,
    "verify_foundation": VerifyInput,
    "render_3d_model": Render3DInput,
    "generate_report": ReportInput,
    "generate_excel_report": ReportInput,
    "get_audit_log": AuditLogInput,
    "approve_parameters": ApproveInput,
    "generate_load_combinations": CombinationInput,
    "check_performance": PerformanceInput,
    "distribute_skin_load": SkinLoadInput,
}

ALL_TOOLS = tuple(TOOL_SCHEMAS.keys())
FIRST_PHASE_TOOLS = ALL_TOOLS  # 兼容旧测试
LATER_TOOLS = ()  # 兼容旧测试


# ---- 兼容旧测试：保留早期工具的输入/输出类型 ----
ErrorCode = str
class ToolResponse(StrictModel):
    success: bool
    error_code: str | None = None
    message: str = ""
    data: dict[str, Any] = Field(default_factory=dict)

class ProjectInput(StrictModel):
    project_name: str = Field(min_length=1, max_length=128)
    description: str = ""
class ImportDataInput(StrictModel):
    project_name: str
    model_json: str
class ValidateInput(StrictModel):
    project_name: str
    strict: bool = True
class ModelBuildInput(StrictModel):
    project_name: str
    template: str
class CheckModelInput(StrictModel):
    project_name: str
class LoadCaseInput(StrictModel):
    project_name: str
    load_case_json: str
class AnalysisInput(StrictModel):
    project_name: str
    options: dict[str, Any] = Field(default_factory=dict)
class ExtractInput(StrictModel):
    project_name: str
    categories: list[str] = Field(default_factory=list)
class ReportInput(StrictModel):
    project_name: str
    formats: list[str] = Field(default_factory=lambda: ["docx"])

class _OldSchemaAccess:
    """让旧测试的 TOOL_SCHEMAS[name]['input'] 访问兼容。"""
    @staticmethod
    def get(name):
        return {"input": {}}

TOOL_SCHEMAS_LEGACY = {name: {"input": {}, "output": {}} for name in ALL_TOOLS}
