"""统一结构数据模型（Pydantic）。

设计原则：
1. 所有几何、材料、截面数据以 SI 基准单位存储。
2. 结构数据与 OpenSees 求解器完全解耦；本模块不导入 openseespy。
3. 参数缺失、重复编号、单位错误在校验阶段拦截。
"""

from __future__ import annotations

import math
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .errors import DuplicateNodeError, ParameterMissingError, UnitError


class StructureBase(BaseModel):
    """Pydantic 基类：禁止额外字段，便于捕获输入错误。"""

    model_config = ConfigDict(extra="forbid", frozen=False)


class Node(StructureBase):
    """结构节点。

    Attributes:
        id: 节点唯一编号。
        x: X 坐标 (m)。
        y: Y 坐标 (m)。
        z: Z 坐标 (m)，二维模型取 0。
        restraints: 约束字典，如 {"ux": True, "uy": True, "rz": True}。
        mass: 节点集中质量 (kg)，可选。
    """

    id: int
    x: float
    y: float
    z: float = 0.0
    restraints: dict[str, bool] = Field(default_factory=dict)
    mass: dict[str, float] | None = None

    @field_validator("id")
    @classmethod
    def _positive_id(cls, v: int) -> int:
        if v <= 0:
            raise ValueError("节点编号必须为正整数")
        return v

    @field_validator("x", "y", "z")
    @classmethod
    def _finite_coordinate(cls, v: float) -> float:
        if not math.isfinite(v):
            raise ValueError("节点坐标必须为有限数值")
        return v


class Material(StructureBase):
    """材料定义（SI 单位）。"""

    id: int
    name: str
    type: Literal["steel", "concrete", "other"]
    elastic_modulus: float = Field(gt=0, description="弹性模量 E (Pa)")
    poisson_ratio: float = Field(gt=0, lt=0.5, description="泊松比")
    density: float = Field(gt=0, description="密度 (kg/m^3)")
    yield_strength: float | None = Field(default=None, gt=0, description="屈服强度 (Pa)")
    compressive_strength: float | None = Field(default=None, gt=0, description="抗压强度 (Pa)")


class Section(StructureBase):
    """截面定义（SI 单位）。"""

    id: int
    name: str
    type: Literal["rectangular", "I", "box", "circular", "other"]
    area: float = Field(gt=0, description="截面面积 (m^2)")
    moment_of_inertia_y: float = Field(ge=0, description="绕 Y 轴惯性矩 (m^4)")
    moment_of_inertia_z: float = Field(ge=0, description="绕 Z 轴惯性矩 (m^4)")
    torsional_constant: float = Field(ge=0, description="扭转常数 (m^4)")
    depth: float | None = None
    width: float | None = None

    @model_validator(mode="after")
    def _check_dimensions(self) -> "Section":
        if self.type == "rectangular" and (self.depth is None or self.width is None):
            raise ValueError("矩形截面必须提供 depth 与 width")
        return self


class Element(StructureBase):
    """结构单元。"""

    id: int
    type: Literal["beamColumn", "truss", "zeroLength", "other"]
    node_i: int
    node_j: int
    material_id: int
    section_id: int
    transformation: Literal["Linear", "PDelta", "Corotational"] = "Linear"

    @model_validator(mode="after")
    def _distinct_nodes(self) -> "Element":
        if self.node_i == self.node_j:
            raise ValueError("单元两端节点不能相同")
        return self


class BoundaryCondition(StructureBase):
    """边界条件。"""

    node_id: int
    restraints: dict[str, bool]

    @field_validator("restraints")
    @classmethod
    def _valid_dofs(cls, v: dict[str, bool]) -> dict[str, bool]:
        allowed = {"ux", "uy", "uz", "rx", "ry", "rz"}
        for dof in v:
            if dof not in allowed:
                raise ValueError(f"非法自由度: {dof}")
        return v


class LoadCase(StructureBase):
    """荷载工况。"""

    name: str
    category: Literal["dead", "live", "wind", "seismic", "other"]
    nodal_loads: dict[int, dict[str, float]] = Field(default_factory=dict)
    element_loads: list[dict[str, Any]] = Field(default_factory=list)


class AnalysisSettings(StructureBase):
    """分析设置（不含求解器实现）。"""

    analysis_type: Literal["static", "modal", "response_spectrum", "time_history"]
    num_modes: int = Field(default=3, gt=0)
    geometric_nonlinearity: bool = False
    material_nonlinearity: bool = False


class StructuralModel(StructureBase):
    """完整结构模型的数据容器。"""

    name: str
    units: str = "SI"
    nodes: list[Node]
    elements: list[Element]
    materials: list[Material]
    sections: list[Section]
    boundary_conditions: list[BoundaryCondition]
    load_cases: list[LoadCase]
    analysis_settings: AnalysisSettings

    @model_validator(mode="after")
    def _cross_references(self) -> "StructuralModel":
        node_ids = [n.id for n in self.nodes]
        if len(node_ids) != len(set(node_ids)):
            raise DuplicateNodeError(
                next(i for i in node_ids if node_ids.count(i) > 1), "节点编号重复"
            )
        material_ids = {m.id for m in self.materials}
        section_ids = {s.id for s in self.sections}
        for e in self.elements:
            if e.node_i not in node_ids or e.node_j not in node_ids:
                raise ValueError(f"单元 {e.id} 引用了不存在的节点")
            if e.material_id not in material_ids:
                raise ParameterMissingError(f"material_id={e.material_id}", f"单元 {e.id}")
            if e.section_id not in section_ids:
                raise ParameterMissingError(f"section_id={e.section_id}", f"单元 {e.id}")
        return self

    def require_param(self, value: Any | None, name: str) -> Any:
        """显式检查必需参数，缺失则抛出 ParameterMissingError。"""
        if value is None:
            raise ParameterMissingError(name, self.name)
        return value

    def check_unit(self, unit: str, expected: str = "SI") -> None:
        """显式检查单位标注。"""
        if unit != expected:
            raise UnitError(f"期望 {expected}，实际 {unit}")
